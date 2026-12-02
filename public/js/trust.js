import { S, LANG, t, esc, toast, errText, api, hooks, avatarHtml, fmtWhen, $, $$ } from './core.js';
import { pickImage } from './components.js';

function rateThumbs(images) {
  if (!images || !images.length) return '';
  return `<div class="img-strip" style="margin-top:6px">${images.map((u) => `<div class="img-thumb" style="background-image:url('${esc(u)}')"></div>`).join('')}</div>`;
}

function starText(n) {
  return '★'.repeat(n) + '☆'.repeat(5 - n);
}

function repTagHtml(rep) {
  const v = rep == null ? 90 : rep;
  const cls = v >= 100 ? 'ok' : v >= 80 ? '' : v >= 60 ? 'warn' : 'bad';
  return `<span class="reptag ${cls}">${esc(t('reputation'))} ${v}</span>`;
}

const RT = { dealId: '', peerName: '', stars: 5, targetType: '', targetId: '', images: [], appointmentId: '', editing: '' };

function starsLine(stars) {
  if (!stars || !stars.count) return `<span class="tiny">${esc(t('noReviews'))}</span>`;
  return `<span class="stars-inline">${'★'.repeat(Math.round(stars.avg))}${'☆'.repeat(5 - Math.round(stars.avg))}</span> <b>${stars.avg}</b> <span class="tiny">(${stars.count})</span>`;
}

function repTag(u) {
  const rep = u.reputation == null ? 100 : u.reputation;
  const cls = rep >= 80 ? 'ok' : rep >= 60 ? 'warn' : rep >= 40 ? 'low' : 'bad';
  return `<span class="reptag ${cls}">${esc(t('reputation'))} ${rep}</span>`;
}

function newTag(u) {
  return u.newbie ? `<span class="tag lv">${esc(t('newbieBadge'))}</span>` : '';
}

async function friendReq(id) {
  try {
    await api('/api/friends/' + id + '/request', { method: 'POST' });
    await hooks.reloadFriends();
    toast(t('friendRequested'));
    renderFriendsView();
  } catch (e) { toast(errText(e.code)); }
}

function friendCard(u, actions) {
  const el = document.createElement('div');
  el.className = 'friend-card';
  el.innerHTML = `
    <div class="friend-card-top">
      ${avatarHtml(u, 'avatar sm')}
      <div style="min-width:0">
        <div class="friend-name">${esc(u.name)} ${u.online ? '<span class="online-dot"></span>' : ''} ${newTag(u)}</div>
        <div class="tiny">${starsLine(u.stars)}</div>
        <div class="tiny" style="margin-top:2px">${repTagHtml(u.reputation)}</div>
      </div>
    </div>
    <div class="hstack" style="margin-top:8px;flex-wrap:wrap">
      <button class="btn line mini" type="button" data-act="open">${esc(t('viewProfile'))}</button>
      ${actions}
    </div>`;
  el.querySelector('[data-act="open"]').onclick = () => hooks.openPeer(u.id);
  el.querySelectorAll('[data-act="msg"]').forEach((b) => { b.onclick = () => { hooks.openPeer(u.id).then?.(() => {}); }; });
  el.querySelectorAll('[data-act="add"]').forEach((b) => { b.onclick = () => friendReq(u.id); });
  return el;
}

export async function renderFriendsView() {
  if (!S.me) return;
  let fr;
  let users;
  try {
    [fr, users] = await Promise.all([api('/api/friends'), api('/api/users')]);
  } catch (_) { return; }

  const rq = $('#frRequests');
  rq.innerHTML = '';
  if (!fr.incoming.length) rq.innerHTML = `<div class="tiny">${esc(t('noRequests'))}</div>`;
  for (const req of fr.incoming) {
    const row = document.createElement('div');
    row.className = 'friend-row';
    row.innerHTML = `${avatarHtml(req, 'avatar sm')}<div class="tx"><b>${esc(req.name)}</b><div class="tiny">${esc(t('friendIncoming'))}</div></div>`;
    const yes = document.createElement('button');
    yes.type = 'button'; yes.className = 'btn mini'; yes.textContent = t('friendAccept');
    yes.onclick = async () => {
      try {
        await api('/api/friends/' + req.id + '/respond', { method: 'POST', body: { accept: true } });
        await hooks.reloadFriends(); renderFriendsView(); toast(t('friendBadge'));
      } catch (e) { toast(errText(e.code)); }
    };
    const no = document.createElement('button');
    no.type = 'button'; no.className = 'btn line mini'; no.textContent = t('friendReject');
    no.onclick = async () => {
      try {
        await api('/api/friends/' + req.id + '/respond', { method: 'POST', body: { accept: false } });
        await hooks.reloadFriends(); renderFriendsView();
      } catch (e) { toast(errText(e.code)); }
    };
    row.appendChild(yes); row.appendChild(no);
    rq.appendChild(row);
  }

  const list = $('#frList');
  list.innerHTML = '';
  if (!fr.friends.length) list.innerHTML = `<div class="tiny">${esc(t('noFriends'))}</div>`;
  for (const f of fr.friends) {
    list.appendChild(friendCard(f, `<button class="btn mini" type="button" data-act="msg">${esc(t('messageBtn'))}</button>`));
  }
  $$('#frList [data-act="msg"]').forEach((b, i) => {
    b.onclick = () => { const f = fr.friends[i]; if (f) hooks.openThread(f.id); };
  });

  const sug = $('#frSuggested');
  sug.innerHTML = '';
  const pool = (users.users || []).filter((u) => u.id !== S.me.id && !S.friends.has(u.id)).slice(0, 12);
  if (!pool.length) sug.innerHTML = `<div class="tiny">${esc(t('noFriends'))}</div>`;
  for (const u of pool) {
    sug.appendChild(friendCard(u, `<button class="btn mini" type="button" data-act="add">${esc(t('friendAdd'))}</button>`));
  }

  const feed = $('#frFeed');
  feed.innerHTML = '';
  try {
    const r = await api('/api/posts?friends=1');
    const posts = (r.posts || []).slice(0, 8);
    if (!posts.length) feed.innerHTML = `<div class="tiny">${esc(t('friendFeedEmpty'))}</div>`;
    for (const post of posts) {
      const el = document.createElement('div');
      el.className = 'mini-post';
      el.innerHTML = `<b>${esc(post.title)}</b><div class="tiny">${esc(post.author.name)} · ${esc(fmtWhen(post.at))} · ♥ ${post.likes}</div><div class="mini-body">${esc((post.body || '').slice(0, 160))}</div>`;
      feed.appendChild(el);
    }
  } catch (_) {}
}

/* ------------------------------------------------ schedule */

function apptStatus(a) {
  const map = { proposed: 'apptProposed', confirmed: 'apptConfirmed', done: 'apptDone', declined: 'apptDeclined', cancelled: 'apptCancelled' };
  const cls = { proposed: 'warn', confirmed: 'ok', done: 'ok', declined: 'low', cancelled: 'low' };
  return `<span class="reptag ${cls[a.status] || ''}">${esc(t(map[a.status] || a.status))}</span>`;
}

function fmtSlot(a) {
  const d = new Date(a.startAt);
  const e = new Date(a.startAt + a.minutes * 60000);
  const pad = (n) => String(n).padStart(2, '0');
  const hm = (x) => `${pad(x.getHours())}:${pad(x.getMinutes())}`;
  const sameDay = d.toDateString() === e.toDateString();
  const span = sameDay ? `${hm(d)}–${hm(e)}` : `${hm(d)}–${e.getMonth() + 1}/${e.getDate()} ${hm(e)}`;
  return `${d.getMonth() + 1}/${d.getDate()} ${span} · ${a.minutes}${LANG === 'zh' ? '分钟' : 'min'}`;
}

export async function renderAgenda() {
  if (!S.me) return;
  const box = $('#agendaList');
  if (!box) return;
  let list = [];
  try { list = (await api('/api/appointments')).appointments || []; } catch (_) { return; }
  box.innerHTML = '';
  if (!list.length) box.innerHTML = `<div class="tiny">${esc(t('noAppointments'))}</div>`;
  const me = S.me.id;
  for (const a of list.slice(0, 20)) {
    const row = document.createElement('div');
    row.className = 'agenda-row';
    const peer = a.peer ? esc(a.peer.name) : '—';
    row.innerHTML = `
      <div class="agenda-when"><b>${esc(fmtSlot(a))}</b><div class="tiny">${peer}${a.place ? ' · ' + esc(a.place) : ''}</div></div>
      <div class="agenda-right">${apptStatus(a)}</div>`;
    const right = row.querySelector('.agenda-right');
    if (a.status === 'proposed' && a.byId !== me) {
      const ok = document.createElement('button');
      ok.type = 'button'; ok.className = 'btn mini'; ok.textContent = t('confirmAppt');
      ok.onclick = () => apptAct(a.id, 'respond', { accept: true });
      const no = document.createElement('button');
      no.type = 'button'; no.className = 'btn line mini'; no.textContent = t('declineAppt');
      no.onclick = () => apptAct(a.id, 'respond', { accept: false });
      right.append(ok, no);
    } else if (a.status === 'proposed' || a.status === 'confirmed') {
      const cancel = document.createElement('button');
      cancel.type = 'button'; cancel.className = 'btn line mini'; cancel.textContent = t('cancelAppt');
      cancel.onclick = () => apptAct(a.id, 'cancel');
      right.append(cancel);
    }
    if (a.status === 'done' && a.dealId) {
      const rate = document.createElement('button');
      rate.type = 'button'; rate.className = 'btn mini'; rate.textContent = t('rateNow');
      rate.onclick = () => openRate(a.dealId, peer, a.id);
      right.append(rate);
    }
    box.appendChild(row);
  }
}

async function apptAct(id, kind, body) {
  try {
    if (kind === 'respond') await api('/api/appointments/' + id + '/respond', { method: 'POST', body });
    else await api('/api/appointments/' + id + '/cancel', { method: 'POST' });
    renderAgenda();
  } catch (e) { toast(errText(e.code)); }
}

export function openAppt(peerId, opts) {
  const sel = $('#apptPeer');
  sel.innerHTML = '';
  for (const f of S.friendList || []) {
    const o = document.createElement('option');
    o.value = f.id; o.textContent = f.name;
    if (peerId && f.id === peerId) o.selected = true;
    sel.appendChild(o);
  }
  if (peerId && ![...sel.options].some((o) => o.value === peerId)) {
    const peer = (S.thread && S.thread.peer && S.thread.peer.id === peerId && S.thread.peer)
      || (S.peer && S.peer.id === peerId && S.peer) || null;
    const o = document.createElement('option');
    o.value = peerId;
    o.textContent = (peer && (peer.handle || peer.name)) || t('notFriend');
    o.selected = true;
    sel.appendChild(o);
  }
  if (!sel.options.length) { toast(t('noFriends')); return; }
  const pad = (n) => String(n).padStart(2, '0');
  if (opts && opts.past) {
    const d = new Date(Date.now() - 2 * 3600000);
    $('#apptDate').value = d.toISOString().slice(0, 10);
    $('#apptTime').value = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
    $('#apptMinutes').value = '60';
    $('#apptPlace').value = t('tourPlace');
  } else {
    $('#apptDate').value = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
  }
  $('#apptErr').textContent = '';
  $('#appt').hidden = false;
}

async function saveAppt() {
  const peerId = $('#apptPeer').value;
  const date = $('#apptDate').value;
  const time = $('#apptTime').value || '19:00';
  const minutes = Number($('#apptMinutes').value) || 60;
  const place = $('#apptPlace').value.trim();
  if (!date) { $('#apptErr').textContent = t('pickDate'); return; }
  const startAt = new Date(date + 'T' + time + ':00').getTime();
  try {
    await api('/api/appointments', { method: 'POST', body: { peerId, startAt, minutes, place } });
    $('#appt').hidden = true;
    toast(t('proposeTime'));
    if (S.tab === 'me') renderAgenda();
  } catch (e) { $('#apptErr').textContent = errText(e.code); }
}

/* ------------------------------------------------ reviews */

export async function renderPeerReviews(id) {
  const box = $('#peerReviews');
  if (!box) return;
  try {
    const r = await api('/api/reviews?user=' + id);
    const list = r.reviews || [];
    if (!list.length) { box.innerHTML = `<div class="tiny">${esc(t('noReviews'))}</div>`; return; }
    box.innerHTML = `<div class="stars-summary">${starsLine(r.stars)}</div>`;
    for (const rv of list.slice(0, 10)) {
      const el = document.createElement('div');
      el.className = 'mini-post';
      const mine = rv.from && S.me && rv.from.id === S.me.id;
      el.innerHTML = `<b>${starText(rv.stars)}</b> <span class="tiny">${esc(rv.from ? rv.from.name : '')} · ${esc(fmtWhen(rv.createdAt))}</span>${rv.text ? `<div class="mini-body">${esc(rv.text)}</div>` : ''}${rateThumbs(rv.images)}${mine ? `<div class="hstack" style="margin-top:6px;gap:8px"><button class="btn line mini" type="button" data-ed="1">${esc(t('editReview'))}</button><button class="btn line mini" type="button" data-del="1" style="color:#9a3a22">${esc(t('deleteReview'))}</button></div>` : ''}`;
      if (mine) {
        el.querySelector('[data-ed]').onclick = () => openRateEdit(rv);
        el.querySelector('[data-del]').onclick = async () => {
          if (!window.confirm(t('deleteReviewConfirm'))) return;
          try {
            await api('/api/reviews/' + rv.id, { method: 'DELETE' });
            toast(t('reviewDeleted'));
            renderPeerReviews(id);
          } catch (e) { toast(errText(e.code)); }
        };
      }
      box.appendChild(el);
    }
  } catch (_) {}
}

/* ------------------------------------------------ rate modal */

const STAR_PATH = 'M12 2.6l2.9 6.06 6.6.9-4.8 4.62 1.18 6.55L12 17.66l-5.88 3.07L7.3 14.18 2.5 9.56l6.6-.9z';

function paintRateImgs() {
  const box = $('#rateImgs');
  const cnt = $('#rateImgCount');
  if (cnt) cnt.textContent = RT.images.length ? `${RT.images.length}/3` : '';
  if (!box) return;
  box.innerHTML = '';
  RT.images.forEach((url, i) => {
    const d = document.createElement('div');
    d.className = 'img-thumb';
    d.style.backgroundImage = `url('${url}')`;
    const x = document.createElement('button');
    x.type = 'button';
    x.textContent = '✕';
    x.onclick = (e) => { e.stopPropagation(); RT.images.splice(i, 1); paintRateImgs(); };
    d.appendChild(x);
    box.appendChild(d);
  });
}

function paintStars() {
  const box = $('#rateStars');
  if (!box) return;
  box.innerHTML = '';
  for (let i = 1; i <= 5; i++) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'star' + (i <= RT.stars ? ' on' : '');
    b.setAttribute('aria-label', i + ' / 5');
    b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${STAR_PATH}"/></svg>`;
    b.onclick = () => { RT.stars = i; paintStars(); };
    b.onmouseenter = () => box.querySelectorAll('.star').forEach((el, j) => el.classList.toggle('hov', j < i));
    b.onmouseleave = () => box.querySelectorAll('.star').forEach((el) => el.classList.remove('hov'));
    box.appendChild(b);
  }
}

function resetRateHead() {
  const title = $('#rateTitle');
  if (title) title.textContent = t('rateTitle');
  const save = $('#rateSave');
  if (save) save.textContent = t('submitRating');
}

export function openRateEdit(review) {
  if (!review) return;
  RT.editing = review.id;
  RT.dealId = review.dealId || '';
  RT.appointmentId = '';
  RT.peerName = '';
  RT.stars = review.stars || 5;
  RT.images = (review.images || []).slice();
  const txt = $('#rateText');
  if (txt) txt.value = review.text || '';
  const share = $('#rateShare');
  if (share) share.checked = false;
  const title = $('#rateTitle');
  if (title) title.textContent = t('editRateTitle');
  const save = $('#rateSave');
  if (save) save.textContent = t('saveEdit');
  paintStars();
  paintRateImgs();
  const modal = $('#rate');
  if (modal) modal.hidden = false;
}

export function openRate(dealId, peerName, appointmentId) {
  RT.dealId = dealId;
  RT.appointmentId = appointmentId || '';
  RT.peerName = peerName || '';
  RT.editing = '';
  resetRateHead();
  RT.stars = 5;
  RT.images = [];
  const txt = $('#rateText');
  if (txt) txt.value = '';
  const share = $('#rateShare');
  if (share) share.checked = false;
  paintStars();
  paintRateImgs();
  $('#rateText').value = '';
  $('#rateErr').textContent = '';
  $('#rate').hidden = false;
}

async function saveRate() {
  try {
    const shareEl = $('#rateShare');
    const payload = { stars: RT.stars, text: $('#rateText').value.trim(), images: RT.images.slice() };
    if (RT.editing) await api('/api/reviews/' + RT.editing, { method: 'PATCH', body: payload });
    else await api('/api/reviews', { method: 'POST', body: { ...payload, dealId: RT.dealId, appointmentId: RT.appointmentId || '', share: !!(shareEl && shareEl.checked) } });
    if (shareEl) shareEl.checked = false;
    $('#rate').hidden = true;
    toast(RT.editing ? t('reviewUpdated') : t('ratingSent'));
    try {
      window.dispatchEvent(new CustomEvent('wex:review', { detail: { dealId: RT.dealId, appointmentId: RT.appointmentId || '' } }));
    } catch (_) {}
    if (S.peer) renderPeerReviews(S.peer.id);
    renderAgenda();
    if (hooks.renderDeal) hooks.renderDeal();
    if (hooks.loadPosts) hooks.loadPosts();
  } catch (e) { $('#rateErr').textContent = e.code === 'already_reviewed' ? t('ratingAlready') : errText(e.code); }
}

/* ------------------------------------------------ report modal */

export function openReport(targetType, targetId) {
  RT.targetType = targetType;
  RT.targetId = targetId;
  $('#reportDetail').value = '';
  $('#reportErr').textContent = '';
  $('#report').hidden = false;
}

async function saveReport() {
  try {
    await api('/api/reports', { method: 'POST', body: { targetType: RT.targetType, targetId: RT.targetId, reason: $('#reportReason').value, detail: $('#reportDetail').value.trim() } });
    $('#report').hidden = true;
    toast(t('reported'));
  } catch (e) { $('#reportErr').textContent = errText(e.code); }
}

/* ------------------------------------------------ rules */

const RULES = [['r1t', 'r1b'], ['r2t', 'r2b'], ['r3t', 'r3b'], ['r4t', 'r4b'], ['r5t', 'r5b'], ['r6t', 'r6b']];

export function renderRules() {
  const box = $('#rulesBody');
  if (!box) return;
  box.innerHTML = '';
  RULES.forEach(([kt, kb], i) => {
    const el = document.createElement('div');
    el.className = 'rule-row';
    el.innerHTML = `<div class="rule-n">${i + 1}</div><div><b>${esc(t(kt))}</b><div class="tiny" style="margin-top:4px">${esc(t(kb))}</div></div>`;
    box.appendChild(el);
  });
  const pen = document.createElement('div');
  pen.className = 'rule-row';
  pen.innerHTML = `<div class="rule-n">!</div><div><b>${esc(t('penaltiesTitle'))}</b>
    <div class="tiny" style="margin-top:4px">${esc(t('p1'))}<br/>${esc(t('p2'))}<br/>${esc(t('p3'))}<br/>${esc(t('p4'))}</div>
    <div class="tiny" style="margin-top:6px">${esc(t('penaltyNote'))}</div></div>`;
  box.appendChild(pen);
}

/* ------------------------------------------------ self cards */

const NEWBIE_ICONS = { avatar: '🖼️', bio: '📝', teach: '🎯', learn: '🌱', avail: '🕒', hello: '👋', firstTrade: '🤝', review: '⭐' };

export function renderSelfTrust() {
  const me = S.me;
  if (!me) return;
  const rep = me.reputation == null ? 100 : me.reputation;
  const box = $('#repBox');
  if (box) {
    const cls = rep >= 80 ? 'ok' : rep >= 60 ? 'warn' : rep >= 40 ? 'low' : 'bad';
    const note = rep >= 80 ? t('repGood') : rep >= 60 ? t('repWarn') : rep >= 40 ? t('repLow') : rep >= 20 ? t('repMuted') : t('repBanned');
    box.innerHTML = `<div class="rep-line"><b class="rep-num ${cls}">${rep}</b><span class="tiny">${esc(t('reputationHint'))}</span></div>
      <div class="rep-bar"><div class="rep-fill ${cls}" style="width:${Math.min(100, rep)}%"></div></div>
      <div class="tiny" style="margin-top:6px">${esc(note)}</div>`;
  }
  if (hooks.renderProfileProgress) hooks.renderProfileProgress();
  const tasksBox = $('#newbieTasks');
  const protBox = $('#newbieProtect');
  const isNewbie = !!(me.state && me.state.newbie);
  if (tasksBox) tasksBox.innerHTML = '';
  if (protBox) protBox.innerHTML = '';
  if (!isNewbie) return;
  const tasks = me.newbieTasks || [];
  const done = tasks.filter((x) => x.done).length;
  const until = new Date(me.newbieUntil).toLocaleDateString();
  const pct = tasks.length ? Math.round((done / tasks.length) * 100) : 0;
  if (tasksBox) {
    tasksBox.innerHTML = `
      <div class="section-title" style="margin-top:16px">${esc(t('newbieTasksTitle'))}<span class="tiny" style="float:right;font-weight:600;margin-left:8px">${done}/${tasks.length}</span></div>
      <div class="qlist">${tasks.map((x) => `<div class="quest${x.done ? ' done' : ''}">
        <span class="qmark">${x.done ? '✓' : (NEWBIE_ICONS[x.id] || '○')}</span>
        <span class="qname">${esc(t('newbieTask' + x.id.charAt(0).toUpperCase() + x.id.slice(1)))}</span>
        <span class="qnum">+${x.reward}</span>
      </div>`).join('')}</div>`;
  }
  if (protBox) {
    protBox.innerHTML = `
      <div class="np-row"><b>${esc(t('newbieProtectTitle'))}</b><span class="tiny">${esc(t('newbieProtectStatus').replace('{n}', done).replace('{m}', tasks.length).replace('{d}', until))}</span></div>
      <div class="np-bar"><span style="width:${pct}%"></span></div>`;
  }
}

/* ------------------------------------------------ staff reports */

export async function renderAdminReports(key) {
  const box = $('#adminReports');
  if (!box) return;
  try {
    const r = await api('/api/admin/reports?key=' + encodeURIComponent(key));
    box.innerHTML = '';
    if (!r.reports.length) { box.innerHTML = `<div class="tiny">${esc(t('noReports'))}</div>`; return; }
    for (const rep of r.reports.slice(0, 30)) {
      const el = document.createElement('div');
      el.className = 'report-row';
      const who = rep.target ? rep.target.name : rep.post ? rep.post.title : rep.targetId;
      el.innerHTML = `<div class="tx"><b>${esc(rep.reason)}</b> <span class="tiny">${esc(rep.from ? rep.from.name : '')} → ${esc(who)}</span>
        ${rep.detail ? `<div class="tiny">${esc(rep.detail)}</div>` : ''}
        <span class="reptag ${rep.status === 'open' ? 'warn' : 'low'}">${esc(rep.status)}</span></div>`;
      if (rep.status === 'open') {
        const pen = document.createElement('input');
        pen.type = 'number'; pen.value = '10'; pen.min = '0'; pen.max = '50';
        pen.className = 'pen-input';
        const ok = document.createElement('button');
        ok.type = 'button'; ok.className = 'btn danger mini'; ok.textContent = t('uphold');
        ok.onclick = async () => {
          try {
            await api('/api/admin/reports/' + rep.id + '/resolve?key=' + encodeURIComponent(key), { method: 'POST', body: { action: 'uphold', penalty: Number(pen.value) || 10 } });
            renderAdminReports(key); hooks.reloadFriends();
          } catch (e) { toast(errText(e.code)); }
        };
        const no = document.createElement('button');
        no.type = 'button'; no.className = 'btn line mini'; no.textContent = t('dismissBtn');
        no.onclick = async () => {
          try {
            await api('/api/admin/reports/' + rep.id + '/resolve?key=' + encodeURIComponent(key), { method: 'POST', body: { action: 'dismiss' } });
            renderAdminReports(key);
          } catch (e) { toast(errText(e.code)); }
        };
        el.append(pen, ok, no);
      }
      box.appendChild(el);
    }
  } catch (_) {}
}

/* ------------------------------------------------ wiring */

function wireRateImages() {
  const btn = $('#rateImgBtn');
  if (!btn || btn.dataset.wired) return;
  btn.dataset.wired = '1';
  btn.onclick = () => {
    if (RT.images.length >= 3) { toast(t('maxImages')); return; }
    pickImage(1200, (url) => { RT.images.push(url); paintRateImgs(); });
  };
}

export function wireTrust() {
  wireRateImages();
  $('#rateClose').onclick = () => { $('#rate').hidden = true; };
  $('#rateCancel').onclick = () => { $('#rate').hidden = true; };
  $('#rate').onclick = (e) => { if (e.target.id === 'rate') $('#rate').hidden = true; };
  $('#rateSave').onclick = saveRate;

  $('#reportClose').onclick = () => { $('#report').hidden = true; };
  $('#reportCancel').onclick = () => { $('#report').hidden = true; };
  $('#report').onclick = (e) => { if (e.target.id === 'report') $('#report').hidden = true; };
  $('#reportSave').onclick = saveReport;

  $('#apptClose').onclick = () => { $('#appt').hidden = true; };
  $('#apptCancel').onclick = () => { $('#appt').hidden = true; };
  $('#appt').onclick = (e) => { if (e.target.id === 'appt') $('#appt').hidden = true; };
  $('#apptSave').onclick = saveAppt;

  $('#agendaNew').onclick = () => openAppt(S.peer ? S.peer.id : '');
  $('#peerReport').onclick = () => { if (S.peer) openReport('user', S.peer.id); };
  $('#rulesBack').onclick = () => hooks.setTab('me');
}

export { RT };
