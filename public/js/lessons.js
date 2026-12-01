import { S, LANG, t, esc, pick, toast, errText, api, hooks, fmtWhen, $, $$ } from './core.js';
import { skillById, skillName } from './components.js';

function slot(ts) {
  const d = new Date(ts);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getMonth() + 1}/${d.getDate()} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

function dealSkillLabel(d) {
  const sk = d && d.skillId ? skillById(d.skillId) : null;
  return sk ? skillName(sk) : ((d && d.skill) || '');
}

function slotRange(ts, minutes) {
  const d = new Date(ts);
  const e = new Date(ts + (minutes || 60) * 60000);
  const p = (n) => String(n).padStart(2, '0');
  const hm = (x) => `${p(x.getHours())}:${p(x.getMinutes())}`;
  const span = d.toDateString() === e.toDateString() ? `${hm(d)}–${hm(e)}` : `${hm(d)}–${e.getMonth() + 1}/${e.getDate()} ${hm(e)}`;
  return `${d.getMonth() + 1}/${d.getDate()} ${span}`;
}

function statusTag(s) {
  const map = { proposed: ['apptProposed', 'warn'], confirmed: ['apptConfirmed', 'ok'], done: ['apptDone', 'ok'], declined: ['apptDeclined', 'low'], cancelled: ['apptCancelled', 'low'] };
  const [k, c] = map[s] || ['apptProposed', ''];
  return `<span class="reptag ${c}">${esc(t(k))}</span>`;
}


function weekStart() {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

function periodIndexFor(ts) {
  const d = new Date(ts);
  const mins = d.getHours() * 60 + d.getMinutes();
  for (const p of S.meta.periods) {
    const sh = Number(p.start.slice(0, 2)) * 60 + Number(p.start.slice(3, 5));
    const eh = Number(p.end.slice(0, 2)) * 60 + Number(p.end.slice(3, 5));
    if (mins >= sh && mins < eh) return p.i;
  }
  return 0;
}

function renderWeek(appts) {
  const box = $('#weekGrid');
  if (!box) return;
  const start = weekStart();
  const end = start + 7 * 86400000;
  const dayIdx = (ts) => Math.floor((ts - start) / 86400000);
  const list = appts.filter((a) => ['proposed', 'confirmed', 'done'].includes(a.status) && a.startAt >= start && a.startAt < end);
  box.innerHTML = '';
  const grid = document.createElement('div');
  grid.className = 'week-grid';
  const head = document.createElement('div');
  head.className = 'week-head';
  const labels = [];
  for (let i = 0; i < 7; i++) {
    const d = new Date(start + i * 86400000);
    labels.push(`${d.getMonth() + 1}/${d.getDate()}`);
  }
  head.innerHTML = '<span></span>' + labels.map((x) => `<span>${esc(x)}</span>`).join('');
  grid.appendChild(head);
  for (const p of S.meta.periods) {
    const row = document.createElement('div');
    row.className = 'week-row';
    row.innerHTML = `<span class="week-lbl">${p.i}</span>` + labels.map(() => '<span class="week-cell"></span>').join('');
    grid.appendChild(row);
  }
  box.appendChild(grid);
  if (!list.length) {
    const tip = document.createElement('div');
    tip.className = 'tiny';
    tip.style.marginTop = '8px';
    tip.textContent = t('weekEmpty');
    box.appendChild(tip);
  }
  const rows = grid.querySelectorAll('.week-row');
  for (const a of list) {
    const di = dayIdx(a.startAt);
    const pi = periodIndexFor(a.startAt);
    const row = rows[pi - 1];
    if (!row || di < 0 || di > 6) continue;
    const cell = row.querySelectorAll('.week-cell')[di];
    if (!cell) continue;
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'week-appt ' + (a.status === 'done' ? 'done' : a.status === 'confirmed' ? 'ok' : 'warn');
    chip.textContent = `${slot(a.startAt).slice(-5)} ${a.peer ? a.peer.name : ''}`;
    chip.title = `${slotRange(a.startAt, a.minutes)} · ${a.place || ''}`;
    chip.onclick = () => { if (a.dealId) openDeal(a.dealId); };
    cell.appendChild(chip);
  }
}

export async function renderLessons() {
  const up = $('#lessonsUpcoming');
  const list = $('#lessonsList');
  if (!up || !list) return;
  let deals = [];
  let appts = [];
  try {
    const [d, a] = await Promise.all([api('/api/deals'), api('/api/appointments')]);
    deals = d.deals || [];
    appts = a.appointments || [];
  } catch (_) { return; }

  renderWeek(appts);
  const soon = appts.filter((a) => ['proposed', 'confirmed'].includes(a.status) && a.startAt > Date.now() - 3600000).sort((a, b) => a.startAt - b.startAt).slice(0, 3);
  up.innerHTML = '';
  if (!soon.length) up.innerHTML = `<div class="tiny">${esc(t('dealNoAppt'))}</div>`;
  for (const a of soon) {
    const row = document.createElement('div');
    row.className = 'agenda-row';
    row.innerHTML = `<div class="agenda-when"><b>${esc(slotRange(a.startAt, a.minutes))}</b><div class="tiny">${esc(a.peer ? a.peer.name : '')}${a.place ? ' · ' + esc(a.place) : ''}</div></div>
      <div class="agenda-right">${statusTag(a.status)}</div>`;
    if (a.dealId) {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'btn mini'; b.textContent = t('openDeal');
      b.onclick = () => openDeal(a.dealId);
      row.querySelector('.agenda-right').appendChild(b);
    }
    up.appendChild(row);
  }

  list.innerHTML = '';
  if (!deals.length) list.innerHTML = `<div class="tiny">${esc(t('noLessons'))}</div>`;
  for (const d of deals) {
    const el = document.createElement('div');
    el.className = 'lesson-card';
    const pct = d.sessions ? Math.round((d.done / d.sessions) * 100) : 0;
    el.innerHTML = `
      <div class="lesson-main">
        <b>${esc(dealSkillLabel(d))}</b>
        <div class="tiny">${esc(d.peer ? d.peer.name : '')} · ${esc(d.minutes)}${LANG === 'zh' ? '分钟/节' : 'min/session'}</div>
      </div>
      <div class="lesson-bar"><span style="width:${pct}%"></span></div>
      <div class="tiny">${esc(t('sessionsDone').replace('{n}', d.done).replace('{m}', d.sessions))}${d.nextAt ? ' · ' + esc(slotRange(d.nextAt, d.minutes)) : ''}</div>
      ${d.pendingReviews ? `<div class="tiny" style="color:#9a3a22">${esc(t('pendingReviewHint').replace('{n}', d.pendingReviews))}</div>` : ''}
      ${d.needNext ? `<div class="tiny" style="color:#8a5a12">${esc(t('needNextHint').replace('{n}', d.sessions - d.done))}</div>` : ''}
      <button class="btn mini" type="button">${esc(t('openDeal'))}</button>`;
    el.querySelector('button').onclick = () => openDeal(d.id);
    list.appendChild(el);
  }
}

export async function openDeal(id) {
  let r;
  try { r = await api('/api/deals/' + id); } catch (e) { toast(errText(e.code)); return; }
  S.deal = r;
  renderDeal();
  hooks.show('deal');
}

export function renderDeal() {
  const r = S.deal;
  if (!r) return;
  const d = r.deal;
  const head = $('#dealHead');
  head.innerHTML = `
    <div class="hstack" style="justify-content:space-between;align-items:flex-start">
      <div>
        <h2 style="margin:0">${esc(dealSkillLabel(d))}</h2>
        <div class="tiny" style="margin-top:4px">${esc(r.peer ? r.peer.name : '')} · ${esc(d.sessions)} ${LANG === 'zh' ? '节' : 'sessions'} · ${esc(d.minutes)}${LANG === 'zh' ? '分钟' : 'min'}</div>
      </div>
      ${statusTag(d.status === 'accepted' ? 'confirmed' : 'cancelled')}
    </div>
    <div class="hstack" style="margin-top:10px;flex-wrap:wrap">
      <button class="btn mini" id="dealBook" type="button">${esc(t('dealBook'))}</button>
      <button class="btn line mini" id="dealReport" type="button">${esc(t('report'))}</button>
    </div>`;

  $('#dealBook').onclick = () => { if (r.peer) hooks.openAppt(r.peer.id); };
  $('#dealReport').onclick = () => hooks.openReport('deal', d.id);

  const pct = d.sessions ? Math.round((r.progress.done / d.sessions) * 100) : 0;
  $('#dealProgress').innerHTML = `
    <div class="rep-bar" style="margin-top:4px"><div class="rep-fill" style="width:${pct}%"></div></div>
    <div class="tiny" style="margin-top:6px">${esc(t('sessionsDone').replace('{n}', r.progress.done).replace('{m}', d.sessions))}</div>
    ${r.progress.needNext ? `<div class="tiny" style="color:#8a5a12;margin-top:4px">${esc(t('needNextHint').replace('{n}', d.sessions - r.progress.done))}</div>` : ''}`;

  const ap = $('#dealAppts');
  ap.innerHTML = '';
  if (!r.appointments.length) ap.innerHTML = `<div class="tiny">${esc(t('dealNoAppt'))}</div>`;
  for (const a of r.appointments) {
    const row = document.createElement('div');
    row.className = 'agenda-row';
    row.innerHTML = `<div class="agenda-when"><b>${esc(slotRange(a.startAt, a.minutes))}</b><div class="tiny">${a.place ? esc(a.place) : ''}</div></div>
      <div class="agenda-right">${statusTag(a.status)}</div>`;
    if (a.canReview) {
      const rb = document.createElement('button');
      rb.type = 'button';
      rb.className = 'btn mini';
      rb.textContent = t('rateSession');
      rb.onclick = () => hooks.openRate(d.id, r.peer ? r.peer.name : '', a.id);
      row.querySelector('.agenda-right').appendChild(rb);
    } else if (a.reviewed) {
      row.querySelector('.agenda-right').insertAdjacentHTML('beforeend', ` <span class="tiny">${esc(t('reviewedBadge'))}</span>`);
    }
    ap.appendChild(row);
  }

  const rv = $('#dealReviews');
  rv.innerHTML = '';
  const mine = r.myReview;
  const theirs = r.peerReview;
  const block = (label, item) => {
    const el = document.createElement('div');
    el.className = 'mini-post';
    el.innerHTML = `<b>${esc(label)}</b> ${item ? `<span class="stars-inline">${'★'.repeat(item.stars)}${'☆'.repeat(5 - item.stars)}</span>` : `<span class="tiny">${esc(t('dealNoReview'))}</span>`}${item && item.text ? `<div class="mini-body">${esc(item.text)}</div>` : ''}${item && item.images && item.images.length ? `<div class="img-strip" style="margin-top:6px">${item.images.map((u) => `<div class="img-thumb" style="background-image:url('${esc(u)}')"></div>`).join('')}</div>` : ''}${item && item.from && S.me && item.from.id === S.me.id ? `<div class="hstack" style="margin-top:6px;gap:8px"><button class="btn line mini" type="button" data-rev-ed="1">${esc(t('editReview'))}</button><button class="btn line mini" type="button" data-rev-del="1" style="color:#9a3a22">${esc(t('deleteReview'))}</button></div>` : ''}`;
    if (item && item.from && S.me && item.from.id === S.me.id) {
      const b1 = el.querySelector('[data-rev-ed]');
      const b2 = el.querySelector('[data-rev-del]');
      if (b1) b1.onclick = () => hooks.openRateEdit && hooks.openRateEdit(item);
      if (b2) b2.onclick = async () => {
        if (!window.confirm(t('deleteReviewConfirm'))) return;
        try { await api('/api/reviews/' + item.id, { method: 'DELETE' }); toast(t('reviewDeleted')); renderDeal(); } catch (e2) { toast(errText(e2.code)); }
      };
    }
    rv.appendChild(el);
  };
  block(t('dealReviewMine'), mine);
  block(t('dealReviewTheirs'), theirs);
  for (const sr of (r.sessionReviews || []).slice(-10)) {
    const row = document.createElement('div');
    row.className = 'mini-post';
    row.innerHTML = `<b>${esc(t('sessionReview'))}</b> <span class="stars-inline">${'\u2605'.repeat(sr.stars)}${'\u2606'.repeat(5 - sr.stars)}</span> <span class="tiny">${esc(sr.mine ? t('dealReviewMine') : t('dealReviewTheirs'))}</span>${sr.text ? `<div class="mini-body">${esc(sr.text)}</div>` : ''}`;
    rv.appendChild(row);
  }
  if (!mine) {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'btn mini'; b.textContent = t('rateNow');
    b.onclick = () => hooks.openRate(d.id);
    rv.appendChild(b);
  }
}

export function renderProfileProgress() {
  const me = S.me;
  const box = $('#profileProgressBox');
  if (!me || !box) return;
  const items = [
    ['avatar', !!(me.avatar || '')],
    ['bio', (me.bio || '').trim().length >= 6],
    ['teach', (me.teach || []).length > 0],
    ['learn', (me.learn || []).length > 0],
    ['avail', (me.avail || []).length > 0],
  ];
  const done = items.filter((x) => x[1]).length;
  const pct = Math.round((done / items.length) * 100);
  const pctEl = $('#profilePct');
  if (pctEl) pctEl.textContent = pct + '%';
  const target = { avatar: 'profile', bio: 'profile', teach: 'skills', learn: 'skills', avail: 'schedule' };
  const titles = { avatar: 'newbieTaskAvatar', bio: 'newbieTaskBio', teach: 'newbieTaskTeach', learn: 'newbieTaskLearn', avail: 'newbieTaskAvail' };
  box.innerHTML = `<div class="rep-bar"><div class="rep-fill" style="width:${pct}%"></div></div>`;
  for (const [id, ok] of items) {
    const row = document.createElement('div');
    row.className = 'quiz-row';
    row.innerHTML = `<span>${ok ? '✓' : '○'}</span><span>${esc(t(titles[id]))}</span>`;
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'btn line mini'; b.textContent = ok ? t('openDeal') : t('completeNow');
    b.onclick = () => { hooks.setTab('me'); hooks.setMeTab(target[id]); };
    row.appendChild(b);
    box.appendChild(row);
  }
}
