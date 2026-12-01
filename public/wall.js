'use strict';
/* 大屏：扫码入口 + 班级进度 + 技能分布 + 最新成交 + 实时动态（中英自适应） */

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const hue = (h) => `hsl(${h} 45% 40%)`;
const CAT = {};
const SK = {};

const W = {
  en: {
    sub: 'Live · skill exchange wall', online: 'online',
    join: 'Join in', students: 'students', deals: 'deals', posts: 'posts',
    scan: 'Scan to join', tip: 'Same Wi-Fi as this laptop. Phone camera → open link → real name, student ID, password.',
    mix: 'Skill mix', who: "Who's in", progress: 'Class progress', latest: 'Latest deals',
    negotiation: 'In negotiation', wanted: 'Most wanted', feed: 'Live feed',
    step1: 'Scan', step1b: 'phone camera → the link',
    step2: 'Pick your ID', step2b: '+ what you can teach',
    step3: 'Say hi & swap', step3b: 'chat, agree, meet',
    copy: 'WeExchange · a non-profit skill swap for students · no money needed, no platform fee',
    mixEmpty: 'No skills listed yet', whoEmpty: 'Nobody has joined yet', noDeals: 'No deal closed yet',
    noNegotiation: 'Nobody negotiating right now', noWant: 'No wishlist yet', waiting: 'Waiting for the first students…',
    total: 'Total quests', kindJoin: 'join', kindPost: 'post', kindChat: 'chat',
    now: 'now', min: 'm', hour: 'h',
  },
  zh: {
    sub: '实时 · 技能交换墙', online: '在线',
    join: '扫码加入', students: '同学', deals: '成交', posts: '帖子',
    scan: '扫码进入', tip: '连这台电脑同一个 Wi-Fi，手机相机扫码 → 打开链接 → 真实姓名、学号、密码。',
    mix: '技能分布', who: '都有谁', progress: '班级进度', latest: '最新成交',
    negotiation: '正在谈', wanted: '最想学', feed: '实时动态',
    step1: '扫码', step1b: '手机相机开链接',
    step2: '起个 ID', step2b: '再写能教什么',
    step3: '聊起来', step3b: '商量、见面、交换',
    copy: 'WeExchange · 学生公益技能交换 · 不花钱，平台不抽成',
    mixEmpty: '还没有人填技能', whoEmpty: '还没有人加入', noDeals: '还没有成交',
    noNegotiation: '现在没有人在谈', noWant: '还没有人心愿单', waiting: '等第一位同学进来…',
    total: '总任务', kindJoin: '加入', kindPost: '发帖', kindChat: '聊天',
    now: '刚刚', min: '分钟', hour: '小时',
  },
};

const browserLang = (navigator.languages && navigator.languages[0]) || navigator.language || 'en';
let LANG = localStorage.getItem('wex_lang') || (/^zh/i.test(browserLang) ? 'zh' : 'en');
const w = (k) => (W[LANG] && W[LANG][k] !== undefined ? W[LANG][k] : W.en[k]);
const pick = (o) => (o && (o[LANG] || o.en)) || '';

function applyI18n() {
  document.documentElement.lang = LANG === 'zh' ? 'zh-CN' : 'en';
  document.title = LANG === 'zh' ? 'WeExchange · 实时大屏' : 'WeExchange · Live Wall';
  document.querySelectorAll('[data-w]').forEach((el) => { el.textContent = w(el.dataset.w); });
  document.querySelectorAll('[data-w-ph]').forEach((el) => { el.setAttribute('placeholder', w(el.dataset.wPh)); });
  const btn = document.getElementById('langBtn');
  if (btn) btn.textContent = LANG === 'zh' ? 'EN' : '中文';
  refresh();
}

function when(ms) {
  const s = Math.max(0, (Date.now() - ms) / 1000);
  if (s < 60) return w('now');
  if (s < 3600) return `${Math.floor(s / 60)}${w('min')}`;
  return `${Math.floor(s / 3600)}${w('hour')}`;
}

function catInfo(id) {
  return CAT[id] || { en: id, emoji: '•' };
}

function skillText(id, fallback) {
  const s = SK[id];
  return s ? pick(s) : (fallback || '');
}

async function joinOrigin() {
  const host = location.hostname;
  if (host && host !== '127.0.0.1' && host !== 'localhost') {
    // 大屏只在本机开，用局域网地址生成二维码
    try {
      const r = await fetch('/api/net').then((x) => x.json());
      const lan = (r.lans || [])[0];
      if (lan) return `http://${lan}${Number(r.port) === 80 ? '' : ':' + r.port}`;
    } catch (_) {}
    return location.origin;
  }
  try {
    const r = await fetch('/api/net').then((x) => x.json());
    const lan = (r.lans || [])[0];
    if (lan) return `http://${lan}${Number(r.port) === 80 ? '' : ':' + r.port}`;
  } catch (_) {}
  return location.origin;
}

function drawQR(url) {
  const box = $('#qrbox');
  box.innerHTML = '';
  try {
    const qr = qrcode(0, 'M');
    qr.addData(url);
    qr.make();
    box.innerHTML = qr.createSvgTag({ cellSize: 4, margin: 0, scalable: true });
    const svg = box.querySelector('svg');
    if (svg) { svg.setAttribute('width', '168'); svg.setAttribute('height', '168'); }
  } catch (_) {
    box.textContent = url;
  }
  $('#joinUrl').textContent = url.replace(/^https?:\/\//, '');
}

function renderQuests(d) {
  const box = $('#quests');
  box.innerHTML = '';
  const total = d.total || 0;
  for (const q of d.quests || []) {
    const v = d.counts[q.id] || 0;
    const pct = total ? Math.min(100, Math.round((v / total) * 100)) : 0;
    const row = document.createElement('div');
    row.className = 'q';
    row.innerHTML = `<span class="ico">${q.emoji || '•'}</span><span class="nm">${esc(pick(q))}</span><span class="v">${v}/${total}</span>
      <span class="bar"><i style="width:${pct}%"></i></span>`;
    box.appendChild(row);
  }
  const done = Object.values(d.counts || {}).reduce((a, b) => a + b, 0);
  const all = total * (d.quests || []).length;
  const row = document.createElement('div');
  row.className = 'q all';
  row.innerHTML = `<span class="ico">🏆</span><span class="nm">${esc(w('total'))}</span><span class="v">${done}/${all}</span>
    <span class="bar"><i style="width:${all ? Math.round((done / all) * 100) : 0}%"></i></span>`;
  box.appendChild(row);
}

function renderMix(host, counts, max, colorClass) {
  const box = host;
  if (!box) return;
  box.innerHTML = '';
  const rows = Object.entries(counts || {}).sort((a, b) => b[1] - a[1]).slice(0, 7);
  if (!rows.length) { box.innerHTML = `<div class="mixempty">${esc(w('mixEmpty'))}</div>`; return; }
  for (const [cat, n] of rows) {
    const c = catInfo(cat);
    const el = document.createElement('div');
    el.className = 'mixrow' + (colorClass || '');
    el.innerHTML = `<span class="em">${esc(c.emoji || '•')}</span><span class="nm">${esc(pick(c) || cat)}</span>
      <span class="bar"><i style="width:${max ? Math.round((n / max) * 100) : 0}%"></i></span><span class="v">${n}</span>`;
    box.appendChild(el);
  }
}

function renderDeals(d) {
  const box = $('#dealsList');
  box.innerHTML = '';
  const list = d.recentDeals || [];
  if (!list.length) { box.innerHTML = `<div class="empty">${esc(w('noDeals'))}</div>`; return; }
  for (const x of list.slice(0, 5)) {
    const el = document.createElement('div');
    el.className = 'deal';
    el.innerHTML = `<span class="pill">${esc(x.skill || 'skill')}</span>
      <span><b>${esc(x.learner)}</b> ↔ <b>${esc(x.teacher)}</b></span>
      <span class="t">${esc(when(x.at))}</span>`;
    box.appendChild(el);
  }
}

function renderPending(d) {
  const box = $('#pendingList');
  if (!box) return;
  box.innerHTML = '';
  const list = d.pendingList || [];
  if (!list.length) { box.innerHTML = `<div class="empty">${esc(w('noNegotiation'))}</div>`; return; }
  for (const x of list.slice(0, 4)) {
    const el = document.createElement('div');
    el.className = 'deal';
    el.innerHTML = `<span class="pill">${esc(x.skill || 'skill')}</span>
      <span><b>${esc(x.from)}</b> → <b>${esc(x.to)}</b></span>
      <span class="t">${esc(when(x.at))}</span>`;
    box.appendChild(el);
  }
}

function renderRoster(d) {
  const box = $('#roster');
  if (!box) return;
  box.innerHTML = '';
  const list = d.roster || [];
  if (!list.length) { box.innerHTML = `<div class="mixempty">${esc(w('whoEmpty'))}</div>`; return; }
  for (const u of list) {
    const el = document.createElement('span');
    el.className = 'chip-user';
    el.innerHTML = u.avatar
      ? `<i class="dot-av" style="background-image:url('${esc(u.avatar)}')"></i>${esc(u.name)}`
      : `<i class="dot-av" style="background:${hue(u.hue || 20)}">${esc((u.name || '?').slice(0, 1).toUpperCase())}</i>${esc(u.name)}`;
    box.appendChild(el);
  }
}

function renderFeed(d) {
  const items = [];
  for (const u of d.recentUsers || []) {
    items.push({ at: u.at, kind: w('kindJoin'), name: u.name, hue: u.hue, avatar: u.avatar || '', text: u.teach ? `${LANG === 'zh' ? '能教' : 'can teach'} ${skillText(u.teachId, u.teach)}` : '' });
  }
  for (const p of d.recentPosts || []) {
    items.push({ at: p.at, kind: w('kindPost'), name: p.author, hue: p.hue, avatar: p.avatar || '', text: p.title, image: p.image });
  }
  for (const m of d.recentMsgs || []) {
    items.push({ at: m.at, kind: w('kindChat'), name: m.name, hue: m.hue || (String(m.name).length * 47) % 360, avatar: m.avatar || '', text: m.text });
  }
  items.sort((a, b) => b.at - a.at);

  const box = $('#feed');
  box.innerHTML = '';
  if (!items.length) { box.innerHTML = `<div class="empty">${esc(w('waiting'))}</div>`; return; }
  for (const it of items.slice(0, 14)) {
    const el = document.createElement('div');
    el.className = 'fi';
    const avStyle = it.avatar
      ? `background-image:url('${esc(it.avatar)}');background-size:cover;background-position:center`
      : `background:${hue(it.hue || 20)}`;
    el.innerHTML = `<span class="av" style="${avStyle}">${it.avatar ? '' : esc((it.name || '?').slice(0, 1).toUpperCase())}</span>
      <div class="tx">
        <div><span class="nm">${esc(it.name)}</span> <span class="tt">· ${esc(when(it.at))}</span> <span class="kind">${esc(it.kind)}</span></div>
        <div class="bd">${esc(it.text)}</div>
      </div>
      ${it.image ? `<span class="thumb" style="background-image:url('${esc(it.image)}')"></span>` : ''}`;
    box.appendChild(el);
  }
}

async function refresh() {
  try {
    const d = await fetch('/api/wall').then((r) => r.json());
    if (!d.ok) return;
    $('#total').textContent = d.total;
    $('#deals').textContent = d.accepted;
    $('#posts').textContent = d.posts || 0;
    $('#online').textContent = d.online;
    renderQuests(d);
    const mixRows = Object.entries(d.catCount || {}).sort((a, b) => b[1] - a[1]);
    renderMix($('#mix'), d.catCount, mixRows.length ? mixRows[0][1] : 0, '');
    const wantRows = Object.entries(d.wantCount || {}).sort((a, b) => b[1] - a[1]);
    renderMix($('#want'), d.wantCount, wantRows.length ? wantRows[0][1] : 0, ' want');
    renderDeals(d);
    renderPending(d);
    renderRoster(d);
    renderFeed(d);
  } catch (_) {}
}

function tickClock() {
  const d = new Date();
  $('#clock').textContent = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

async function boot() {
  drawQR(await joinOrigin());
  tickClock();
  setInterval(tickClock, 15000);
  try {
    const m = await fetch('/api/meta').then((r) => r.json());
    for (const c of m.categories || []) CAT[c.id] = c;
    for (const s of m.skills || []) SK[s.id] = s;
  } catch (_) {}
  applyI18n();
  const btn = document.getElementById('langBtn');
  if (btn) {
    btn.onclick = () => {
      LANG = LANG === 'zh' ? 'en' : 'zh';
      localStorage.setItem('wex_lang', LANG);
      applyI18n();
    };
  }
  setInterval(refresh, 4000);
  try {
    const es = new EventSource('/api/events');
    ['user:new', 'post:new', 'post:delete', 'msg:new', 'proposal:update', 'presence'].forEach((ev) => es.addEventListener(ev, () => refresh()));
  } catch (_) {}
}
boot();
