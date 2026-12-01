'use strict';
/* components：技能库选择器、课表、图片选择等可复用控件 */

import { S, LANG, t, esc, pick, toast, errText, $, $$, fileToImage, uploadImage } from './core.js';
import { LEVELS } from './levels.js';

export const catOf = (id) => S.meta.categories.find((c) => c.id === id) || null;
export const skillById = (id) => (S.meta.skills || []).find((s) => s.id === id) || null;
export const skillName = (sk) => (sk ? (LANG === 'zh' ? sk.zh : sk.en) : '');

export function searchSkills(q, cat) {
  const qq = String(q || '').trim().toLowerCase();
  let list = (S.meta.skills || []).filter((s) => !cat || s.cat === cat);
  if (qq) {
    list = list.filter((s) =>
      s.zh.includes(qq) || s.en.toLowerCase().includes(qq) ||
      (s.alias || '').toLowerCase().includes(qq) || s.id.includes(qq));
  }
  return list;
}

/* ---------------- 技能选择弹层 ---------------- */

export const PK = { cat: '', cb: null };

export function openSkillPicker(cb) {
  PK.cb = cb;
  PK.cat = '';
  $('#pk').hidden = false;
  document.body.style.overflow = 'hidden';
  $('#pkInput').value = '';
  const cats = $('#pkCats');
  cats.innerHTML = '';
  for (const c of S.meta.categories) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'chip' + (PK.cat === c.id ? ' on' : '');
    b.dataset.cat = c.id;
    b.textContent = `${c.emoji} ${pick(c)}`;
    b.onclick = () => {
      PK.cat = PK.cat === c.id ? '' : c.id;
      $$('#pkCats .chip').forEach((x) => x.classList.toggle('on', x.dataset.cat === PK.cat));
      renderPkList();
    };
    cats.appendChild(b);
  }
  renderPkList();
  setTimeout(() => $('#pkInput').focus(), 80);
}

export function renderPkList() {
  const found = searchSkills($('#pkInput').value, PK.cat).slice(0, 60);
  const box = $('#pkList');
  box.innerHTML = '';
  if (!found.length) { box.innerHTML = `<div class="pk-empty">${esc(t('pkNone'))}</div>`; return; }
  for (const sk of found) {
    const c = catOf(sk.cat);
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'pk-item';
    b.innerHTML = `<span class="ic">${esc(c ? c.emoji : '•')}</span>
      <span class="tx"><b>${esc(skillName(sk))}</b><small>${esc(c ? pick(c) : '')}</small></span>`;
    b.onclick = () => {
      const cb = PK.cb;
      closeSkillPicker();
      if (cb) cb(sk);
    };
    box.appendChild(b);
  }
}

export function closeSkillPicker() {
  $('#pk').hidden = true;
  document.body.style.overflow = '';
  PK.cb = null;
}

/* ---------------- 教学等级 ---------------- */

export const LV = { cb: null };

export function levelLabel(level) {
  const l = S.meta.levels.find((x) => x.level === level);
  return l ? `Lv${l.level} · ${pick(l)}` : `Lv${level}`;
}
export const levelHint = (level, cat) => {
  const entry = LEVELS[cat];
  const list = entry ? (LANG === 'zh' ? entry.zh : entry.en) : null;
  return (list && list[level - 1]) || t('lvHint' + level);
};

export function openLevelPicker(current, catOrCb, cb) {
  const cat = typeof catOrCb === 'function' ? '' : catOrCb;
  if (typeof catOrCb === 'function') cb = catOrCb;
  LV.cb = cb;
  LV.cat = cat;
  const box = $('#lvList');
  box.innerHTML = '';
  for (const l of S.meta.levels) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'lv-opt' + (l.level === current ? ' on' : '');
    b.innerHTML = `<span class="dots">${'●'.repeat(l.level)}${'○'.repeat(5 - l.level)}</span>
      <span><b>${esc(levelLabel(l.level))}</b><small>${esc(levelHint(l.level, cat))}</small></span>`;
    b.onclick = () => {
      const fn = LV.cb;
      closeLevelPicker();
      if (fn) fn(l.level);
    };
    box.appendChild(b);
  }
  $('#lv').hidden = false;
  document.body.style.overflow = 'hidden';
}

export function closeLevelPicker() {
  $('#lv').hidden = true;
  document.body.style.overflow = '';
  LV.cb = null;
}

export function levelButtonHtml(level, cat) {
  return `<button class="lv-btn" type="button"><span>${esc(levelLabel(level))}</span><small>${esc(t('changeSkill'))}</small></button>
    <div class="lv-desc">${esc(levelHint(level, cat))}</div>`;
}

/* ---------------- 课表 ---------------- */

export function compress(nums) {
  const out = [];
  let start = nums[0], prev = nums[0];
  for (let i = 1; i <= nums.length; i++) {
    const cur = nums[i];
    if (cur === prev + 1) { prev = cur; continue; }
    out.push(start === prev ? `${start}` : `${start}–${prev}`);
    start = cur; prev = cur;
  }
  return out.join(',');
}

export const dayOf = (slot) => String(slot).split('-')[0];
export const periodOf = (slot) => Number(String(slot).split('-')[1]) || 0;
export const periodsInBand = (band) => S.meta.periods.filter((p) => p.band === band).map((p) => p.i);
export const bandOfPeriod = (i) => { const p = S.meta.periods.find((x) => x.i === i); return p ? p.band : 'am'; };

export function availSummary(avail) {
  if (!avail || !avail.length) return '';
  const byDay = {};
  for (const s of avail) {
    const d = dayOf(s);
    (byDay[d] = byDay[d] || []).push(periodOf(s));
  }
  const parts = [];
  for (const d of S.meta.days) {
    const ps = (byDay[d.id] || []).sort((a, b) => a - b);
    if (!ps.length) continue;
    parts.push(`${pick(d)} ${compress(ps)}`);
  }
  const head = parts.slice(0, 2).join(' · ');
  return parts.length > 2 ? `${head} +${parts.length - 2}` : head;
}

export function renderTimetable(container, avail, interactive, onChange) {
  container.innerHTML = '';
  if (container._ttAbort) { container._ttAbort.abort(); container._ttAbort = null; }
  const head = document.createElement('div');
  head.className = 'tt-row tt-head';
  const dayShort = (d) => (LANG === 'zh' ? String(d.zh || '').replace(/^周/, '') : String(d.en || '').slice(0, 3));
  head.innerHTML = '<span class="tt-label"></span>' + S.meta.days.map((d) => `<span>${esc(dayShort(d))}</span>`).join('');
  container.appendChild(head);

  for (const p of S.meta.periods) {
    const row = document.createElement('div');
    row.className = 'tt-row' + (p.i === 1 || p.i === 6 || p.i === 11 ? ' tt-band-gap' : '');
    const label = document.createElement('span');
    label.className = 'tt-label';
    label.innerHTML = `<b>${p.i}</b><small>${p.start}</small>`;
    row.appendChild(label);
    for (const d of S.meta.days) {
      const slot = `${d.id}-${p.i}`;
      const cell = document.createElement(interactive ? 'button' : 'span');
      if (interactive) cell.type = 'button';
      cell.className = 'tt-cell' + (avail.has(slot) ? ' on' : '');
      cell.dataset.slot = slot;
      cell.title = `${pick(d)} · ${p.i}·${p.start}–${p.end}`;
      if (interactive) {
        cell.onclick = (e) => {
          if (e.detail !== 0) return; // keyboard only; pointer handled below
          if (avail.has(slot)) avail.delete(slot); else avail.add(slot);
          cell.classList.toggle('on', avail.has(slot));
          if (onChange) onChange();
        };
      }
      row.appendChild(cell);
    }
    container.appendChild(row);
  }

  if (!interactive) return;

  const ac = new AbortController();
  container._ttAbort = ac;
  const sig = { signal: ac.signal };
  let press = null;
  let drag = null;

  const setCell = (cell, on) => {
    if (!cell || !cell.dataset || !cell.dataset.slot) return;
    const slot = cell.dataset.slot;
    if (on) avail.add(slot); else avail.delete(slot);
    cell.classList.toggle('on', on);
    if (onChange) onChange();
  };
  const cellAt = (x, y) => {
    const el = document.elementFromPoint(x, y);
    return el && el.closest ? el.closest('.tt-cell') : null;
  };

  container.addEventListener('pointerdown', (e) => {
    const cell = e.target.closest && e.target.closest('.tt-cell');
    if (!cell || !container.contains(cell)) return;
    const wasOn = avail.has(cell.dataset.slot);
    const startDrag = () => {
      drag = { on: !wasOn, last: cell };
      container.classList.add('tt-dragging');
      setCell(cell, drag.on);
    };
    if (e.pointerType === 'mouse') { startDrag(); return; }
    if (press) return;
    press = {
      x: e.clientX, y: e.clientY, cell,
      timer: setTimeout(() => { press = null; startDrag(); }, 200),
    };
  }, sig);

  container.addEventListener('pointermove', (e) => {
    if (press && (Math.abs(e.clientX - press.x) > 10 || Math.abs(e.clientY - press.y) > 10)) {
      clearTimeout(press.timer);
      press = null;
    }
    if (!drag) return;
    const cell = cellAt(e.clientX, e.clientY);
    if (cell && cell !== drag.last && container.contains(cell)) {
      drag.last = cell;
      setCell(cell, drag.on);
    }
    if (e.cancelable && e.pointerType !== 'mouse') e.preventDefault();
  }, Object.assign({}, sig, { passive: false }));

  const finish = () => {
    if (press) {
      const p0 = press;
      if (p0.timer) clearTimeout(p0.timer);
      press = null;
      setCell(p0.cell, !avail.has(p0.cell.dataset.slot));
    }
    if (drag) { drag = null; container.classList.remove('tt-dragging'); }
  };
  window.addEventListener('pointerup', finish, sig);
  window.addEventListener('pointercancel', finish, sig);

  container.addEventListener('touchmove', (e) => {
    if (drag) e.preventDefault();
  }, Object.assign({}, sig, { passive: false }));
}

/* ---------------- 图片 ---------------- */

/* ---------------- 头像裁剪 ---------------- */

const CR = { img: null, url: '', vw: 0, vh: 0, base: 1, zoom: 1, ox: 0, oy: 0, cb: null, out: 360, drag: null };

function isDark() {
  return document.documentElement.dataset.theme === 'dark';
}

function crPreview() {
  const box = $('#cropPreview');
  const img = CR.img;
  if (!box || !img || !CR.vw) return;
  let canvas = box.querySelector('canvas');
  if (!canvas) {
    canvas = document.createElement('canvas');
    canvas.width = 112;
    canvas.height = 112;
    box.appendChild(canvas);
  }
  const scale = CR.base * CR.zoom;
  const sx = -CR.ox / scale;
  const sy = -CR.oy / scale;
  const sw = CR.vw / scale;
  const sh = CR.vh / scale;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, 112, 112);
  ctx.fillStyle = isDark() ? '#1e1b17' : '#ffffff';
  ctx.fillRect(0, 0, 112, 112);
  try { ctx.drawImage(img, sx, sy, sw, sh, 0, 0, 112, 112); } catch (_) {}
}

let CR_PREVIEW_QUEUED = false;
function crPreviewSoon() {
  if (CR_PREVIEW_QUEUED) return;
  CR_PREVIEW_QUEUED = true;
  requestAnimationFrame(() => { CR_PREVIEW_QUEUED = false; crPreview(); });
}

function crApply() {
  const img = CR.img;
  if (!img) return;
  const dw = img.naturalWidth * CR.base * CR.zoom;
  const dh = img.naturalHeight * CR.base * CR.zoom;
  CR.ox = Math.min(0, Math.max(CR.vw - dw, CR.ox));
  CR.oy = Math.min(0, Math.max(CR.vh - dh, CR.oy));
  img.style.width = dw + 'px';
  img.style.height = dh + 'px';
  img.style.transform = `translate(${CR.ox}px, ${CR.oy}px)`;
  crPreviewSoon();
}

function crCenter() {
  const img = CR.img;
  if (!img) return;
  const dw = img.naturalWidth * CR.base * CR.zoom;
  const dh = img.naturalHeight * CR.base * CR.zoom;
  CR.ox = (CR.vw - dw) / 2;
  CR.oy = (CR.vh - dh) / 2;
}

function crZoomTo(z) {
  z = Math.max(1, Math.min(3, z));
  if (!CR.img) { CR.zoom = z; return; }
  const ratio = z / CR.zoom;
  CR.ox = CR.vw / 2 - (CR.vw / 2 - CR.ox) * ratio;
  CR.oy = CR.vh / 2 - (CR.vh / 2 - CR.oy) * ratio;
  CR.zoom = z;
  const slider = $('#cropZoom');
  if (slider) slider.value = z;
  crApply();
}

export function openCropper(file, outSize, cb) {
  CR.cb = cb;
  CR.out = outSize || 360;
  CR.zoom = 1;
  if (CR.url) URL.revokeObjectURL(CR.url);
  CR.url = URL.createObjectURL(file);
  const img = $('#cropImg');
  img.onload = () => {
    CR.img = img;
    $('#crop').hidden = false;
    document.body.style.overflow = 'hidden';
    const fit = () => {
      const stage = $('#cropStage');
      if (!stage) return;
      const w = stage.clientWidth;
      const h = stage.clientHeight;
      if (!w || !h) { requestAnimationFrame(fit); return; }
      CR.vw = w;
      CR.vh = h;
      CR.base = Math.max(w / img.naturalWidth, h / img.naturalHeight);
      CR.zoom = 1;
      const slider = $('#cropZoom');
      if (slider) slider.value = 1;
      crCenter();
      crApply();
    };
    requestAnimationFrame(fit);
  };
  img.src = CR.url;
}

export function closeCropper() {
  $('#crop').hidden = true;
  document.body.style.overflow = '';
  CR.img = null;
  CR.cb = null;
  if (CR.url) { URL.revokeObjectURL(CR.url); CR.url = ''; }
}

export function wireCropper() {
  const stage = $('#cropStage');
  if (!stage) return;
  $('#cropClose').onclick = closeCropper;
  $('#cropCancel').onclick = closeCropper;
  $('#crop').onclick = (e) => { if (e.target.id === 'crop') closeCropper(); };
  $('#cropReset').onclick = () => { CR.zoom = 1; const s = $('#cropZoom'); if (s) s.value = 1; crCenter(); crApply(); };
  $('#cropZoom').oninput = (e) => crZoomTo(parseFloat(e.target.value));
  stage.addEventListener('pointerdown', (e) => {
    if (!CR.img) return;
    CR.drag = { x: e.clientX, y: e.clientY, ox: CR.ox, oy: CR.oy };
    try { stage.setPointerCapture(e.pointerId); } catch (_) {}
  });
  stage.addEventListener('pointermove', (e) => {
    if (!CR.drag) return;
    CR.ox = CR.drag.ox + (e.clientX - CR.drag.x);
    CR.oy = CR.drag.oy + (e.clientY - CR.drag.y);
    crApply();
  });
  const end = () => { CR.drag = null; };
  stage.addEventListener('pointerup', end);
  stage.addEventListener('pointercancel', end);
  stage.addEventListener('wheel', (e) => {
    if (!CR.img) return;
    e.preventDefault();
    crZoomTo(CR.zoom - e.deltaY * 0.0015);
  }, { passive: false });
  $('#cropUse').onclick = () => {
    if (!CR.img) return;
    const scale = CR.base * CR.zoom;
    const sx = -CR.ox / scale;
    const sy = -CR.oy / scale;
    const sw = CR.vw / scale;
    const sh = CR.vh / scale;
    const canvas = document.createElement('canvas');
    canvas.width = CR.out;
    canvas.height = CR.out;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, CR.out, CR.out);
    ctx.drawImage(CR.img, sx, sy, sw, sh, 0, 0, CR.out, CR.out);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.86);
    const cb = CR.cb;
    closeCropper();
    if (cb) cb(dataUrl);
  };
}

export function pickImage(maxSize, cb, opts) {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = 'image/*';
  input.onchange = async () => {
    const f = input.files && input.files[0];
    if (!f) return;
    if (opts && opts.crop) {
      openCropper(f, opts.size || 360, async (dataUrl) => {
        toast(t('uploading'));
        try {
          const url = await uploadImage(dataUrl);
          cb(url);
        } catch (e) {
          toast(errText(e.code || 'bad_image'));
        }
      });
      return;
    }
    toast(t('uploading'));
    try {
      const data = await fileToImage(f, maxSize);
      const url = await uploadImage(data);
      cb(url);
    } catch (e) {
      toast(errText(e.code || 'bad_image'));
    }
  };
  input.click();
}

export function imageStrip(urls, onRemove) {
  const wrap = document.createElement('div');
  wrap.className = 'img-strip';
  (urls || []).forEach((u, i) => {
    const d = document.createElement('div');
    d.className = 'img-thumb';
    d.style.backgroundImage = `url('${u}')`;
    const x = document.createElement('button');
    x.type = 'button';
    x.textContent = '✕';
    x.onclick = (e) => { e.stopPropagation(); onRemove(i); };
    d.appendChild(x);
    wrap.appendChild(d);
  });
  return wrap;
}


/* ---------------- emoji picker ---------------- */

const EMOJIS = ['\u{1F600}','\u{1F604}','\u{1F601}','\u{1F60A}','\u{1F642}','\u{1F609}','\u{1F60D}','\u{1F929}','\u{1F60E}','\u{1F917}','\u{1F914}','\u{1F605}','\u{1F602}','\u{1F972}','\u{1F634}','\u{1F62D}','\u{1F624}','\u{1F631}','\u{1F973}','\u{1F607}','\u{1F44D}','\u{1F44E}','\u{1F44F}','\u{1F64C}','\u{1F64F}','\u{1F91D}','\u{1F4AA}','\u270C\uFE0F','\u{1F440}','\u{1F9E0}','\u2764\uFE0F','\u{1F9E1}','\u{1F49B}','\u{1F49A}','\u{1F499}','\u{1F49C}','\u{1F5A4}','\u{1F4AF}','\u2728','\u{1F525}','\u{1F389}','\u{1F38A}','\u{1F381}','\u2615','\u{1F35C}','\u{1F370}','\u{1F34E}','\u{1F319}','\u2600\uFE0F','\u{1F331}','\u{1F4DA}','\u270F\uFE0F','\u{1F4DD}','\u{1F4BB}','\u{1F3B8}','\u{1F3B9}','\u{1F3A4}','\u{1F3C0}','\u26BD','\u{1F6F9}','\u{1F3A8}','\u{1F9E9}','\u{1F680}','\u{1F31F}','\u2B50','\u2705','\u274C','\u23F0','\u{1F4C5}','\u{1F4CD}'];

let EMOJI_TARGET = null;

function emojiInsert(ch) {
  const el = EMOJI_TARGET;
  if (!el) return;
  const start = typeof el.selectionStart === 'number' ? el.selectionStart : el.value.length;
  const end = typeof el.selectionEnd === 'number' ? el.selectionEnd : el.value.length;
  el.value = el.value.slice(0, start) + ch + el.value.slice(end);
  el.focus();
  try { el.selectionStart = el.selectionEnd = start + ch.length; } catch (_) {}
  el.dispatchEvent(new Event('input', { bubbles: true }));
  const pop = $('#emojiPop');
  if (pop) pop.hidden = true;
}

function emojiOpen(btn) {
  const input = document.getElementById(btn.dataset.emojiFor);
  const pop = $('#emojiPop');
  if (!input || !pop) return;
  EMOJI_TARGET = input;
  const r = btn.getBoundingClientRect();
  pop.hidden = false;
  const width = Math.min(286, window.innerWidth - 16);
  pop.style.width = width + 'px';
  pop.style.left = Math.max(8, Math.min(window.innerWidth - width - 8, r.right - width)) + 'px';
  pop.style.top = Math.max(8, r.top - 240) + 'px';
}

export function wireEmojiPop() {
  const pop = $('#emojiPop');
  if (!pop || pop.dataset.wired) return;
  pop.dataset.wired = '1';
  for (const e of EMOJIS) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'emoji-item';
    b.textContent = e;
    b.onclick = () => emojiInsert(e);
    pop.appendChild(b);
  }
  document.addEventListener('click', (ev) => {
    const btn = ev.target.closest && ev.target.closest('[data-emoji-for]');
    if (btn) { ev.preventDefault(); emojiOpen(btn); return; }
    if (!pop.hidden && !pop.contains(ev.target)) pop.hidden = true;
  });
  document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape') pop.hidden = true; });
}
