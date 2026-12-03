'use strict';
/* social：发现、个人主页、聊天与协商、广场 */

import {
  S, LANG, t, errText, esc, pick, toast, api, hooks,
  avatarHtml, hueColor, initials, fmtTime, fmtWhen, $, $$,
} from './core.js';
import {
  catOf, skillById, skillName, renderTimetable, availSummary, pickImage, imageStrip,
} from './components.js';

const skillLabel = (x) => skillName(skillById(x.skillId)) || x.name || '';

/* ------------------------------------------------ 发现 */

export function buildCatChips() {
  const box = $('#catChips');
  if (!S.meta) return;
  box.innerHTML = '';
  const mk = (long, short, id) => {
    const b = document.createElement('button');
    b.className = 'chip' + (S.filters.cat === id ? ' on' : '');
    b.title = long;
    b.innerHTML = `<span class="cat-long">${esc(long)}</span><span class="cat-short">${esc(short)}</span>`;
    b.onclick = () => { S.filters.cat = S.filters.cat === id ? '' : id; loadUsers(); };
    return b;
  };
  box.appendChild(mk(t('allCats'), t('allCats'), ''));
  for (const c of S.meta.categories) {
    const long = `${c.emoji} ${pick(c)}`;
    const short = `${c.emoji} ${LANG === 'zh' ? (c.short_zh || c.zh) : (c.short_en || c.en)}`;
    box.appendChild(mk(long, short, c.id));
  }
}

function fillSelect(sel, rows, current) {
  sel.innerHTML = '';
  for (const [value, label] of rows) {
    const o = document.createElement('option');
    o.value = value; o.textContent = label;
    sel.appendChild(o);
  }
  sel.value = current;
}

export function buildDayFilter() {
  fillSelect($('#dayFilter'), [['', t('anyDay')]].concat(S.meta.days.map((d) => [d.id, pick(d)])), S.filters.day);
}
export function buildBandFilter() {
  fillSelect($('#bandFilter'), [['', t('anyTime')]].concat(S.meta.bands.map((b) => [b.id, pick(b)])), S.filters.band);
}

let userTimer;
export async function loadUsers() {
  clearTimeout(userTimer);
  const params = new URLSearchParams();
  const people = S.filters.mode === 'people';
  if (S.filters.q) params.set('q', S.filters.q);
  if (people) {
    params.set('field', 'people');
  } else {
    if (S.filters.cat) params.set('cat', S.filters.cat);
    if (S.filters.day) params.set('day', S.filters.day);
    if (S.filters.band) params.set('band', S.filters.band);
    if (S.filters.active) params.set('active', '1');
  }
  try {
    const r = await api('/api/users?' + params);
    S.users = r.users;
    renderUsers();
    buildCatChips(); buildDayFilter(); buildBandFilter();
  } catch (_) {}
}

export function renderUsers() {
  const box = $('#userList');
  box.innerHTML = '';
  const people = S.filters.mode === 'people';
  $('#userEmpty').hidden = S.users.length > 0;
  $('#userEmpty').textContent = people
    ? t('peopleNoMatch')
    : t('noMatch');

  for (const u of S.users) {
    const el = document.createElement('div');
    el.className = 'ucard';
    const summary = availSummary(u.avail);
    if (people) {
      const d = new Date(u.createdAt || Date.now());
      el.innerHTML = `
        ${avatarHtml(u)}
        <div class="body">
          <div class="name">${esc(u.name)} ${u.online ? '<span class="online-dot"></span>' : ''} ${u.friend ? '<span class="tag lv">' + esc(t('friendBadge')) + '</span>' : ''}${u.priority ? ' <span class="tag lv">' + esc(t('priorityBadge')) + '</span>' : ''}</div>
          <div class="tiny" style="margin-top:2px">${repTagHtml(u.reputation)}</div>
          <div class="bio">${esc(u.bio || (u.teachCount ? t('peopleTeaches')(u.teachCount) : t('noSkillYet')))}</div>
          <div class="skill-tags">
            ${u.teach.map((x) => `<span class="tag">${esc(skillLabel(x))}</span>`).join('')}
            ${u.teachCount > u.teach.length ? `<span class="tag">+${u.teachCount - u.teach.length}</span>` : ''}
            <span class="tag">${esc(t('joinedOn'))} ${esc(d.toLocaleDateString(LANG === 'zh' ? 'zh-CN' : 'en-GB', { month: 'short', day: 'numeric' }))}</span>
          </div>
        </div>`;
    } else {
      el.innerHTML = `
        ${avatarHtml(u)}
        <div class="body">
          <div class="name">${esc(u.name)} ${u.online ? '<span class="online-dot"></span>' : ''}${u.priority ? ' <span class="tag lv">' + esc(t('priorityBadge')) + '</span>' : ''}</div>
          <div class="tiny" style="margin-top:2px">${repTagHtml(u.reputation)}</div>
          <div class="bio">${esc(u.bio || (u.teachCount ? t('peopleTeaches')(u.teachCount) : t('noSkillYet')))}</div>
          <div class="skill-tags">
            ${u.teach.map((x) => `<span class="tag">${esc(skillLabel(x))}</span>`).join('')}
            ${u.teachCount > u.teach.length ? `<span class="tag">+${u.teachCount - u.teach.length}</span>` : ''}
            ${summary ? `<span class="tag time">🗓 ${esc(summary)}</span>` : ''}
          </div>
        </div>`;
    }
    el.onclick = () => openPeer(u.id);
    box.appendChild(el);
  }
}

export async function openPeer(id) {
  try {
    const r = await api('/api/users/' + id);
    S.peer = r.user;
    S.relation = r.relation || 'none';
    renderPeer();
    hooks.show('peer');
  } catch (e) { toast(errText(e.code)); }
}

export function renderPeer() {
  const u = S.peer;
  if (!u) return;
  const av = $('#peerAvatar');
  if (u.avatar) {
    av.textContent = '';
    av.classList.add('has-img');
    av.style.background = '';
    av.style.backgroundImage = `url('${u.avatar}')`;
    av.style.backgroundSize = 'cover';
    av.style.backgroundPosition = 'center';
  } else {
    av.classList.remove('has-img');
    av.style.backgroundImage = '';
    av.textContent = initials(u.name);
    av.style.background = hueColor(u.hue);
  }
  $('#peerName').textContent = u.name;
  const since = u.createdAt ? new Date(u.createdAt).toLocaleDateString(LANG === 'zh' ? 'zh-CN' : 'en-GB', { month: 'short', day: 'numeric' }) : '';
  $('#peerSub').textContent = (u.online ? t('online') : t('offline')) +
    ' · ' + t('peerStats')(u.teach.length, u.learn.length) +
    (since ? ` · ${t('joinedOn')} ${since}` : '');
  $('#peerBio').textContent = u.bio || '';
  $('#peerTeach').innerHTML = u.teach.length ? '' : `<div class="empty">${esc(t('noSkillYet'))}</div>`;

  for (const sk of u.teach) {
    const cat = catOf(sk.cat);
    const lv = S.meta.levels.find((l) => l.level === sk.level);
    const el = document.createElement('div');
    el.className = 'teach-item';
    el.innerHTML = `
      <div class="hd"><b>${esc(skillLabel(sk))}</b><span class="tag lv">${esc(lv ? pick(lv) : 'Lv' + sk.level)}</span></div>
      ${cat ? `<div class="tiny">${esc(cat.emoji + ' ' + pick(cat))}</div>` : ''}
      ${sk.desc ? `<div class="desc">${esc(sk.desc)}</div>` : ''}
      ${sk.proof ? `<div class="proof">${esc(sk.proof)}</div>` : ''}
      ${sk.cashTopUp ? `<div class="tiny" style="margin-top:4px">${esc(t('cashTopUpShow').replace('{n}', sk.cashTopUp))}</div>` : ''}
      <div class="img-strip teach-imgs"></div>
      <div class="actions" style="margin-top:9px"><button class="btn sec mini" type="button">${esc(t('pickSkill'))}</button></div>`;
    const strip = el.querySelector('.teach-imgs');
    (sk.images || []).forEach((url) => {
      const d = document.createElement('div');
      d.className = 'img-thumb';
      d.style.backgroundImage = `url('${url}')`;
      d.onclick = () => window.open(url, '_blank');
      strip.appendChild(d);
    });
    el.querySelector('button').onclick = () => openThread(u.id).then(() => openPropForm(sk.name, sk.level));
    $('#peerTeach').appendChild(el);
  }

  $('#peerLearn').innerHTML = u.learn.length
    ? u.learn.map((x) => `<span class="tag">${esc(skillLabel(x))}</span>`).join('')
    : `<span class="tiny">${esc(t('noWantYet'))}</span>`;

  const ptc = $('#peerTeachCount'); if (ptc) ptc.textContent = (u.teach || []).length;
  renderTimetable($('#peerTimetable'), new Set(u.avail || []), false);
  renderFriendBox(u);
  renderPeerPosts(u);
  const meta = $('#peerMeta');
  if (meta) {
    const st = u.stars || { count: 0, avg: 0 };
    const starTxt = st.count ? '★ ' + st.avg + ' (' + st.count + ')' : t('noReviews');
    meta.innerHTML = `<span class="tiny">${esc(starTxt)}</span> ${repTagHtml(u.reputation)}${u.priority ? ' <span class="tag lv">' + esc(t('priorityBadge')) + '</span>' : ''}${u.newbie ? ' <span class="tag lv">' + esc(t('newbieBadge')) + '</span>' : ''}`;
  }
  if (hooks.renderPeerReviews) hooks.renderPeerReviews(u.id);
}

function renderFriendBox(u) {
  const box = $('#peerFriend');
  if (!box) return;
  box.innerHTML = '';
  const mk = (label, cls, fn, disabled) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = cls;
    b.textContent = label;
    if (disabled) b.disabled = true;
    else b.onclick = fn;
    box.appendChild(b);
    return b;
  };
  const rel = S.relation || 'none';
  if (rel === 'friend') {
    const tag = document.createElement('span');
    tag.className = 'tag lv';
    tag.textContent = t('friendBadge');
    box.appendChild(tag);
    mk(t('friendRemove'), 'btn line mini', () => friendAction('remove', u.id));
  } else if (rel === 'outgoing') {
    mk(t('friendRequested'), 'btn sec mini', null, true);
  } else if (rel === 'incoming') {
    mk(t('friendAccept'), 'btn mini', () => friendAction('accept', u.id));
    mk(t('friendReject'), 'btn line mini', () => friendAction('decline', u.id));
  } else if (S.me && S.me.id !== u.id) {
    mk(t('friendAdd'), 'btn mini', () => friendAction('request', u.id));
  }
}

async function friendAction(kind, id) {
  try {
    if (kind === 'request') await api('/api/friends/' + id + '/request', { method: 'POST' });
    else if (kind === 'accept') await api('/api/friends/' + id + '/respond', { method: 'POST', body: { accept: true } });
    else if (kind === 'decline') await api('/api/friends/' + id + '/respond', { method: 'POST', body: { accept: false } });
    else if (kind === 'remove') await api('/api/friends/' + id, { method: 'DELETE' });
    if (hooks.reloadFriends) await hooks.reloadFriends();
    await openPeer(id);
    if (hooks.refreshMeTab) hooks.refreshMeTab();
    toast(kind === 'request' ? t('friendRequested') : kind === 'remove' ? t('friendRemove') : t('friendBadge'));
  } catch (e) { toast(errText(e.code)); }
}

async function renderPeerPosts(u) {
  const box = $('#peerPosts');
  if (!box) return;
  box.innerHTML = '<div class="tiny">…</div>';
  try {
    const r = await api('/api/posts?user=' + u.id);
    const list = (r.posts || []).slice(0, 8);
    box.innerHTML = list.length ? '' : '<div class="tiny">' + esc(t('noPostsYet')) + '</div>';
    for (const post of list) {
      const el = document.createElement('div');
      el.className = 'mini-post';
      el.innerHTML = '<b>' + esc(post.title) + '</b><div class="tiny">' + esc(fmtWhen(post.at)) + ' · ♥ ' + post.likes + '</div><div class="mini-body">' + esc(post.body.slice(0, 140)) + '</div>';
      box.appendChild(el);
    }
  } catch (_) { box.innerHTML = ''; }
}

/* ------------------------------------------------ 会话 */

function threadRow(th) {
  const el = document.createElement('div');
  el.className = 'thread-item' + (th.unread ? ' has-unread' : '');
  el.innerHTML = `
    ${avatarHtml({ avatar: th.peer.avatar, name: th.peer.name, hue: th.peer.hue }, 'avatar sm')}
    <div class="meta">
      <div class="thread-title">
        <b>${esc(th.peer.handle || th.peer.name)}</b>
        ${th.peer.friend ? '' : `<span class="tag tiny-tag">${esc(t('notFriend'))}</span>`}
        ${th.peer.online ? '<span class="online-dot"></span>' : ''}
      </div>
      <div class="last">${th.last ? esc((th.last.mine ? t('chatMePrefix') : '') + th.last.text) : esc(t('chatNoMessages'))}</div>
    </div>
    ${th.unread ? `<span class="badge">${th.unread > 9 ? '9+' : th.unread}</span>` : th.pending ? `<span class="badge pend">${th.pending}</span>` : ''}`;
  el.onclick = () => openThread(th.peer.id);
  return el;
}

export async function loadThreads() {
  try {
    const r = await api('/api/threads');
    S.threads = r.threads;
    renderThreadList();
    if (S.tab !== 'inbox') {
      S.unread = r.unreadTotal || 0;
      if (hooks.paintUnread) hooks.paintUnread();
    }
  } catch (_) {}
}

export function renderThreadList() {
  const box = $('#threadList');
  if (!box) return;
  const all = S.threads || [];
  const friends = all.filter((th) => th.peer.friend);
  const others = all.filter((th) => !th.peer.friend);
  const unreadOf = (rows) => rows.filter((x) => x.unread).length;

  const sf = $('#segFriends');
  const so = $('#segOthers');
  if (sf) sf.textContent = String(friends.length);
  if (so) so.textContent = String(others.length);
  const seg = $('#inboxSeg');
  if (seg) {
    seg.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.inbox === S.inboxFilter));
    const fBtn = seg.querySelector('[data-inbox="friends"]');
    const oBtn = seg.querySelector('[data-inbox="others"]');
    if (fBtn) fBtn.classList.toggle('has-unread', unreadOf(friends) > 0);
    if (oBtn) oBtn.classList.toggle('has-unread', unreadOf(others) > 0);
  }

  const rows = S.inboxFilter === 'others' ? others : friends;
  box.innerHTML = '';
  box.classList.toggle('single', rows.length > 0);
  const empty = $('#inboxEmpty');
  if (empty) {
    if (!rows.length) {
      empty.hidden = false;
      empty.textContent = S.inboxFilter === 'others' ? t('noOtherThreads') : t('noFriendThreads');
    } else {
      empty.hidden = true;
    }
  }
  rows.forEach((th) => box.appendChild(threadRow(th)));
}

export function setInboxFilter(which) {
  S.inboxFilter = which === 'others' ? 'others' : 'friends';
  renderThreadList();
}

export async function openThread(peerId) {
  try {
    const r = await api('/api/thread/' + peerId);
    S.thread = { peer: r.peer, messages: r.messages, proposals: r.proposals, friend: !!r.friend };
    const row = (S.threads || []).find((x) => x.peer.id === r.peer.id);
    if (row && row.unread) {
      row.unread = 0;
      S.unread = Math.max(0, (S.unread || 0) - row.unread);
      if (hooks.paintUnread) hooks.paintUnread();
    }
    S.unread = 0;
    if (hooks.paintUnread) hooks.paintUnread();
    renderThread();
    hooks.show('thread');
    return r;
  } catch (e) { toast(errText(e.code)); return null; }
}

export function renderThread() {
  const th = S.thread;
  if (!th) return;
  const p = th.peer;
  const av = $('#threadAvatar');
  if (p.avatar) {
    av.textContent = '';
    av.classList.add('has-img');
    av.style.background = '';
    av.style.backgroundImage = `url('${p.avatar}')`;
    av.style.backgroundSize = 'cover';
    av.style.backgroundPosition = 'center';
  } else {
    av.classList.remove('has-img');
    av.style.backgroundImage = '';
    av.textContent = initials(p.name);
    av.style.background = hueColor(p.hue);
  }
  $('#threadName').textContent = p.name;
  $('#threadName').style.cursor = 'pointer';
  $('#threadAvatar').style.cursor = 'pointer';
  $('#threadName').onclick = () => openPeer(p.id);
  $('#threadAvatar').onclick = () => openPeer(p.id);
  $('#threadStatus').textContent = p.online ? t('online') : t('offline');

  const box = $('#msgs');
  box.innerHTML = '';
  for (const m of th.messages) {
    const el = document.createElement('div');
    el.className = 'msg ' + (m.from === S.me.id ? 'me' : 'them');
    el.textContent = m.text;
    box.appendChild(el);
  }
  box.scrollTop = box.scrollHeight;

  const pl = $('#propList');
  pl.innerHTML = '';
  if (!th.proposals.length) pl.innerHTML = `<div class="tiny" style="margin-bottom:8px">${esc(t('noProposalYet'))}</div>`;
  for (const pr of th.proposals.slice().reverse()) {
    const mine = pr.fromId === S.me.id;
    const item = document.createElement('div');
    item.className = 'prop ' + (pr.status === 'accepted' ? 'done' : pr.status === 'pending' ? '' : 'dead');
    const sk = pr.skillId ? skillById(pr.skillId) : null;
    const gb = pr.giveBackSkillId ? skillById(pr.giveBackSkillId) : null;
    const skillText = sk ? skillName(sk) : (pr.skill || '');
    const giveBackText = gb ? skillName(gb) : (pr.giveBack || '');
    const detail = `${pr.sessions} × ${pr.minutes} min${giveBackText ? ' · ' + t('proposalGivesBack') + giveBackText : ''}${pr.cash ? ' · ¥' + pr.cash : ''}`;
    item.innerHTML = `
      <div class="pt"><span>${esc(skillText || '—')}</span><span class="status ${esc(pr.status)}">${esc(t(pr.status))}</span></div>
      <div class="pd">${esc(detail)}</div>
      <div class="pd">${esc(mine ? t('proposalFromMe') : t('proposalFromThem'))}${pr.note ? ' · ' + esc(pr.note) : ''}</div>
      <div class="actions"></div>`;
    const acts = item.querySelector('.actions');
    if (pr.status === 'pending') {
      if (pr.toId === S.me.id) {
        acts.innerHTML = `<button class="btn mini" data-a="accept">${esc(t('accept'))}</button><button class="btn danger mini" data-a="decline">${esc(t('decline'))}</button>`;
      } else {
        acts.innerHTML = `<button class="btn line mini" data-a="cancel">${esc(t('cancel'))}</button>`;
      }
      acts.querySelectorAll('button').forEach((b) => { b.onclick = () => respond(pr.id, b.dataset.a); });
    } else if (pr.status === 'accepted') {
      const reqBy = pr.endRequestBy || '';
      if (reqBy && reqBy !== S.me.id) {
        acts.innerHTML = `<div class="tiny" style="width:100%;margin-bottom:6px">${esc(t('endPendingByThem'))}</div>
          <button class="btn danger mini" data-e="confirm" type="button">${esc(t('endConfirm'))}</button>
          <button class="btn line mini" data-e="reject" type="button">${esc(t('endReject'))}</button>`;
      } else if (reqBy === S.me.id) {
        acts.innerHTML = `<div class="tiny" style="width:100%;margin-bottom:6px">${esc(t('endPendingByMe'))}</div>
          <button class="btn line mini" data-e="withdraw" type="button">${esc(t('endWithdraw'))}</button>`;
      } else {
        acts.innerHTML = `<button class="btn line mini" data-e="request" type="button">${esc(t('endDeal'))}</button>`;
      }
      acts.querySelectorAll('button').forEach((b) => { b.onclick = () => endProposal(pr.id, b.dataset.e); });
    }
    pl.appendChild(item);
  }
  updateCalc();
}

export async function respond(id, action) {
  try {
    await api('/api/proposals/' + id + '/respond', { method: 'POST', body: { action } });
    await openThread(S.thread.peer.id);
    const msg = action === 'accept' ? t('toastDealClosed')
      : action === 'decline' ? t('toastDeclined')
        : t('toastWithdrawn');
    toast(msg);
  } catch (e) { toast(errText(e.code)); }
}

async function endProposal(id, action) {
  try {
    await api('/api/proposals/' + id + '/end', { method: 'POST', body: { action } });
    await openThread(S.thread.peer.id);
    const msg = action === 'request' ? t('toastEndRequested')
      : action === 'confirm' ? t('toastEnded')
        : action === 'reject' ? t('toastEndRejected')
          : t('toastEndWithdrawn');
    toast(msg);
  } catch (e) { toast(errText(e.code)); }
}

export async function sendMessage() {
  const input = $('#msgInput');
  const text = input.value.trim();
  if (!text) return toast(t('msgEmpty'));
  input.value = '';
  try {
    const r = await api('/api/thread/' + S.thread.peer.id + '/message', { method: 'POST', body: { text, lang: LANG } });
    if (!S.thread.messages.some((m) => m.id === r.msg.id)) S.thread.messages.push(r.msg);
    renderThread();
  } catch (e) { toast(errText(e.code)); input.value = text; }
}

/* ------------------------------------------------ 协商 */

export function updateCalc() {
  const out = $('#calcOut');
  if (!out || !S.meta) return;
  const theirLv = +$('#cTheirLv').value || 1;
  const myLv = +$('#cMyLv').value || 0;
  const sessions = Math.max(1, +$('#pSessions').value || 1);
  const minutes = Math.max(15, +$('#pMinutes').value || 60);
  const mode = $('#pMode').value;
  const hours = (sessions * minutes) / 60;
  const coef = S.meta.coef, unit = S.meta.unitPrice;
  const vt = coef[theirLv], vo = myLv ? coef[myLv] : 0;
  const value = hours * vt;
  const cashEquiv = Math.round(value * unit);
  const parts = [];
  if (mode === 'exchange') {
    if (vo > 0) {
      const needHours = value / vo;
      const needSessions = Math.max(1, Math.ceil((needHours * 60) / minutes));
      parts.push(t('fairExchange')(theirLv, hours, value, myLv, needHours, needSessions, minutes));
      parts.push(t('fairTopUp')(cashEquiv));
    } else {
      parts.push(t('fairNoSkill'));
      parts.push(t('fairCashOnly')(cashEquiv));
    }
  } else {
    parts.push(t('fairCashMode')(hours, vt, unit, cashEquiv));
  }
  out.textContent = parts.join(' ');
}

export function openPropForm(skillNameArg, level) {
  const f = $('#propForm');
  const peer = (S.thread && S.thread.peer) || S.peer;
  const peerTeach = (peer && peer.teach) || [];
  const myTeach = (S.me && S.me.teach) || [];
  f.hidden = false;

  const theirSel = $('#pSkill');
  theirSel.innerHTML = '';
  if (!peerTeach.length) {
    const o = document.createElement('option');
    o.value = '';
    o.textContent = t('peerNoTeach');
    theirSel.appendChild(o);
    theirSel.disabled = true;
  } else {
    theirSel.disabled = false;
    peerTeach.forEach((sk) => {
      const o = document.createElement('option');
      o.value = sk.skillId || '';
      o.textContent = `${skillLabel(sk)} · L${sk.level}`;
      theirSel.appendChild(o);
    });
    const want = peerTeach.find((sk) => (sk.skillId || '') === $('#pWantSkill')?.value);
    const preselect = peerTeach.find((sk) => skillLabel(sk) === skillNameArg) || want || peerTeach[0];
    if (preselect) {
      theirSel.value = preselect.skillId || '';
      $('#cTheirLv').value = String(preselect.level || 1);
      if (level) $('#cTheirLv').value = String(level);
    }
  }

  const giveSel = $('#pGiveBack');
  giveSel.innerHTML = '';
  myTeach.forEach((sk) => {
    const o = document.createElement('option');
    o.value = sk.skillId || '';
    o.textContent = `${skillLabel(sk)} · L${sk.level}`;
    giveSel.appendChild(o);
  });
  if (!myTeach.length) {
    const o = document.createElement('option');
    o.value = '';
    o.textContent = t('iNoTeach');
    giveSel.appendChild(o);
    giveSel.disabled = true;
  } else {
    giveSel.disabled = false;
    const mine = myTeach[0];
    giveSel.value = mine.skillId || '';
    $('#cMyLv').value = String(mine.level || 1);
  }
  $('#pMode').value = myTeach.length ? 'exchange' : 'cash';
  $('#giveBackWrap').style.opacity = myTeach.length ? 1 : .4;
  $('#giveBackWrap').style.pointerEvents = myTeach.length ? 'auto' : 'none';
  updateCalc();
  f.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

export async function sendProposal() {
  $('#pErr').textContent = '';
  const theirSel = $('#pSkill');
  const body = {
    peerId: S.thread.peer.id,
    skillId: theirSel.value,
    sessions: +$('#pSessions').value,
    minutes: +$('#pMinutes').value,
    mode: $('#pMode').value,
    giveBackSkillId: $('#pMode').value === 'exchange' ? $('#pGiveBack').value : '',
    cash: +$('#pCash').value || 0,
    note: $('#pNote').value.trim(),
  };
  if (!body.skillId) { $('#pErr').textContent = t('errSkillRequired'); return; }
  try {
    const res = await api('/api/proposals', { method: 'POST', body });
    try { window.dispatchEvent(new CustomEvent('wex:proposal', { detail: res.proposal })); } catch (_) {}
    $('#pNote').value = ''; $('#pCash').value = 0;
    await openThread(S.thread.peer.id);
    $('#propForm').hidden = true;
    toast(t('sent'));
  } catch (e) { $('#pErr').textContent = errText(e.code); }
}

/* ------------------------------------------------ 广场 */

export const TAGS = {
  share: { en: 'Showcase', zh: '成果展示' },
  offer: { en: 'Offering', zh: '推销教学' },
  review: { en: 'Review', zh: '课程评价' },
  ask: { en: 'Question', zh: '提问求助' },
};
export const tagLabel = (id) => (TAGS[id] ? pick(TAGS[id]) : id);
export function repTagHtml(rep) {
  const v = rep == null ? 90 : rep;
  const cls = v >= 100 ? 'ok' : v >= 80 ? '' : v >= 60 ? 'warn' : 'bad';
  return `<span class="reptag ${cls}">${esc(t('reputation'))} ${v}</span>`;
}

export function buildPostTags() {
  const sel = $('#postTag');
  if (!S.meta) return;
  sel.innerHTML = Object.entries(TAGS).map(([v, l]) => `<option value="${v}">${esc(pick(l))}</option>`).join('');
}

export const postDraft = { images: [], mine: false, friends: false };

export function renderPostDraft() {
  const box = $('#postImages');
  box.innerHTML = '';
  postDraft.images.forEach((u, i) => {
    const d = document.createElement('div');
    d.className = 'img-thumb';
    d.style.backgroundImage = `url('${u}')`;
    const x = document.createElement('button');
    x.type = 'button'; x.textContent = '✕';
    x.onclick = () => { postDraft.images.splice(i, 1); renderPostDraft(); };
    d.appendChild(x);
    box.appendChild(d);
  });
}

export async function loadPosts() {
  try {
    const qs = postDraft.mine ? '?mine=1' : postDraft.friends ? '?friends=1' : '';
    const r = await api('/api/posts' + qs);
    S.posts = r.posts;
    renderPosts();
  } catch (_) {}
}

let REPLY_TO = null;

function commentNode(c, isReply) {
  const el = document.createElement('div');
  el.className = 'comment' + (isReply ? ' reply' : '');
  el.innerHTML = '<b>' + esc(c.name) + '</b> <span class="ctext">' + esc(c.text) + '</span>' +
    '<span class="cactions">' +
    '<button type="button" data-reply="' + esc(c.id) + '" data-name="' + esc(c.name) + '">' + esc(t('reply')) + '</button>' +
    (c.canDelete ? '<button type="button" class="cdel" data-del="' + esc(c.id) + '">' + esc(t('delete')) + '</button>' : '') +
    '</span>';
  return el;
}

function renderCommentTree(card, p) {
  const box = card.querySelector('.clist');
  const input = card.querySelector('.cinput input');
  const send = card.querySelector('[data-send]');
  const tip = card.querySelector('.creply-tip');
  box.innerHTML = '';
  const top = p.comments || [];
  if (!top.length) box.innerHTML = '<div class="tiny">' + esc(t('noComments')) + '</div>';
  for (const c of top) {
    box.appendChild(commentNode(c, false));
    for (const r of c.replies || []) box.appendChild(commentNode(r, true));
  }

  const setReply = (id, name) => {
    REPLY_TO = id ? { postId: p.id, id: id, name: name } : null;
    input.dataset.parentId = id || '';
    if (id) {
      tip.hidden = false;
      tip.innerHTML = '<span>' + esc(t('replyingTo').replace('{n}', name)) + '</span><button type="button" class="cx">✕</button>';
      tip.querySelector('.cx').onclick = () => setReply('', '');
      input.focus();
    } else {
      tip.hidden = true;
      tip.innerHTML = '';
    }
  };

  box.querySelectorAll('[data-reply]').forEach((b) => {
    b.onclick = () => setReply(b.dataset.reply, b.dataset.name);
  });
  box.querySelectorAll('[data-del]').forEach((b) => {
    b.onclick = async () => {
      if (!window.confirm(t('deleteCommentConfirm'))) return;
      try {
        await api('/api/posts/' + p.id + '/comment/' + b.dataset.del, { method: 'DELETE' });
        await loadPosts();
        toast(t('commentDeleted'));
      } catch (e) { toast(errText(e.code)); }
    };
  });

  const submit = async () => {
    const text = input.value.trim();
    if (!text) return;
    try {
      const body = { text };
      const pid = input.dataset.parentId || '';
      if (pid) body.parentId = pid;
      await api('/api/posts/' + p.id + '/comment', { method: 'POST', body });
      input.value = '';
      setReply('', '');
      await loadPosts();
    } catch (e) { toast(errText(e.code)); }
  };
  send.onclick = submit;
  input.onkeydown = (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submit(); } };
}

export function renderPosts() {
  const box = $('#postList');
  box.innerHTML = '';
  $('#postEmpty').hidden = S.posts.length > 0;
  if (postDraft.mine) $('#postEmpty').textContent = t('myPostsEmpty');
  else if (postDraft.friends) $('#postEmpty').textContent = t('friendsPostsEmpty');
  const friendFirst = S.posts.slice().sort((a, b) => {
    const fa = S.friends.has(a.author.id) ? 1 : 0;
    const fb = S.friends.has(b.author.id) ? 1 : 0;
    return (fb - fa) || (b.at - a.at);
  });
  for (const p of friendFirst) {
    const el = document.createElement('div');
    el.className = 'post';
    el.innerHTML = `
      <div class="ph">
        ${avatarHtml(p.author, 'avatar sm')}
        <b style="color:var(--ink)">${esc(p.author.name)}</b> · ${esc(fmtWhen(p.at))} · <span class="tag">${esc(tagLabel(p.tag))}</span>${S.friends.has(p.author.id) ? ' <span class="tag lv">' + esc(t('friendBadge')) + '</span>' : ''}
      </div>
      <h3>${esc(p.title).replace(/([★☆]+)/g, '<span class="stars-inline">$1</span>')}</h3>
      <div class="pb">${esc(p.body)}</div>
      <div class="post-imgs"></div>
      <div class="pfoot">
        <button class="likeb ${p.liked ? 'on' : ''}" type="button">♥ <span>${p.likes}</span></button>
        <span>💬 ${p.comments.length}</span>
      </div>
      <div class="comments">
        <div class="clist"></div>
        <div class="cinput">
          <input id="c-${p.id}" maxlength="500" placeholder="${esc(t('commentPh'))}" />
          <button class="icon-btn" type="button" data-emoji-for="c-${p.id}" aria-label="Emoji">🙂</button>
          <button class="btn mini" type="button" data-send="1">${esc(t('send'))}</button>
        </div>
        <div class="creply-tip" hidden></div>
      </div>`;
    const imgs = el.querySelector('.post-imgs');
      imgs.dataset.count = String((p.images || []).length);
    (p.images || []).forEach((url) => {
      const d = document.createElement('div');
      d.className = 'post-img';
      d.style.backgroundImage = `url('${url}')`;
      d.onclick = () => window.open(url, '_blank');
      imgs.appendChild(d);
    });
    renderCommentTree(el, p);
    el.querySelector('.ph').style.cursor = 'pointer';
    el.querySelector('.ph').onclick = (e) => { e.stopPropagation(); openPeer(p.author.id); };
    if (S.me && p.author.id === S.me.id) {
      const del = document.createElement('button');
      del.className = 'delb btn danger mini';
      del.type = 'button';
      del.textContent = t('deletePost');
      del.onclick = async (e) => {
        e.stopPropagation();
        if (!confirm(t('deleteConfirm'))) return;
        try {
          await api('/api/posts/' + p.id, { method: 'DELETE' });
          await loadPosts();
          toast(t('deleted'));
        } catch (err) { toast(errText(err.code)); }
      };
      el.querySelector('.pfoot').appendChild(del);
    }
    el.querySelector('.likeb').onclick = async () => {
      try { await api('/api/posts/' + p.id + '/like', { method: 'POST' }); await loadPosts(); } catch (_) {}
    };
    box.appendChild(el);
  }
}

export async function publishPost() {
  const title = $('#postTitle').value.trim();
  const body = $('#postBody').value.trim();
  if (!title && !body) return toast(t('postEmptyErr'));
  try {
    await api('/api/posts', { method: 'POST', body: { title, body, tag: $('#postTag').value, images: postDraft.images } });
    $('#postTitle').value = ''; $('#postBody').value = '';
    postDraft.images = [];
    renderPostDraft();
    await loadPosts();
    toast(t('publish') + ' ✓');
  } catch (e) { toast(errText(e.code)); }
}

export function addPostImage() {
  if (postDraft.images.length >= 3) return toast(t('imagesHint'));
  pickImage(1200, (url) => { postDraft.images.push(url); renderPostDraft(); });
}
