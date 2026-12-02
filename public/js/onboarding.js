'use strict';
/* onboarding：新手引导（社交 ID → 身份 → 技能 → 时间表 → 完成） */

import { S, LANG, t, errText, esc, pick, toast, api, hooks, $, $$ } from './core.js';
import { catOf, skillById, skillName, searchSkills, renderTimetable, periodsInBand, openLevelPicker, levelButtonHtml } from './components.js';

const OB = {
  step: 0, role: '', timeDone: false, learn: [], teach: [], avail: new Set(),
  cat: '', handle: '', handleState: 'idle', rulesAgreed: false, handleConfirm: false, mode: 'signup',
};

export const obSteps = () => ['intro', 'rules', ...(OB.mode === 'signup' ? ['handle'] : []), 'pick', OB.role === 'teach' ? 'teach' : 'learn', ...(OB.timeDone ? [] : ['time']), 'tour'];

export function openWizard(opts) {
  OB.mode = (opts && opts.mode) || ((S.me && S.me.onboarded) ? 'replay' : 'signup');
  OB.step = 0;
  OB.cat = '';
  OB.role = (S.me && S.me.role) || '';
  OB.timeDone = ((S.me && S.me.avail) || []).length > 0;
  OB.handle = (S.me && S.me.handle) || '';
  OB.handleState = OB.handle ? 'ok' : 'idle';
  OB.rulesAgreed = false;
  OB.handleConfirm = !!OB.handle;
  OB.learn = (S.me && S.me.learn ? S.me.learn : []).map((x) => ({ skillId: x.skillId || '', cat: x.cat, name: x.name }));
  OB.teach = (S.me && S.me.teach ? S.me.teach : []).map((x) => ({ skillId: x.skillId || '', cat: x.cat, name: x.name, level: x.level || 2 }));
  OB.avail = new Set((S.me && S.me.avail) || []);
  $('#ob').hidden = false;
  document.body.style.overflow = 'hidden';
  obRender();
}

const WORDS_A = ['swift', 'quiet', 'brave', 'sunny', 'clever', 'lucky', 'cosmic', 'gentle', 'rapid', 'silent', 'vivid', 'amber', 'fresh', 'noble', 'merry'];
const WORDS_B = ['leaf', 'stone', 'cloud', 'river', 'mint', 'cedar', 'peach', 'comet', 'moon', 'harbor', 'olive', 'ember', 'drift', 'pixel', 'north'];
export function suggestHandle() {
  const a = WORDS_A[Math.floor(Math.random() * WORDS_A.length)];
  const b = WORDS_B[Math.floor(Math.random() * WORDS_B.length)];
  return `${a}${b}${Math.floor(Math.random() * 90 + 10)}`;
}

async function ensureHandle() {
  if (S.me.handle) return true;
  for (let i = 0; i < 5; i++) {
    const h = suggestHandle();
    try {
      const r = await api('/api/handle', { method: 'POST', body: { handle: h } });
      S.me = r.user;
      return true;
    } catch (_) {}
  }
  return false;
}

export async function closeWizard(enter) {
  if (!S.me.handle) await ensureHandle();
  $('#ob').hidden = true;
  document.body.style.overflow = '';
  try {
    const r = await api('/api/onboard', { method: 'POST', body: { role: OB.role || '' } });
    S.me = r.user; S.quests = r.quests;
  } catch (_) {}
  if (enter) { toast(t('obSavedToast')); hooks.setTab('discover'); }
  else { toast(t('obLaterToast')); hooks.rerender(); }
}

export function obRender() {
  const steps = obSteps();
  const i = OB.step;
  const cur = steps[i];
  $('#obProgress').style.width = `${Math.round(((i + 1) / steps.length) * 100)}%`;
  $('#obCount').textContent = `${i + 1}/${steps.length}`;
  $('#obBack').textContent = i === 0 ? '✕' : '←';
  $('#obLang').textContent = LANG === 'zh' ? 'EN' : '中文';
  const skip = $('#obSkip');
  skip.hidden = !(cur === 'learn' || cur === 'teach' || cur === 'time' || cur === 'tour');
  skip.textContent = cur === 'tour' ? t('obTourSkip') : t('obSkipStep');
  const next = $('#obNext');
  next.textContent = cur === 'tour' ? t('obTourStart') : cur === 'done' ? t('obEnter') : t('obNext');
  next.disabled = (cur === 'pick' && !OB.role) || (cur === 'handle' && OB.handleState !== 'ok') || (cur === 'rules' && !OB.rulesAgreed);

  const body = $('#obBody');
  body.innerHTML = '';
  body.scrollTop = 0;
  if (cur === 'intro') obIntro(body);
  else if (cur === 'rules') obRules(body);
  else if (cur === 'handle') obHandle(body);
  else if (cur === 'tour') obTour(body);
  else if (cur === 'pick') obPick(body);
  else if (cur === 'learn' || cur === 'teach') obSkills(body, cur);
  else if (cur === 'time') obTime(body);
  else obDone(body);
}

/* ---------------- intro ---------------- */

function obIntro(body) {
  body.insertAdjacentHTML('beforeend', `
    <div class="ob-intro-page">
    <div class="ob-hero">
      <img class="ob-logo" src="/logo.svg" alt="WeExchange" />
      <div class="ob-hero-tx"><b>WeExchange</b><span>${esc(t('meSub'))}</span></div>
    </div>
    <h2>${esc(t('obIntroTitle'))}</h2>
    <div class="ob-intro">
      <div class="ob-intro-card">
        <img src="/img/intro-skills.svg" alt="" />
        <div class="ob-intro-tx"><b>${esc(t('obIntroT1'))}</b><p>${esc(t('obIntro1'))}</p></div>
      </div>
      <div class="ob-intro-card">
        <img src="/img/intro-levels.svg" alt="" />
        <div class="ob-intro-tx"><b>${esc(t('obIntroT2'))}</b><p>${esc(t('obIntro2'))}</p></div>
      </div>
      <div class="ob-intro-card">
        <img src="/img/intro-trust.svg" alt="" />
        <div class="ob-intro-tx"><b>${esc(t('obIntroT3'))}</b><p>${esc(t('obIntro3'))}</p></div>
      </div>
    </div>
    <div class="ob-note">${esc(t('obIntroNote'))}</div>
    <div class="ob-chips">${esc(t('obIntroChips'))}</div>
    </div>`);
}

/* ---------------- rules (cannot skip) ---------------- */

function obRules(body) {
  body.insertAdjacentHTML('beforeend', `
    <div class="ob-rules-page">
    <h2>${esc(t('obRulesTitle'))}</h2>
    <p class="ob-sub">${esc(t('obRulesSub'))}</p>
    <div class="ob-rules" id="obRulesList"></div>
    <label class="hstack" style="gap:8px;margin-top:12px;font-size:13.5px">
      <input type="checkbox" id="obRulesAgree" ${OB.rulesAgreed ? 'checked' : ''} />
      <span>${esc(t('obRulesAgree'))}</span>
    </label>
    </div>`);
  const list = $('#obRulesList');
  const rules = [['r1t', 'r1b'], ['r2t', 'r2b'], ['r3t', 'r3b'], ['r4t', 'r4b'], ['r5t', 'r5b'], ['r6t', 'r6b']];
  rules.forEach(([kt, kb], idx) => {
    const row = document.createElement('div');
    row.className = 'ob-rule-card';
    row.innerHTML = `<span class="ob-rule-num">${idx + 1}</span><div class="ob-rule-tx"><b>${esc(t(kt))}</b><p>${esc(t(kb))}</p></div>`;
    list.appendChild(row);
  });
  $('#obRulesAgree').onchange = (e) => {
    OB.rulesAgreed = e.target.checked;
    $('#obNext').disabled = !OB.rulesAgreed;
  };
}

/* ---------------- 社交 ID ---------------- */

function obHandle(body) {
  body.insertAdjacentHTML('beforeend', `
    <h2>${esc(t('obHandleTitle'))}</h2>
    <p class="ob-sub">${esc(t('obHandleSub'))}</p>
    <div class="field" style="margin-bottom:8px">
      <input id="obHandleInput" class="pk-input" maxlength="20" autocomplete="off" placeholder="${esc(t('obHandlePh'))}" value="${esc(OB.handle)}" />
      <div class="tiny" id="obHandleMsg" style="margin-top:8px"></div>
    </div>
    <button class="btn sec mini" id="obHandleSugg" type="button">${esc(t('obHandleSuggest'))}</button>
`);

  const input = $('#obHandleInput');
  const msg = $('#obHandleMsg');
  let timer;
  const check = async () => {
    const h = input.value.trim();
    OB.handle = h;
    if (!h) { OB.handleState = 'idle'; msg.textContent = ''; $('#obNext').disabled = true; return; }
    try {
      const r = await api('/api/handle/check?h=' + encodeURIComponent(h));
      if (!r.valid) { OB.handleState = 'bad'; msg.textContent = t('obHandleInvalid'); msg.style.color = 'var(--accent-ink)'; }
      else if (!r.available) { OB.handleState = 'taken'; msg.textContent = t('obHandleTaken'); msg.style.color = 'var(--accent-ink)'; }
      else { OB.handleState = 'ok'; msg.textContent = t('obHandleAvailable'); msg.style.color = 'var(--ok)'; }
    } catch (_) { OB.handleState = 'idle'; }
    $('#obNext').disabled = OB.handleState !== 'ok';
  };
  input.oninput = () => { clearTimeout(timer); timer = setTimeout(check, 260); };
  input.onkeydown = (e) => { if (e.key === 'Enter') { clearTimeout(timer); check(); } };
  $('#obHandleSugg').onclick = () => { input.value = suggestHandle(); OB.handleConfirm = false; check(); };
  input.addEventListener('input', () => { OB.handleConfirm = false; });
  setTimeout(() => input.focus(), 80);
  if (OB.handle) check();
}

/* ---------------- tour teaser ---------------- */

function obTour(body) {
  body.insertAdjacentHTML('beforeend', `
    <h2>${esc(t('obTourTitle'))}</h2>
    <p class="ob-sub">${esc(t('obTourDoneB'))}</p>
    <div class="ob-intro">
      <div class="ob-intro-card"><span>\ud83e\udd1d</span><p>${esc(t('obTour2'))}</p></div>
      <div class="ob-intro-card"><span>\ud83d\udcda</span><p>${esc(t('obTour3'))}</p></div>
      <div class="ob-intro-card"><span>\u2b50</span><p>${esc(t('obTour5'))}</p></div>
    </div>`);
}

/* ---------------- 身份 ---------------- */

function obPick(body) {
  body.insertAdjacentHTML('beforeend', `
    <h2>${esc(t('obPickTitle'))}</h2>
    <p class="ob-sub">${esc(t('obPickSub'))}</p>
    <div class="ob-options">
      <button class="ob-opt ${OB.role === 'learn' ? 'on' : ''}" data-role="learn" type="button">
        <span class="ob-emoji">🎓</span>
        <span><b>${esc(t('obLearner'))}</b><small>${esc(t('obLearnerSub'))}</small></span>
      </button>
      <button class="ob-opt ${OB.role === 'teach' ? 'on' : ''}" data-role="teach" type="button">
        <span class="ob-emoji">🧑‍🏫</span>
        <span><b>${esc(t('obTeacher'))}</b><small>${esc(t('obTeacherSub'))}</small></span>
      </button>
    </div>`);
  $$('.ob-opt', body).forEach((b) => {
    b.onclick = () => {
      OB.role = b.dataset.role;
      $$('.ob-opt', body).forEach((x) => x.classList.toggle('on', x === b));
      $('#obNext').disabled = false;
    };
  });
}

/* ---------------- 技能 ---------------- */

function obSkills(body, role) {
  const teach = role === 'teach';
  body.insertAdjacentHTML('beforeend', `
    <h2>${esc(t(teach ? 'obTeachTitle' : 'obLearnTitle'))}</h2>
    <p class="ob-sub">${esc(t(teach ? 'obTeachSub' : 'obLearnSub'))}</p>
    <div class="ob-cats" id="obCats"></div>
    <div class="ob-items" id="obItems"></div>
    <input id="obSearch" class="pk-input" type="search" autocomplete="off" placeholder="${esc(t('obSearchPh'))}" style="margin-top:12px" />
    <div class="ob-suggest"><div class="pk-list" id="obList"></div></div>
    <div class="ob-hint">${esc(t('obHintSkip'))}</div>`);

  const cats = $('#obCats');
  for (const c of S.meta.categories) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'ob-cat' + (OB.cat === c.id ? ' on' : '');
    b.dataset.cat = c.id;
    b.textContent = `${c.emoji} ${pick(c)}`;
    b.onclick = () => {
      OB.cat = OB.cat === c.id ? '' : c.id;
      $$('.ob-cat', cats).forEach((x) => x.classList.toggle('on', x.dataset.cat === OB.cat));
      renderList();
    };
    cats.appendChild(b);
  }

  const list = teach ? OB.teach : OB.learn;
  const add = (sk) => {
    if (list.some((x) => x.skillId === sk.id)) { toast(t('obAlreadyAdded')); return; }
    if (list.length >= 6) { toast(t('obMaxSkills')); return; }
    list.push(teach
      ? { skillId: sk.id, cat: sk.cat, name: skillName(sk), level: 2 }
      : { skillId: sk.id, cat: sk.cat, name: skillName(sk) });
    $('#obSearch').value = '';
    renderList();
    obItems(role);
  };
  const renderList = () => {
    const found = searchSkills($('#obSearch').value, OB.cat).slice(0, 8);
    const box = $('#obList');
    box.innerHTML = '';
    if (!found.length) { box.innerHTML = `<div class="pk-empty">${esc(t('pkNone'))}</div>`; return; }
    for (const sk of found) {
      const c = catOf(sk.cat);
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'pk-item';
      const added = list.some((x) => x.skillId === sk.id);
      b.innerHTML = `<span class="ic">${esc(c ? c.emoji : '•')}</span>
        <span class="tx"><b>${esc(skillName(sk))}</b><small>${esc(c ? pick(c) : '')}</small></span>
        ${added ? '<span class="tag">✓</span>' : ''}`;
      b.onclick = () => add(sk);
      box.appendChild(b);
    }
  };
  $('#obSearch').oninput = renderList;
  $('#obSearch').onkeydown = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      const first = searchSkills($('#obSearch').value, OB.cat)[0];
      if (first) add(first);
    }
  };
  renderList();
  obItems(role);
  setTimeout(() => { const el = $('#obSearch'); if (el) el.focus(); }, 60);
}

function obItems(role) {
  const box = $('#obItems');
  const list = role === 'teach' ? OB.teach : OB.learn;
  box.innerHTML = '';
  if (!list.length) { box.innerHTML = `<div class="tiny">${esc(t('obEmpty'))}</div>`; return; }
  list.forEach((item, i) => {
    const sk = skillById(item.skillId);
    const c = catOf(item.cat);
    const el = document.createElement('div');
    el.className = 'ob-item' + (role === 'teach' ? ' ob-item-stack' : '');
    el.innerHTML = `
      <div class="ob-item-main">
        <span class="ic">${esc(c ? c.emoji : '•')}</span>
        <div class="tx"><b>${esc(sk ? skillName(sk) : item.name)}</b><small>${esc(c ? pick(c) : '')}</small></div>
        <button class="rm" type="button">✕</button>
      </div>
      ${role === 'teach' ? levelButtonHtml(item.level, item.cat) : ''}`;
    if (role === 'teach') {
      el.querySelector('.lv-btn').onclick = () => {
        openLevelPicker(item.level, item.cat, (lv) => { item.level = lv; obItems(role); });
      };
    }
    el.querySelector('.rm').onclick = () => { list.splice(i, 1); obItems(role); };
    box.appendChild(el);
  });
}

/* ---------------- 时间表 ---------------- */

function obTime(body) {
  body.insertAdjacentHTML('beforeend', `
    <h2>${esc(t('obTimeTitle'))}</h2>
    <p class="ob-sub">${esc(t('obTimeSub'))}</p>
    <div class="ob-presets" id="obPresets"></div>
    <div class="chips wrap" id="obDayChips"></div>
    <div class="chips wrap" id="obBandChips"></div>
    <div class="ob-hint" id="obTimeHint" style="margin:0 0 10px"></div>
    <div class="tt tt-compact" id="obTT"></div>`);

  const presets = [
    { key: 'obPresetEvenings', days: ['mon', 'tue', 'wed', 'thu', 'fri'], bands: ['ev'] },
    { key: 'obPresetWeekend', days: ['sat', 'sun'], bands: ['am', 'pm', 'ev'] },
    { key: 'obPresetAll', days: S.meta.days.map((d) => d.id), bands: ['am', 'pm', 'ev'] },
    { key: 'obPresetClear', days: [], bands: [] },
  ];
  const pbox = $('#obPresets');
  for (const p of presets) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = t(p.key);
    b.onclick = () => {
      if (p.key === 'obPresetClear') OB.avail = new Set();
      else for (const d of p.days) for (const band of p.bands) {
        for (const i of periodsInBand(band)) OB.avail.add(`${d}-${i}`);
      }
      refresh();
    };
    pbox.appendChild(b);
  }

  const refresh = (skipGrid) => {
    const dayBox = $('#obDayChips');
    dayBox.innerHTML = '';
    const dayAll = (d) => S.meta.periods.every((p) => OB.avail.has(`${d.id}-${p.i}`));
    const dayAny = (d) => S.meta.periods.some((p) => OB.avail.has(`${d.id}-${p.i}`));
    for (const d of S.meta.days) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'chip' + (dayAll(d) ? ' on' : dayAny(d) ? ' partial' : '');
      b.textContent = pick(d);
      b.onclick = () => {
        const on = dayAll(d);
        for (const p of S.meta.periods) {
          if (on) OB.avail.delete(`${d.id}-${p.i}`); else OB.avail.add(`${d.id}-${p.i}`);
        }
        refresh();
      };
      dayBox.appendChild(b);
    }
    const bandBox = $('#obBandChips');
    bandBox.innerHTML = '';
    for (const band of S.meta.bands) {
      const ps = periodsInBand(band.id);
      const all = S.meta.days.every((d) => ps.every((i) => OB.avail.has(`${d.id}-${i}`)));
      const any = S.meta.days.some((d) => ps.some((i) => OB.avail.has(`${d.id}-${i}`)));
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'chip' + (all ? ' on' : any ? ' partial' : '');
      b.textContent = `${pick(band)} · ${ps[0]}–${ps[ps.length - 1]}`;
      b.onclick = () => {
        const on = all;
        for (const d of S.meta.days) for (const i of ps) {
          if (on) OB.avail.delete(`${d.id}-${i}`); else OB.avail.add(`${d.id}-${i}`);
        }
        refresh();
      };
      bandBox.appendChild(b);
    }
    if (!skipGrid) renderTimetable($('#obTT'), OB.avail, true, () => refresh(true));
    const n = OB.avail.size;
    const hours = (n * 0.75).toFixed(1).replace(/\.0$/, '');
    $('#obTimeHint').textContent = n ? t('availCount')(n, hours) : t('availTimetableHint');
  };
  refresh();
}

/* ---------------- 完成 ---------------- */

function obDone(body) {
  body.insertAdjacentHTML('beforeend', `
    <div class="ob-done">
      <div class="big">🎉</div>
      <h2>${esc(t('obDoneTitle'))}</h2>
      <p class="ob-sub">${esc(t('obDoneSub'))}</p>
      <div class="ob-summary">
        <div class="ob-sum"><b>${OB.learn.length}</b><span>${esc(t('obSumLearn'))}</span></div>
        <div class="ob-sum"><b>${OB.teach.length}</b><span>${esc(t('obSumTeach'))}</span></div>
        <div class="ob-sum"><b>${OB.avail.size}</b><span>${esc(t('obSumTime'))}</span></div>
      </div>
      <div class="ob-more">
        <button class="btn sec" id="obOther" type="button">${esc(t(OB.role === 'learn' ? 'obAddOtherTeach' : 'obAddOtherLearn'))}</button>
      </div>
    </div>`);
  $('#obOther').onclick = () => {
    OB.role = OB.role === 'learn' ? 'teach' : 'learn';
    OB.step = 1;
    obRender();
  };
}

/* ---------------- 保存 / 步进 ---------------- */

async function obSave() {
  if (!S.me) return;
  const teach = OB.role === 'teach' ? OB.teach : (S.me.teach || []);
  const learn = OB.role === 'learn' ? OB.learn : (S.me.learn || []);
  try {
    const r = await api('/api/profile', {
      method: 'PUT',
      body: {
        bio: S.me.bio || '',
        teach: teach.map((x) => ({ skillId: x.skillId, cat: x.cat, name: x.name, level: x.level || 2, desc: x.desc || '', proof: x.proof || '', images: x.images || [] })),
        learn: learn.map((x) => ({ skillId: x.skillId, cat: x.cat, name: x.name })),
        avail: Array.from(OB.avail),
      },
    });
    S.me = r.user;
    S.quests = r.quests;
  } catch (e) { toast(errText(e.code)); }
}

async function obSaveHandle() {
  if (!OB.handle) return true;
  try {
    const r = await api('/api/handle', { method: 'POST', body: { handle: OB.handle } });
    S.me = r.user;
    return true;
  } catch (e) {
    toast(errText(e.code));
    return false;
  }
}

export async function obNext() {
  const cur = obSteps()[OB.step];
  if (cur === 'handle') {
    if (OB.handleState !== 'ok') return;
    if (!OB.handleConfirm) {
      askHandleConfirm(OB.handle, async () => {
        OB.handleConfirm = true;
        if (await obSaveHandle()) { OB.step += 1; obRender(); }
      });
      return;
    }
    if (!(await obSaveHandle())) return;
    OB.step += 1; obRender(); return;
  }
  if (cur === 'intro' || cur === 'rules') { OB.step += 1; obRender(); return; }
  if (cur === 'pick') { if (!OB.role) return; OB.step += 1; obRender(); return; }
  if (cur === 'learn' || cur === 'teach') { await obSave(); OB.step += 1; obRender(); return; }
  if (cur === 'time') {
    await obSave();
    OB.timeDone = true;
    OB.step = obSteps().indexOf('tour');
    obRender();
    return;
  }
  if (cur === 'tour') {
    await closeWizard(true);
    await startTour();
    return;
  }
  await closeWizard(true);
}

export async function obSkip() {
  const cur = obSteps()[OB.step];
  if (cur === 'tour') { await closeWizard(true); return; }
  if (cur === 'learn' || cur === 'teach' || cur === 'time') { await obSave(); }
  if (cur === 'time') {
    OB.timeDone = true;
    OB.step = obSteps().indexOf('tour');
    obRender();
    return;
  }
  if (OB.step < obSteps().length - 1) { OB.step += 1; obRender(); }
}

/* ---------------- guided tour with demo buddy ---------------- */

const TOUR = { on: false, step: 0, bot: null, dealId: '' };

const TOUR_STEPS = [
  { view: 'discover', title: 'obTour1', body: 'obTour1b' },
  { view: 'thread', title: 'obTourChat', body: 'obTourChatB', action: 'obTourChatA' },
  { view: 'thread', title: 'obTourPropose', body: 'obTourProposeB', action: 'obTourProposeA' },
  { view: 'thread', title: 'obTourBook', body: 'obTourBookB', action: 'obTourBookA' },
  { view: 'deal', title: 'obTourLesson', body: 'obTourLessonB', action: 'obTourLessonA' },
  { view: 'deal', title: 'obTour5', body: 'obTour5b', action: 'obTour5c' },
  { view: 'square', title: 'obTour6', body: 'obTour6b' },
  { view: 'me', title: 'obTourDone', body: 'obTourDoneB' },
];

export async function startTour() {
  try {
    const r = await api('/api/onboard/demo', { method: 'POST' });
    TOUR.bot = r.bot;
  } catch (_) { return; }
  TOUR.on = true;
  TOUR.step = 0;
  TOUR.dealId = '';
  TOUR.apptId = '';
  $('#tour').hidden = false;
  tourRender();
}

async function tourOpenThread() {
  if (!TOUR.bot) return null;
  const r = await hooks.openThread(TOUR.bot.id);
  return r;
}

async function tourAction(kind) {
  if (!TOUR.bot) return;
  try {
    if (kind === 'obTourChatA') {
      await tourOpenThread();
      const input = document.getElementById('msgInput');
      if (input) { input.focus(); input.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
      toast(t('obTourChatTip'));
      return;
    }
    if (kind === 'obTourProposeA') {
      await tourOpenThread();
      if (hooks.openPropForm) hooks.openPropForm();
      toast(t('obTourProposeTip'));
      return;
    }
    if (kind === 'obTourBookA') {
      await tourOpenThread();
      if (hooks.openAppt) hooks.openAppt(TOUR.bot.id, { past: true });
      toast(t('obTourBookTip'));
      return;
    }
    if (kind === 'obTourLessonA') {
      const r = await api('/api/appointments');
      const list = (r.appointments || []).filter((a) => !TOUR.dealId || a.dealId === TOUR.dealId);
      const done = list.filter((a) => a.status === 'done').sort((a, b) => b.startAt - a.startAt)[0];
      if (done) {
        TOUR.apptId = done.id;
        toast(t('obTourLessonTip'));
        if (hooks.openDeal && TOUR.dealId) hooks.openDeal(TOUR.dealId);
      } else {
        toast(t('obTourLessonWait'));
      }
      return;
    }
    if (kind === 'obTour5c') {
      if (!TOUR.dealId) {
        const deals = await api('/api/deals');
        const d = (deals.deals || [])[0];
        if (!d) return toast(t('noLessons'));
        TOUR.dealId = d.id;
      }
      const startAt = Date.now() - 2 * 3600000;
      const r = await api('/api/appointments', {
        method: 'POST',
        body: { peerId: TOUR.bot.id, dealId: TOUR.dealId, startAt, minutes: 60, place: 'Music room' },
      });
      TOUR.apptId = r.appointment && r.appointment.id ? r.appointment.id : '';
      await api('/api/appointments');
      hooks.openRate(TOUR.dealId, TOUR.bot.name, TOUR.apptId);
      return;
    }
    const act = $('#tourAct');
    if (act) act.hidden = true;
  } catch (e) { toast(errText(e.code)); }
}

function tourRender() {
  const step = TOUR_STEPS[TOUR.step];
  $('#tourStep').textContent = `${TOUR.step + 1}/${TOUR_STEPS.length}`;
  $('#tourTitle').textContent = t(step.title);
  $('#tourBody').textContent = t(step.body);
  const act = $('#tourAct');
  if (step.action) {
    act.hidden = false;
    act.textContent = t(step.action);
    act.onclick = () => tourAction(step.action);
  } else act.hidden = true;
  $('#tourNext').textContent = TOUR.step === TOUR_STEPS.length - 1 ? t('obTourFinish') : t('obTourNext');
  if ((step.view === 'deal') && TOUR.bot && !TOUR.dealId) {
    api('/api/deals').then((r) => {
      const d = (r.deals || [])[0];
      if (d) { TOUR.dealId = d.id; tourRender(); }
    }).catch(() => {});
  }
  if (step.view === 'thread' && TOUR.bot) {
    hooks.openThread(TOUR.bot.id).then(() => {
      if (TOUR.dealId) return;
      api('/api/deals').then((r) => { const d = (r.deals || [])[0]; if (d) TOUR.dealId = d.id; }).catch(() => {});
    });
  } else if (step.view === 'deal' && TOUR.dealId) hooks.openDeal(TOUR.dealId);
  else if (hooks.setTab) hooks.setTab(step.view);
}


function tourNext() {
  if (TOUR.step >= TOUR_STEPS.length - 1) { endTour(); return; }
  TOUR.step += 1;
  tourRender();
}

async function endTour() {
  TOUR.on = false;
  $('#tour').hidden = true;
  if (hooks.reloadFriends) hooks.reloadFriends();
  toast(t('obTourFinish'));
}

let OB_CONFIRM_CB = null;

export function askHandleConfirm(handle, cb) {
  const box = $('#obconfirm');
  const body = $('#obconfirmBody');
  if (!box || !body) { if (window.confirm(t('obHandleLockNote'))) cb(); return; }
  OB_CONFIRM_CB = cb;
  body.style.whiteSpace = 'pre-line';
  body.textContent = `${handle}\n${t('obHandleLockNote')}`;
  box.hidden = false;
}

function closeObConfirm(ok) {
  const box = $('#obconfirm');
  if (box) box.hidden = true;
  const cb = OB_CONFIRM_CB;
  OB_CONFIRM_CB = null;
  if (ok && cb) cb();
}

export function wireObConfirm() {
  const ok = $('#obconfirmOk');
  const cancel = $('#obconfirmCancel');
  const close = $('#obconfirmClose');
  if (ok) ok.onclick = () => closeObConfirm(true);
  if (cancel) cancel.onclick = () => closeObConfirm(false);
  if (close) close.onclick = () => closeObConfirm(false);
  const box = $('#obconfirm');
  if (box) box.onclick = (e) => { if (e.target.id === 'obconfirm') closeObConfirm(false); };
}

export function wireTour() {
  window.addEventListener('wex:review', () => {
    if (!TOUR.on) return;
    const step = TOUR_STEPS[TOUR.step];
    if (!step || step.action !== 'obTour5c') return;
    toast(t('obTourReviewDone'));
    setTimeout(() => { if (TOUR.on) tourNext(); }, 700);
  });
  const next = $('#tourNext');
  if (next) next.onclick = tourNext;
  window.addEventListener('wex:proposal', (e) => {
    if (TOUR.on && e.detail && e.detail.id) TOUR.dealId = e.detail.id;
  });
  const close = $('#tourClose');
  if (close) close.onclick = endTour;
}

export async function obBack() {
  if (OB.step === 0) { await closeWizard(false); return; }
  OB.step -= 1;
  obRender();
}
