'use strict';
/* profile：「我的」页面（按模块各自保存）+ 添加教学技能的引导 */

import { S, LANG, t, errText, esc, pick, toast, api, hooks, avatarHtml, hueColor, initials, fmtWhen, $, $$ } from './core.js';
import {
  catOf, skillById, skillName, searchSkills, openSkillPicker, renderTimetable,
  periodsInBand, pickImage, imageStrip, openLevelPicker, levelButtonHtml, levelHint, levelLabel,
} from './components.js';
import { askHandleConfirm } from './onboarding.js';

/* ------------------------------------------------ 渲染 */

export function renderMe() {
  const me = S.me;
  if (!me) return;
  renderBasic();
  renderQuestList();
  renderMyPosts();
  const tc = $('#teachCount'); if (tc) tc.textContent = (S.me.teach || []).length;
  const lc = $('#learnCount'); if (lc) lc.textContent = (S.me.learn || []).length;
  if (hooks.renderSelfTrust) hooks.renderSelfTrust();
  renderTeach();
  renderLearn();
  renderSchedule();
}

async function renderMyPosts() {
  const box = $('#myPosts');
  if (!box) return;
  try {
    const r = await api('/api/posts?mine=1');
    const list = (r.posts || []).slice(0, 8);
    box.innerHTML = list.length ? '' : '<div class="tiny">' + esc(t('spaceEmpty')) + '</div>';
    for (const post of list) {
      const el = document.createElement('div');
      el.className = 'mini-post';
      el.innerHTML = '<b>' + esc(post.title) + '</b><div class="tiny">' + esc(fmtWhen(post.at)) + ' · ♥ ' + post.likes + '</div><div class="mini-body">' + esc((post.body || '').slice(0, 140)) + '</div>';
      box.appendChild(el);
    }
  } catch (_) { box.innerHTML = ''; }
}

function renderBasic() {
  const me = S.me;
  const av = $('#meAvatar');
  if (me.avatar) {
    av.textContent = '';
    av.classList.add('has-img');
    av.style.background = '';
    av.style.backgroundImage = `url('${me.avatar}')`;
    av.style.backgroundSize = 'cover';
    av.style.backgroundPosition = 'center';
  } else {
    av.classList.remove('has-img');
    av.style.backgroundImage = '';
    av.textContent = initials(me.name);
    av.style.background = hueColor(me.hue);
  }
  $('#meHandle').textContent = me.name;
  $('#meReal').textContent = LANG === 'zh' ? (me.realName || '') : (me.realNameEn || me.realName || '');
  $('#bioInput').value = me.bio || '';
  $('#meIdRow').textContent = `${t('handleLabel')}: ${me.name}`;
}

function renderQuestList() {
  const ql = $('#questList');
  ql.innerHTML = '';
  const title = document.createElement('div');
  title.className = 'section-title';
  title.style.margin = '0 0 6px';
  title.textContent = t('dailyQuests');
  ql.appendChild(title);

  for (const q of S.meta.quests) {
    const p = (S.questProgress && S.questProgress[q.id]) || { n: 0, target: q.target || 1, done: false };
    const done = p.done || (S.quests && S.quests[q.id]);
    const el = document.createElement('div');
    el.className = 'quest' + (done ? ' done' : '');
    const progress = p.target > 1 ? `<span class="qnum">${done ? p.target : p.n}/${p.target}</span>` : '';
    el.innerHTML = `<span class="qmark">${done ? '✓' : q.emoji}</span><span class="qname">${esc(pick(q))}</span>${progress}`;
    ql.appendChild(el);
  }

  const hint = document.createElement('div');
  hint.className = 'tiny';
  hint.style.marginTop = '8px';
  hint.textContent = t('resetsDaily') + (S.questDay ? ' · ' + S.questDay : '');
  ql.appendChild(hint);
}

function levelOptions(sel) {
  return S.meta.levels.map((l) => `<option value="${l.level}" ${l.level === sel ? 'selected' : ''}>Lv${l.level} · ${esc(pick(l))}</option>`).join('');
}

function skillButtonHtml(item) {
  const sk = skillById(item.skillId);
  const c = catOf(item.cat);
  return `<button class="skill-btn" type="button">
      <span>${esc(sk ? skillName(sk) : item.name || t('chooseSkill'))}</span>
      <small>${esc(c ? pick(c) : t('chooseSkill'))}</small>
    </button>`;
}

const TEACH_COLLAPSED = new Set();
const teachKey = (item) => `${item.skillId || ''}|${item.name || ''}|${item.id || ''}`;
function teachMissing(item) {
  const missing = [];
  if (!(item.desc || '').trim()) missing.push(t('missingDesc'));
  if (!(item.proof || '').trim() && !(item.images || []).length) missing.push(t('missingProof'));
  return missing;
}

export function renderTeach() {
  const box = $('#teachEditor');
  box.innerHTML = '';
  const list = (S.me.teach || []).slice();
  const read = () => list.map((item, i) => {
    const el = box.querySelector(`[data-i="${i}"]`);
    if (!el) return item;
    return Object.assign({}, item, {
      level: item.level,
      desc: el.querySelector('.t-desc').value,
      proof: el.querySelector('.t-proof').value,
      cashTopUp: Math.min(Number(S.meta.maxTopUp || 60), Math.max(0, Math.round(Number(el.querySelector('.t-cash').value) || 0))),
    });
  });
  box._read = read;

  const paint = () => {
    box.innerHTML = '';
    list.forEach((item, i) => {
      const el = document.createElement('div');
      const key = teachKey(item);
      const collapsed = TEACH_COLLAPSED.has(key);
      const missing = teachMissing(item);
      const maxTopUp = S.meta.maxTopUp || 60;
      const unitPrice = S.meta.unitPrice || 30;
      const coef = (S.meta.coef && S.meta.coef[item.level]) || 1;
      const sug = Math.min(maxTopUp, Math.max(0, Math.round(unitPrice * (coef - 1))));
      el.className = 'teach-item' + (collapsed ? ' collapsed' : '');
      el.dataset.i = i;
      el.innerHTML = `
        <div class="teach-head">
          <button class="fold-btn teach-fold${collapsed ? ' collapsed' : ''}" type="button" aria-expanded="${!collapsed}">\u25be</button>
          <div class="teach-title"><b>${esc(skillName(skillById(item.skillId)) || item.name || t('pickSkill'))}</b><span class="tiny">${esc(levelLabel(item.level))}</span></div>
          ${missing.length
            ? `<span class="reptag warn">${esc(t('incompleteBadge'))}</span>`
            : `<span class="reptag ok">${esc(t('teachComplete'))}</span>`}
        </div>
        ${collapsed && missing.length ? `<div class="tiny teach-warn">${esc(t('incompleteHint').replace('{list}', missing.join(' / ')))}</div>` : ''}
        <div class="teach-body">
        <div class="field" style="margin:0"><label>${esc(t('teachRow'))}</label>${skillButtonHtml(item)}</div>
        <div class="field" style="margin:9px 0 0"><label>${esc(t('levelRow'))}</label>${levelButtonHtml(item.level, item.cat)}</div>
        <div class="field" style="margin:9px 0 0"><label>${esc(t('cashTopUpLabel'))}</label>
          <input class="t-cash" type="number" min="0" max="${maxTopUp}" step="1" value="${item.cashTopUp || 0}" inputmode="numeric" />
          <div class="tiny t-cash-hint" style="margin-top:6px">${esc(t('cashTopUpHint').replace('{sug}', sug).replace('{max}', maxTopUp))}</div>
        </div>
        <div class="field" style="margin:9px 0 0"><label>${esc(t('descRow'))}</label><textarea class="t-desc" maxlength="300">${esc(item.desc || '')}</textarea></div>
        <div class="field" style="margin:9px 0 0"><label>${esc(t('proofRow'))}</label><input class="t-proof" maxlength="200" value="${esc(item.proof || '')}" /></div>
        <div class="img-strip" data-imgs></div>
        <div class="hstack" style="margin-top:8px">
          <button class="btn sec mini t-img" type="button">${esc(t('uploadImage'))}</button>
          <span class="tiny">${esc(t('imagesHint'))}</span>
        </div>
        <button class="btn danger mini t-del" type="button" style="margin-top:9px">${esc(t('remove'))}</button>
        </div>`;
      el.querySelector('.teach-head').onclick = (ev) => {
        if (ev.target.closest && ev.target.closest('.fold-btn')) return;
        if (TEACH_COLLAPSED.has(key)) TEACH_COLLAPSED.delete(key); else TEACH_COLLAPSED.add(key);
        paint();
      };
      const fold = el.querySelector('.teach-fold');
      if (fold) fold.onclick = (ev) => {
        ev.stopPropagation();
        if (TEACH_COLLAPSED.has(key)) TEACH_COLLAPSED.delete(key); else TEACH_COLLAPSED.add(key);
        paint();
      };
      if (el.querySelector('.lv-btn')) el.querySelector('.lv-btn').onclick = () => openLevelPicker(item.level, item.cat, (lv) => { item.level = lv; paint(); });
      el.querySelector('.skill-btn').onclick = () => openSkillPicker((sk) => {
        const cur = read();
        cur[i] = Object.assign({}, cur[i], { skillId: sk.id, cat: sk.cat, name: skillName(sk) });
        list.length = 0; cur.forEach((x) => list.push(x));
        paint();
      });
      const strip = el.querySelector('[data-imgs]');
      (item.images || []).forEach((url, k) => {
        const d = document.createElement('div');
        d.className = 'img-thumb';
        d.style.backgroundImage = `url('${url}')`;
        const x = document.createElement('button');
        x.type = 'button'; x.textContent = '✕';
        x.onclick = () => {
          const cur = read();
          cur[i].images = (cur[i].images || []).filter((_, idx) => idx !== k);
          list.length = 0; cur.forEach((y) => list.push(y));
          paint();
        };
        d.appendChild(x);
        strip.appendChild(d);
      });
      el.querySelector('.t-img').onclick = () => {
        if ((item.images || []).length >= 3) return toast(t('imagesHint'));
        pickImage(1000, (url) => {
          const cur = read();
          cur[i].images = (cur[i].images || []).concat(url);
          list.length = 0; cur.forEach((y) => list.push(y));
          paint();
        });
      };
      const cashEl = el.querySelector('.t-cash');
      if (cashEl) cashEl.oninput = () => {
        let v = Math.round(Number(cashEl.value) || 0);
        if (v < 0) v = 0;
        if (v > maxTopUp) { v = maxTopUp; toast(t('cashTopUpOver').replace('{max}', maxTopUp)); }
        cashEl.value = v;
      };
      el.querySelector('.t-del').onclick = () => {
        const cur = read(); cur.splice(i, 1);
        list.length = 0; cur.forEach((x) => list.push(x));
        paint();
      };
      box.appendChild(el);
    });
    if (!list.length) box.innerHTML = `<div class="tiny">${esc(t('meNoTeach'))}</div>`;
  };
  paint();
}

export function renderLearn() {
  const box = $('#learnEditor');
  box.innerHTML = '';
  const list = (S.me.learn || []).slice();
  const read = () => list.map((item, i) => {
    const el = box.querySelector(`[data-i="${i}"]`);
    if (!el) return item;
    return item;
  });
  box._read = read;

  const paint = () => {
    box.innerHTML = '';
    list.forEach((item, i) => {
      const el = document.createElement('div');
      el.className = 'teach-item';
      el.dataset.i = i;
      el.innerHTML = `
        <div class="field" style="margin:0"><label>${esc(t('teachRow'))}</label>${skillButtonHtml(item)}</div>
        <button class="btn danger mini l-del" type="button" style="margin-top:9px">${esc(t('remove'))}</button>`;
      el.querySelector('.skill-btn').onclick = () => openSkillPicker((sk) => {
        list[i] = { skillId: sk.id, cat: sk.cat, name: skillName(sk) };
        paint();
      });
      el.querySelector('.l-del').onclick = () => { list.splice(i, 1); paint(); };
      box.appendChild(el);
    });
    if (!list.length) box.innerHTML = `<div class="tiny">${esc(t('meNoLearn'))}</div>`;
  };
  paint();
}

export function renderSchedule() {
  S.avail = new Set(S.me.avail || []);
  drawSchedule();
}

function scheduleDirty() {
  const saved = new Set(S.me.avail || []);
  if (saved.size !== S.avail.size) return true;
  for (const v of S.avail) if (!saved.has(v)) return true;
  return false;
}

function scheduleSummary() {
  const el = $('#savedAvail');
  if (!el) return;
  const saved = (S.me.avail || []).length;
  const cur = S.avail.size;
  if (!saved && !cur) { el.textContent = t('availEmpty'); return; }
  if (!cur) { el.textContent = t('availNoneNow'); return; }
  el.textContent = scheduleDirty()
    ? t('availEditing').replace('{n}', cur).replace('{m}', saved)
    : t('availSaved').replace('{n}', saved);
}

function drawSchedule(skipGrid) {
  scheduleSummary();
  const dayBox = $('#dayChips');
  const bandBox = $('#bandChips');
  dayBox.innerHTML = '';
  bandBox.innerHTML = '';
  const dayAll = (d) => S.meta.periods.every((p) => S.avail.has(`${d.id}-${p.i}`));
  const dayAny = (d) => S.meta.periods.some((p) => S.avail.has(`${d.id}-${p.i}`));
  for (const d of S.meta.days) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'chip' + (dayAll(d) ? ' on' : dayAny(d) ? ' partial' : '');
    b.textContent = pick(d);
    b.onclick = () => {
      const on = dayAll(d);
      for (const p of S.meta.periods) {
        if (on) S.avail.delete(`${d.id}-${p.i}`); else S.avail.add(`${d.id}-${p.i}`);
      }
      drawSchedule();
    };
    dayBox.appendChild(b);
  }
  for (const band of S.meta.bands) {
    const ps = periodsInBand(band.id);
    const all = S.meta.days.every((d) => ps.every((i) => S.avail.has(`${d.id}-${i}`)));
    const any = S.meta.days.some((d) => ps.some((i) => S.avail.has(`${d.id}-${i}`)));
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'chip' + (all ? ' on' : any ? ' partial' : '');
    b.textContent = `${pick(band)} · ${ps[0]}–${ps[ps.length - 1]}`;
    b.onclick = () => {
      const on = all;
      for (const d of S.meta.days) for (const i of ps) {
        if (on) S.avail.delete(`${d.id}-${i}`); else S.avail.add(`${d.id}-${i}`);
      }
      drawSchedule();
    };
    bandBox.appendChild(b);
  }
  if (!skipGrid) renderTimetable($('#timetable'), S.avail, true, () => drawSchedule(true));
  const n = S.avail.size;
  const hours = (n * 0.75).toFixed(1).replace(/\.0$/, '');
  $('#availHint').textContent = n ? t('availCount')(n, hours) : t('availTimetableHint');
}

/* ------------------------------------------------ 保存（按模块） */

async function patch(body, msg) {
  try {
    const r = await api('/api/profile', { method: 'PATCH', body });
    S.me = r.user; S.quests = r.quests;
    return r;
  } catch (e) { toast(errText(e.code)); return null; }
}

export async function saveBasic() {
  const r = await patch({ bio: $('#bioInput').value });
  if (r) { renderMe(); toast(t('saved')); }
}

export async function saveTeach() {
  const list = $('#teachEditor')._read ? $('#teachEditor')._read() : [];
  const clean = list.filter((x) => x.skillId).map((x) => ({
    skillId: x.skillId, cat: x.cat, name: x.name, level: x.level, desc: x.desc, proof: x.proof, images: x.images || [], cashTopUp: x.cashTopUp || 0,
  }));
  const r = await patch({ teach: clean });
  if (r) { renderMe(); toast(t('saved')); }
}

export async function saveLearn() {
  const list = $('#learnEditor')._read ? $('#learnEditor')._read() : [];
  const clean = list.filter((x) => x.skillId).map((x) => ({ skillId: x.skillId, cat: x.cat, name: x.name }));
  const r = await patch({ learn: clean });
  if (r) { renderMe(); toast(t('saved')); }
}

export async function saveSchedule() {
  const r = await patch({ avail: Array.from(S.avail) });
  if (r) { renderMe(); toast(t('saved')); }
}

export function revertSchedule() {
  S.avail = new Set(S.me.avail || []);
  renderSchedule();
  toast(t('restored'));
}

export function addLearnItem() {
  const list = $('#learnEditor')._read ? $('#learnEditor')._read() : [];
  list.push({ skillId: '', cat: '', name: '' });
  S.me.learn = list;
  renderLearn();
  openSkillPicker((sk) => {
    const cur = $('#learnEditor')._read ? $('#learnEditor')._read() : [];
    const idx = cur.findIndex((x) => !x.skillId);
    const target = idx >= 0 ? idx : cur.length - 1;
    cur[target] = { skillId: sk.id, cat: sk.cat, name: skillName(sk) };
    S.me.learn = cur;
    renderLearn();
  });
}


export function renderAccount() {
  const cur = $('#accHandle');
  if (cur && S.me) cur.textContent = S.me.name || '\u2014';
  const msg = $('#newHandleMsg');
  if (msg) { msg.textContent = ''; msg.className = 'tiny'; }
  const err = $('#handleErr');
  if (err) err.textContent = '';
}


export async function changeHandle() {
  const input = $('#newHandle');
  const msg = $('#newHandleMsg');
  const err = $('#handleErr');
  if (err) err.textContent = '';
  const h = (input.value || '').trim();
  if (!/^[A-Za-z][A-Za-z0-9_-]{2,19}$/.test(h)) {
    if (err) err.textContent = t('badHandle');
    return;
  }
  if (S.me && h.toLowerCase() === String(S.me.name || '').toLowerCase()) {
    toast(t('handleSame'));
    return;
  }
  try {
    const chk = await api('/api/handle/check?h=' + encodeURIComponent(h));
    if (!chk.available) {
      if (msg) { msg.textContent = t('handleTaken'); msg.className = 'tiny err'; }
      return;
    }
  } catch (_) {}
  askHandleConfirm(h, async () => {
    try {
      await api('/api/handle', { method: 'POST', body: { handle: h } });
      const me = await api('/api/me');
      S.me = me.user;
      renderMe();
      renderAccount();
      if (input) input.value = '';
      toast(t('handleChanged'));
    } catch (e) {
      const code = e.code || '';
      const text = code === 'handle_locked' ? t('handleLocked') : code === 'handle_taken' ? t('handleTaken') : code === 'bad_handle' ? t('badHandle') : errText(code);
      if (err) err.textContent = text;
    }
  });
}

export function changeAvatar() {
  pickImage(360, async (url) => {
    const r = await patch({ avatar: url });
    if (r) { renderMe(); toast(t('saved')); }
  }, { crop: true, size: 360 });
}

/* ------------------------------------------------ 添加教学技能的引导 */

const TW = { step: 0, skill: null, level: 2, desc: '', proof: '', images: [], cat: '' };

const twSteps = () => ['skill', 'level', 'desc', 'proof'];

export function openTeachWizard() {
  TW.step = 0; TW.skill = null; TW.level = 2; TW.desc = ''; TW.proof = ''; TW.images = []; TW.cat = '';
  $('#tw').hidden = false;
  document.body.style.overflow = 'hidden';
  twRender();
}

function twClose() {
  $('#tw').hidden = true;
  document.body.style.overflow = '';
}

function twRender() {
  const steps = twSteps();
  const i = TW.step;
  const cur = steps[i];
  $('#twProgress').style.width = `${Math.round(((i + 1) / steps.length) * 100)}%`;
  $('#twCount').textContent = `${i + 1}/${steps.length}`;
  $('#twBack').textContent = i === 0 ? '✕' : '←';
  const skip = $('#twSkip');
  skip.hidden = cur !== 'proof';
  skip.textContent = t('twSkipStep');
  const next = $('#twNext');
  next.textContent = cur === 'proof' ? t('twFinish') : t('twNext');
  next.disabled = (cur === 'skill' && !TW.skill) || (cur === 'desc' && TW.desc.trim().length < 6);

  const body = $('#twBody');
  body.innerHTML = '';
  body.scrollTop = 0;
  if (cur === 'skill') twSkill(body);
  else if (cur === 'level') twLevel(body);
  else if (cur === 'desc') twDesc(body);
  else twProof(body);
}

function twSkill(body) {
  body.insertAdjacentHTML('beforeend', `
    <h2>${esc(t('twStepSkill'))}</h2>
    <p class="ob-sub">${esc(t('twStepSkillSub'))}</p>
    <div class="ob-cats" id="twCats"></div>
    <input id="twSearch" class="pk-input" type="search" autocomplete="off" placeholder="${esc(t('obSearchPh'))}" />
    <div class="ob-suggest"><div class="pk-list" id="twList"></div></div>`);
  const cats = $('#twCats');
  for (const c of S.meta.categories) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'ob-cat' + (TW.cat === c.id ? ' on' : '');
    b.dataset.cat = c.id;
    b.textContent = `${c.emoji} ${pick(c)}`;
    b.onclick = () => {
      TW.cat = TW.cat === c.id ? '' : c.id;
      $$('.ob-cat', cats).forEach((x) => x.classList.toggle('on', x.dataset.cat === TW.cat));
      paint();
    };
    cats.appendChild(b);
  }
  const paint = () => {
    const found = searchSkills($('#twSearch').value, TW.cat).slice(0, 8);
    const box = $('#twList');
    box.innerHTML = '';
    if (!found.length) { box.innerHTML = `<div class="pk-empty">${esc(t('pkNone'))}</div>`; return; }
    for (const sk of found) {
      const c = catOf(sk.cat);
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'pk-item' + (TW.skill && TW.skill.id === sk.id ? ' on' : '');
      b.innerHTML = `<span class="ic">${esc(c ? c.emoji : '•')}</span>
        <span class="tx"><b>${esc(skillName(sk))}</b><small>${esc(c ? pick(c) : '')}</small></span>`;
      b.onclick = () => { TW.skill = sk; $('#twNext').disabled = false; paint(); };
      box.appendChild(b);
    }
  };
  $('#twSearch').oninput = paint;
  $('#twSearch').onkeydown = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      const first = searchSkills($('#twSearch').value, TW.cat)[0];
      if (first) { TW.skill = first; $('#twNext').disabled = false; paint(); }
    }
  };
  paint();
}

function twLevel(body) {
  body.insertAdjacentHTML('beforeend', `
    <h2>${esc(t('twStepLevel'))}</h2>
    <p class="ob-sub">${esc(t('twStepLevelSub'))}</p>
    <div class="ob-options" id="twLevels"></div>`);
  const box = $('#twLevels');
  for (const l of S.meta.levels) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'ob-opt tw-lv' + (TW.level === l.level ? ' on' : '');
    b.innerHTML = `<span class="ob-emoji">${'●'.repeat(l.level)}${'○'.repeat(5 - l.level)}</span>
      <span><b>Lv${l.level} · ${esc(pick(l))}</b><small>${esc(levelHint(l.level, TW.cat))}</small></span>`;
    b.onclick = () => { TW.level = l.level; $$('.tw-lv', box).forEach((x) => x.classList.toggle('on', x === b)); };
    box.appendChild(b);
  }
}

function twDesc(body) {
  body.insertAdjacentHTML('beforeend', `
    <h2>${esc(t('twStepDesc'))}</h2>
    <p class="ob-sub">${esc(t('twStepDescSub'))}</p>
    <textarea id="twDescInput" class="pk-input" style="min-height:140px;resize:vertical" maxlength="300" placeholder="${esc(t('twDescPh'))}">${esc(TW.desc)}</textarea>`);
  const inp = $('#twDescInput');
  inp.oninput = () => {
    TW.desc = inp.value;
    $('#twNext').disabled = TW.desc.trim().length < 6;
  };
}

function twProof(body) {
  const sk = TW.skill;
  const cat = sk ? catOf(sk.cat) : null;
  body.insertAdjacentHTML('beforeend', `
    <h2>${esc(t('twStepProof'))}</h2>
    <p class="ob-sub">${esc(t('twStepProofSub'))}</p>
    <div class="field">
      <label>${esc(t('proofRow'))}</label>
      <input id="twProofInput" maxlength="200" value="${esc(TW.proof)}" placeholder="${esc(t('twProofPh'))}" />
    </div>
    <div class="img-strip" id="twImgs"></div>
    <button class="btn sec mini" id="twAddImg" type="button">${esc(t('uploadImage'))}</button>
    <span class="tiny" style="margin-left:6px">${esc(t('imagesHint'))}</span>
    <div class="section-title">${esc(t('twPreview'))}</div>
    <div class="teach-item">
      <div class="hd"><b>${esc(sk ? skillName(sk) : '')}</b><span class="tag lv">Lv${TW.level}</span></div>
      ${cat ? `<div class="tiny">${esc(cat.emoji + ' ' + pick(cat))}</div>` : ''}
      <div class="desc">${esc(TW.desc)}</div>
      ${TW.proof ? `<div class="proof">${esc(TW.proof)}</div>` : ''}
      <div class="img-strip" id="twPreviewImgs"></div>
    </div>`);
  $('#twProofInput').oninput = (e) => { TW.proof = e.target.value; };
  const paintImgs = () => {
    const strip = $('#twImgs');
    strip.innerHTML = '';
    TW.images.forEach((url, i) => {
      const d = document.createElement('div');
      d.className = 'img-thumb';
      d.style.backgroundImage = `url('${url}')`;
      const x = document.createElement('button');
      x.type = 'button'; x.textContent = '✕';
      x.onclick = () => { TW.images.splice(i, 1); paintImgs(); };
      d.appendChild(x);
      strip.appendChild(d);
    });
    const pv = $('#twPreviewImgs');
    pv.innerHTML = '';
    TW.images.forEach((url) => {
      const d = document.createElement('div');
      d.className = 'img-thumb';
      d.style.backgroundImage = `url('${url}')`;
      pv.appendChild(d);
    });
  };
  $('#twAddImg').onclick = () => {
    if (TW.images.length >= 3) return toast(t('imagesHint'));
    pickImage(1000, (url) => { TW.images.push(url); paintImgs(); });
  };
  paintImgs();
}

async function twFinish() {
  if (!TW.skill) return;
  const list = (S.me.teach || []).slice();
  if (list.some((x) => x.skillId === TW.skill.id)) {
    toast(t('twDuplicate'));
    return;
  }
  list.push({
    skillId: TW.skill.id, cat: TW.skill.cat, name: skillName(TW.skill),
    level: TW.level, desc: TW.desc, proof: TW.proof, images: TW.images,
  });
  const r = await patch({ teach: list.map((x) => ({
    skillId: x.skillId, cat: x.cat, name: x.name, level: x.level, desc: x.desc, proof: x.proof, images: x.images || [], cashTopUp: x.cashTopUp || 0,
  })) });
  if (r) {
    twClose();
    renderMe();
    toast(t('twAdded'));
  }
}

async function twNext() {
  const cur = twSteps()[TW.step];
  if (cur === 'skill' && !TW.skill) return toast(t('twPickFirst'));
  if (cur === 'desc' && TW.desc.trim().length < 6) return toast(t('twDescFirst'));
  if (cur === 'proof') { await twFinish(); return; }
  TW.step += 1;
  twRender();
}

function twBack() {
  if (TW.step === 0) { twClose(); return; }
  TW.step -= 1;
  twRender();
}

export function wireTeachWizard() {
  $('#twNext').onclick = twNext;
  $('#twBack').onclick = twBack;
  $('#twSkip').onclick = async () => {
    if (twSteps()[TW.step] === 'proof') { await twFinish(); }
  };
}


/* skill mode: teach / learn */
export function setSkillMode(mode) {
  S.skillMode = mode;
  const teach = $('#cardTeach');
  const learn = $('#cardLearn');
  if (teach) teach.hidden = mode !== 'teach';
  if (learn) learn.hidden = mode !== 'learn';
  $$('#skillMode button').forEach((b) => b.classList.toggle('on', b.dataset.skillmode === mode));
  try { localStorage.setItem('wex_skill_mode', mode); } catch (_) {}
}
