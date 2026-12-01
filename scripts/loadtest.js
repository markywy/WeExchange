'use strict';
/* 40 人并发自测：注册、建档、搜索、聊天、帖子、SSE 推送、吞吐 */
const BASE = process.env.WEX_BASE || 'http://127.0.0.1:8080';
const N = Number(process.env.WEX_N || 40);

const t0 = Date.now();
const lat = [];
let cookies = [];
let ids = [];
let names = [];

async function call(path, { method = 'GET', body, cookie } = {}) {
  const started = performance.now();
  const headers = {};
  if (body) headers['content-type'] = 'application/json';
  if (cookie) headers.cookie = cookie;
  const res = await fetch(BASE + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const j = await res.json().catch(() => ({}));
  lat.push(performance.now() - started);
  if (!res.ok || !j.ok) throw new Error(`${method} ${path} -> ${res.status} ${JSON.stringify(j)}`);
  return { j, res };
}

function pad(n) { return String(n).padStart(2, '0'); }

async function main() {
  console.log(`\n[load] ${N} virtual students against ${BASE}`);
  const meta = await fetch(BASE + '/api/meta').then((r) => r.json());

  // 1. register in waves of 10
  const regStart = Date.now();
  for (let w = 0; w < N; w += 10) {
    await Promise.all(Array.from({ length: Math.min(10, N - w) }, async (_, k) => {
      const i = w + k;
      const sid = `202${String(i % 1000).padStart(3, '0')}1${String(1000 + i).slice(-4)}`;
      const name = `Student ${pad(i + 1)}`;
      const { j, res } = await call('/api/register', { method: 'POST', body: { name, sid, pin: '1234' } });
      cookies[i] = res.headers.getSetCookie()[0].split(';')[0];
      ids[i] = j.user.id;
      names[i] = name;
    }));
  }
  console.log(`  register ${N}      ${Date.now() - regStart} ms`);

  // 2. profiles
  const cats = meta.categories.map((c) => c.id);
  const profStart = Date.now();
  await Promise.all(ids.map((_, i) => call('/api/profile', {
    method: 'PUT', cookie: cookies[i],
    body: {
      bio: `Hello from Student ${pad(i + 1)}`,
      teach: [
        { cat: cats[i % cats.length], name: `Skill ${i}`, level: 1 + (i % 5), desc: 'I can teach this', proof: 'demo' },
        { cat: cats[(i + 3) % cats.length], name: `Skill ${i}b`, level: 1 + ((i + 2) % 5), desc: 'second skill', proof: '' },
      ],
      learn: [{ cat: cats[(i + 1) % cats.length], name: `Want ${i}` }],
      avail: ['mon-ev', 'wed-pm', 'sat-am'],
    },
  })));
  console.log(`  profiles ${N}      ${Date.now() - profStart} ms`);

  // 3. search
  const s = await call('/api/users?q=Skill&cat=' + cats[0], { cookie: cookies[0] });
  console.log(`  search hits        ${s.j.total}`);

  // 4. SSE connections
  const streams = [];
  const sseStart = Date.now();
  for (let i = 0; i < N; i++) {
    const res = await fetch(BASE + '/api/events', { headers: { cookie: cookies[i] } });
    const reader = res.body.getReader();
    const dec = new TextDecoder();
    const state = { buf: '', events: [], count: 0 };
    (async () => {
      try {
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          state.buf += dec.decode(value, { stream: true });
          let idx;
          while ((idx = state.buf.indexOf('\n\n')) >= 0) {
            const chunk = state.buf.slice(0, idx);
            state.buf = state.buf.slice(idx + 2);
            if (chunk.includes('event:')) { state.events.push(chunk); state.count++; }
          }
        }
      } catch (_) {}
    })();
    streams.push({ res, reader, state });
  }
  const wall1 = await call('/api/wall');
  console.log(`  SSE ${N} open       ${Date.now() - sseStart} ms, online=${wall1.j.online}`);

  // 5. chat storm: everyone messages the next person
  const chatStart = Date.now();
  await Promise.all(ids.map((_, i) => call(`/api/thread/${ids[(i + 1) % N]}/message`, {
    method: 'POST', cookie: cookies[i], body: { text: `wave 1 from ${names[i]}` },
  })));
  const chatMs = Date.now() - chatStart;
  console.log(`  ${N} msgs (all)     ${chatMs} ms  -> ${(N / (chatMs / 1000)).toFixed(1)} msg/s`);

  // 6. proposals + posts + likes
  await Promise.all(Array.from({ length: 20 }, (_, i) => call('/api/proposals', {
    method: 'POST', cookie: cookies[i],
    body: { peerId: ids[(i + 7) % N], skill: 'Skill 1', sessions: 2, minutes: 60, mode: 'exchange', giveBack: 'Skill 2', cash: 0, note: 'hi' },
  })));
  await Promise.all(Array.from({ length: 10 }, (_, i) => call('/api/posts', {
    method: 'POST', cookie: cookies[i],
    body: { title: `Post ${i} from ${names[i]}`, body: 'Load test post body', tag: 'share' },
  })));
  const p = await call('/api/posts');
  await Promise.all(p.j.posts.slice(0, 10).map((post, i) => call(`/api/posts/${post.id}/like`, { method: 'POST', cookie: cookies[(i + 3) % N] })));
  console.log('  proposals/posts    ok');

  // 7. second chat wave to test broadcast under load
  const wave2 = Date.now();
  await Promise.all(ids.map((_, i) => call(`/api/thread/${ids[(i + 2) % N]}/message`, {
    method: 'POST', cookie: cookies[i], body: { text: 'wave 2' },
  })));
  console.log(`  second wave        ${Date.now() - wave2} ms`);

  await new Promise((r) => setTimeout(r, 800));
  const wall2 = await call('/api/wall');
  console.log(`  wall online=${wall2.j.online} users=${wall2.j.total} msgs-seen=${streams.reduce((a, s) => a + s.state.count, 0)}`);

  lat.sort((a, b) => a - b);
  const p50 = lat[Math.floor(lat.length * 0.5)];
  const p95 = lat[Math.floor(lat.length * 0.95)];
  const p99 = lat[Math.floor(lat.length * 0.99)];
  console.log(`\n  HTTP requests          ${lat.length}`);
  console.log(`  latency p50/p95/p99    ${p50.toFixed(0)} / ${p95.toFixed(0)} / ${p99.toFixed(0)} ms`);
  console.log(`  total wall clock       ${((Date.now() - t0) / 1000).toFixed(1)} s`);

  const missed = streams.filter((s) => s.state.count === 0).length;
  console.log(`  SSE streams with 0 events: ${missed}/${N}`);

  for (const s of streams) { try { s.reader.cancel(); } catch (_) {} }
  const mem = await fetch(BASE + '/api/wall').then((r) => r.json());
  console.log(`  server alive after run: ${mem.ok}`);

  if (missed > 0) process.exitCode = 1;
}

main().catch((e) => { console.error('LOADTEST FAILED:', e.message); process.exit(1); });
