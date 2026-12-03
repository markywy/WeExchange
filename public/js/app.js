'use strict';
/* app：启动、导航、i18n、登录注册、实时通道、各处接线 */

import {
  S, LANG, setLang, t, errText, esc, pick, toast, api, hooks, $, $$,
  avatarHtml, hueColor, initials, fmtTime, setBodyView,
} from './core.js';
import { renderPkList, closeSkillPicker, closeLevelPicker, wireCropper, wireEmojiPop } from './components.js';
import { renderFriendsView, renderAgenda, renderRules, renderSelfTrust, wireTrust, renderAdminReports, renderPeerReviews, openAppt, openReport, openRate, openRateEdit } from './trust.js';
import { renderLessons, openDeal, renderDeal, renderProfileProgress } from './lessons.js';
import { setSkillMode } from './profile.js';
import { wireTour, wireObConfirm } from './onboarding.js';
import {
  buildCatChips, buildDayFilter, buildBandFilter, loadUsers, openPeer, renderUsers, renderPeer,
  loadThreads, setInboxFilter, openThread, renderThread, sendMessage, respond, openPropForm,
  updateCalc, sendProposal, buildPostTags, loadPosts, renderPosts, publishPost,
  addPostImage, renderPostDraft, postDraft,
} from './social.js';
import { renderMe, saveBasic, saveTeach, saveLearn, saveSchedule, revertSchedule, addLearnItem, changeAvatar, changeHandle, renderAccount, openTeachWizard, wireTeachWizard } from './profile.js';
import { openWizard, closeWizard, obNext, obSkip, obBack, obRender } from './onboarding.js';

/* ------------------------------------------------ theme */
const THEME_KEY = 'wex_theme';
function currentTheme() { return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light'; }
function paintThemeButtons() {
  const dark = currentTheme() === 'dark';
  document.querySelectorAll('.auth-logo').forEach((img) => {
    const want = dark ? '/logo-lockup-dark.svg' : '/logo-lockup.svg';
    if (img.getAttribute('src') !== want) img.setAttribute('src', want);
  });
  document.querySelectorAll('#topTheme, #sideTheme').forEach((b) => {
    b.textContent = dark ? '☀️' : '🌙';
    b.title = dark ? t('themeDay') : t('themeNight');
  });
}
function setTheme(theme) {
  const next = theme === 'dark' ? 'dark' : 'light';
  document.documentElement.dataset.theme = next;
  try { localStorage.setItem(THEME_KEY, next); } catch (_) {}
  paintThemeButtons();
}
function toggleTheme() { setTheme(currentTheme() === 'dark' ? 'light' : 'dark'); }

/* ------------------------------------------------ i18n */

function applyI18n() {
  document.documentElement.lang = LANG === 'zh' ? 'zh-CN' : 'en';
  document.title = t('appTitle');
  $$('[data-i18n]').forEach((el) => { el.textContent = t(el.dataset.i18n); });
  $$('[data-i18n-ph]').forEach((el) => { el.placeholder = t(el.dataset.i18nPh); });
  $$('[data-lang-toggle]').forEach((b) => { b.textContent = LANG === 'zh' ? 'EN' : '中文'; });
  paintThemeButtons();
  const ml = $('#menuLang');
  if (ml) ml.textContent = LANG === 'zh' ? 'English' : '中文';
  if (S.meta) {
    buildCatChips(); buildDayFilter(); buildBandFilter(); buildPostTags();
    if (S.me) renderMe();
  }
}

/* ------------------------------------------------ 导航 */

function show(view) {
  $$('.view').forEach((v) => { v.hidden = v.id !== 'view-' + view; });
  setBodyView(view);
  const chrome = !S.me || ['auth', 'thread', 'peer', 'admin'].includes(view);
  $('#tabbar').hidden = chrome;
  window.scrollTo({ top: 0 });
}

function syncNav(tab) {
  $$('[data-tab]').forEach((b) => b.classList.toggle('on', b.dataset.tab === tab));
}

/* ------------------------------------------------ routes */
const ROUTES = { discover: '/discover', inbox: '/inbox', friends: '/friends', lessons: '/lessons', square: '/square', me: '/me', rules: '/rules' };
const TAB_OF_PATH = Object.fromEntries(Object.entries(ROUTES).map(([k, v]) => [v, k]));
function pushRoute(tab) {
  const path = ROUTES[tab];
  if (!path || location.protocol === 'file:') return;
  if (location.pathname !== path) history.pushState({ tab }, '', path);
}
function routeTab() {
  return TAB_OF_PATH[location.pathname] || '';
}

export function setTab(tab, opts) {
  S.tab = tab;
  if (!opts || !opts.noPush) pushRoute(tab);
  show(tab);
  syncNav(tab);
  if (tab === 'discover') loadUsers();
  if (tab === 'inbox') { S.unread = 0; paintUnread(); loadThreads(); }
  if (tab === 'square') loadPosts();
  if (tab === 'friends') renderFriendsView();
  if (tab === 'lessons') renderLessons();
  if (tab === 'rules') renderRules();
  if (tab === 'me') {
    refreshMe().then(() => { renderMe(); setMeTab(S.meTab || 'profile'); }).catch(() => { renderMe(); setMeTab(S.meTab || 'profile'); });
  }
}

hooks.setTab = setTab;
hooks.paintUnread = paintUnread;
hooks.show = show;
hooks.openPeer = (id) => openPeer(id);
hooks.openThread = (id) => openThread(id);
hooks.openPropForm = openPropForm;
hooks.loadUsers = loadUsers;
hooks.loadThreads = loadThreads;
hooks.loadPosts = loadPosts;
hooks.renderMe = () => renderMe();
hooks.renderSelfTrust = renderSelfTrust;
hooks.renderPeerReviews = renderPeerReviews;
hooks.openAppt = openAppt;
hooks.openReport = openReport;
hooks.openRate = openRate;
hooks.openRateEdit = openRateEdit;
hooks.openDeal = openDeal;
hooks.renderDeal = () => { if (S.deal && S.deal.deal) openDeal(S.deal.deal.id); };
hooks.renderProfileProgress = renderProfileProgress;
hooks.setMeTab = setMeTab;
hooks.reloadFriends = loadFriends;
hooks.refreshMeTab = () => { if (S.tab === 'me') renderMe(); else if (S.tab === 'square') loadPosts(); };
hooks.rerender = () => {
  applyI18n();
  if (S.tab === 'discover') renderUsers();
  if (S.tab === 'inbox') loadThreads();
  if (S.tab === 'square') renderPosts();
  if (S.tab === 'me') { renderMe(); setMeTab(S.meTab || 'profile'); }
  if (S.thread) renderThread();
  if (S.peer) renderPeer();
};

/* ------------------------------------------------ 登录注册 */

function authMode(reg) {
  $('#tabReg').classList.toggle('on', reg);
  $('#tabLogin').classList.toggle('on', !reg);
  $('#formReg').hidden = !reg;
  $('#formLogin').hidden = reg;
}

async function doRegister() {
  const name = $('#regName').value.trim();
  const sid = $('#regSid').value.trim();
  const pin = $('#regPin').value.trim();
  const pin2 = $('#regPin2').value.trim();
  $('#regErr').textContent = '';
  if (!name) { $('#regErr').textContent = errText('bad_name'); return; }
  if (pin !== pin2) { $('#regErr').textContent = t('passwordMismatch'); return; }
  if (!(pin.length >= 6 && /[A-Za-z]/.test(pin) && /\d/.test(pin))) {
    $('#regErr').textContent = errText('bad_pin');
    return;
  }
  try {
    const r = await api('/api/register', { method: 'POST', body: { name, sid, pin } });
    S.me = r.user; S.quests = { register: true, profile: false, chat: false, propose: false, post: false, deal: false };
    enterApp();
  } catch (e) { $('#regErr').textContent = errText(e.code); }
}

async function doLogin() {
  const sid = $('#logSid').value.trim();
  const pin = $('#logPin').value.trim();
  $('#logErr').textContent = '';
  try {
    const r = await api('/api/login', { method: 'POST', body: { sid, pin } });
    S.me = r.user;
    await refreshMe();
    enterApp();
  } catch (e) { $('#logErr').textContent = errText(e.code); }
}

async function loadFriends() {
  if (!S.me) { S.friends = new Set(); S.friendList = []; S.friendReq = []; S.friendOut = new Set(); return; }
  try {
    const r = await api('/api/friends');
    S.friendList = r.friends || [];
    S.friends = new Set(S.friendList.map((f) => f.id));
    S.friendReq = r.incoming || [];
    S.friendOut = new Set(r.outgoing || []);
  } catch (_) {}
}

async function refreshMe() {
  const r = await api('/api/me');
  S.me = r.user;
  S.quests = r.quests || null;
  S.questProgress = r.questProgress || null;
  S.questDay = r.day || '';
}

function enterApp() {
  $('#app').classList.add('logged-in');
  $$('[data-logout]').forEach((b) => { b.hidden = false; });
  applyI18n();
  setTab(routeTab() || 'discover', { noPush: !routeTab() });
  connectSSE();
  loadFriends().then(() => { if (S.tab === 'discover') renderUsers(); });
  if (S.me && !S.me.onboarded) openWizard();
}

async function doLogout() {
  try { await api('/api/logout', { method: 'POST' }); } catch (_) {}
  S.me = null;
  try { history.replaceState({}, '', '/'); } catch (_) {} S.quests = null; S.unread = 0;
  if (S.sse) { S.sse.close(); S.sse = null; }
  $('#app').classList.remove('logged-in');
  $$('[data-logout]').forEach((b) => { b.hidden = true; });
  show('auth');
  authMode(false);
}

function setMeTab(tab) {
  S.meTab = tab;
  $$('#meTabs button').forEach((b) => b.classList.toggle('on', b.dataset.metab === tab));
  $$('.me-main [data-metab]:not(button)').forEach((el) => { el.hidden = el.dataset.metab !== tab; });
  const side = $('.me-side');
  if (side) side.classList.toggle('me-side-off', tab !== 'profile');
  if (tab === 'agenda') renderAgenda();
  if (tab === 'account') renderAccount();
}

async function changePassword() {
  const oldPin = $('#pwOld').value.trim();
  const np = $('#pwNew').value.trim();
  const np2 = $('#pwNew2').value.trim();
  $('#pwErr').textContent = '';
  if (np !== np2) { $('#pwErr').textContent = t('passwordMismatch'); return; }
  if (!(np.length >= 6 && /[A-Za-z]/.test(np) && /\d/.test(np))) { $('#pwErr').textContent = errText('bad_pin'); return; }
  try {
    await api('/api/password', { method: 'POST', body: { oldPin, newPin: np } });
    $('#pwOld').value = ''; $('#pwNew').value = ''; $('#pwNew2').value = '';
    toast(t('passwordChanged'));
  } catch (e) {
    $('#pwErr').textContent = e.code === 'bad_old_password' ? t('errBadOld')
      : e.code === 'same_password' ? t('errSamePassword')
        : errText(e.code);
  }
}

/* ------------------------------------------------ 管理面板 */

async function adminLoad() {
  const key = $('#adminKey').value.trim();
  $('#adminErr').textContent = '';
  try {
    const r = await api('/api/admin/overview?key=' + encodeURIComponent(key));
    S.adminKey = key;
    const box = $('#adminOut');
    box.innerHTML = `
      <div class="card">
        <div class="hstack" style="justify-content:space-between">
          <b>${r.users.length} ${esc(t('adminStudents'))}</b>
          <span class="tiny">${r.posts} posts · ${r.proposals} proposals · ${r.messages} msgs</span>
        </div>
        <div class="sep"></div>
        <div style="max-height:320px;overflow:auto;font-size:12.5px">
          ${r.users.map((u) => `<div class="adm-row">
            <span class="adm-dot" style="background:${u.online ? 'var(--ok)' : '#ccc'}"></span>
            <b>${esc(LANG === 'zh' ? u.name : (u.nameEn || u.name))}</b>
            <span class="tiny">@${esc(u.handle || '—')} · ${esc(u.sid)}</span>
            <span class="reptag ${u.reputation >= 80 ? 'ok' : u.reputation >= 60 ? 'warn' : 'bad'}">${esc(t('adminRep'))} ${u.reputation}</span>
            ${u.banned ? '<span class="reptag bad">BAN</span>' : ''}${u.muted ? '<span class="reptag low">MUTE</span>' : ''}
            <span class="tiny">${u.teach}T / ${u.learn}L / ${u.avail}⏰</span>
            <span class="adm-actions" data-uid="${u.id}">
              <button class="btn line mini" type="button" data-act="mute">${esc(u.muted ? t('adminUnmute') : t('adminMute'))}</button>
              <button class="btn line mini" type="button" data-act="ban">${esc(u.banned ? t('adminUnban') : t('adminBan'))}</button>
              <button class="btn line mini" type="button" data-act="rep+">${esc(t('adminRepUp'))}</button>
              <button class="btn line mini" type="button" data-act="rep-">${esc(t('adminRepDown'))}</button>
              <button class="btn danger mini" type="button" data-act="del">${esc(t('adminDelete'))}</button>
            </span>
          </div>`).join('')}
        </div>
      </div>
      <div class="card">
        <div class="section-title" style="margin-top:0">${esc(t('adminBlocks'))}</div>
        ${(r.blocks || []).length ? r.blocks.map((b) => `<div class="adm-row">
          <span class="reptag bad">BAN</span><b>${esc(b.sid)}</b>
          <span class="tiny">@${esc(b.handle || '—')} · ${esc(new Date(b.until).toLocaleDateString())}</span>
          <span class="adm-actions"><button class="btn line mini" type="button" data-unblock="${esc(b.sid)}">${esc(t('adminUnblock'))}</button></span>
        </div>`).join('') : `<div class="tiny">${esc(t('adminNoBlocks'))}</div>`}
      </div>

      <div class="card">
        <div class="section-title" style="margin-top:0">${esc(t('adminDisputes'))}</div>
        ${r.disputes.length ? r.disputes.map((d) => `<div class="prop ${d.status === 'resolved' ? 'done' : ''}">
          <div class="pt"><span>${esc(d.text.slice(0, 60))}</span><span class="status ${d.status === 'resolved' ? 'accepted' : 'pending'}">${esc(d.status)}</span></div>
          <div class="pd tiny">${esc(fmtTime(d.createdAt))}</div>
          ${d.status === 'open' ? `<div class="actions"><button class="btn mini" data-did="${d.id}" type="button">${esc(t('adminResolve'))}</button></div>` : ''}
        </div>`).join('') : `<div class="tiny">${esc(t('adminNoDisputes'))}</div>`}
      </div>`;
    box.querySelectorAll('[data-did]').forEach((b) => {
      b.onclick = async () => {
        try {
          await api('/api/admin/dispute/' + b.dataset.did + '?key=' + encodeURIComponent(S.adminKey), { method: 'POST', body: { status: 'resolved', note: '' } });
          adminLoad();
        } catch (_) {}
      };
    });
    box.querySelectorAll('[data-act]').forEach((btn) => {
      btn.onclick = async () => {
        const uid = btn.parentElement.dataset.uid;
        const act = btn.dataset.act;
        try {
          if (act === 'del') {
            if (!confirm(t('adminConfirmDelete'))) return;
            await api('/api/admin/user/delete?key=' + encodeURIComponent(S.adminKey), { method: 'POST', body: { id: uid } });
          } else if (act === 'rep+' || act === 'rep-') {
            await api('/api/admin/user/' + uid + '/punish?key=' + encodeURIComponent(S.adminKey), { method: 'POST', body: { action: 'rep', delta: act === 'rep+' ? 5 : -5, reason: 'staff' } });
          } else {
            const row = btn.closest('.adm-row');
            const isBanned = !!row && row.textContent.includes('BAN');
            const isMuted = !!row && row.textContent.includes('MUTE');
            if (act === 'ban') await api('/api/admin/user/' + uid + '/punish?key=' + encodeURIComponent(S.adminKey), { method: 'POST', body: { action: isBanned ? 'unban' : 'ban', days: 7 } });
            if (act === 'mute') await api('/api/admin/user/' + uid + '/punish?key=' + encodeURIComponent(S.adminKey), { method: 'POST', body: { action: isMuted ? 'unmute' : 'mute', days: 3 } });
          }
          adminLoad();
        } catch (e2) { toast(errText(e2.code)); }
      };
    });
    box.querySelectorAll('[data-unblock]').forEach((b) => {
      b.onclick = async () => {
        try {
          await api('/api/admin/block/remove?key=' + encodeURIComponent(S.adminKey), { method: 'POST', body: { sid: b.dataset.unblock } });
          adminLoad();
        } catch (e2) { toast(errText(e2.code)); }
      };
    });
    renderAdminReports(key);
  } catch (e) { $('#adminErr').textContent = t('enterKey'); }
}

/* ------------------------------------------------ 实时通道 */

function paintLive(n) { $$('.live-count').forEach((el) => { el.textContent = n; }); }

function paintUnread() {
  $$('[data-unread]').forEach((el) => {
    el.textContent = S.unread > 9 ? '9+' : String(S.unread);
    el.hidden = S.unread === 0;
  });
  const btn = $('#tabbar button[data-tab="inbox"]');
  if (!btn) return;
  let badge = btn.querySelector('.badge');
  if (!badge) {
    badge = document.createElement('span');
    badge.className = 'badge';
    btn.appendChild(badge);
  }
  badge.textContent = S.unread > 9 ? '9+' : String(S.unread);
  badge.hidden = S.unread === 0;
}

function connectSSE() {
  if (S.sse) return;
  const es = new EventSource('/api/events');
  S.sse = es;
  es.addEventListener('presence', (e) => { try { paintLive(JSON.parse(e.data).online); } catch (_) {} });
  es.addEventListener('hello', (e) => { try { paintLive(JSON.parse(e.data).online); } catch (_) {} });
  es.addEventListener('user:new', () => { if (S.tab === 'discover') loadUsers(); });
  es.addEventListener('post:delete', () => { if (S.tab === 'square') loadPosts(); });
  es.addEventListener('post:new', () => {
    if (S.tab === 'square') loadPosts();
    else toast(t('toastNewPost'));
  });
  es.addEventListener('msg:new', (e) => {
    try {
      const d = JSON.parse(e.data);
      if (d.msg.from === (S.me && S.me.id)) return;
      if (S.tab === 'thread' && S.thread && S.thread.peer && S.thread.peer.id === d.peerId) {
        if (S.thread.messages.some((m) => m.id === d.msg.id)) return;
        S.thread.messages.push(d.msg);
        renderThread();
      } else if (S.tab === 'inbox') {
        loadThreads();
      } else {
        S.unread++;
        paintUnread();
      }
    } catch (_) {}
  });
  es.addEventListener('proposal:new', (e) => {
    try {
      const d = JSON.parse(e.data);
      if (S.thread && S.thread.peer && (d.proposal.fromId === S.thread.peer.id || d.proposal.toId === S.thread.peer.id)) openThread(S.thread.peer.id);
      if (S.me && d.proposal.fromId !== S.me.id) toast(t('toastNewProposal'));
    } catch (_) {}
  });
  es.addEventListener('proposal:update', () => { if (S.thread) openThread(S.thread.peer.id); });
  let meTimer = null;
  es.addEventListener('me:update', () => {
    if (!S.me) return;
    clearTimeout(meTimer);
    meTimer = setTimeout(() => {
      refreshMe().then(() => { if (S.tab === 'me') renderMe(); }).catch(() => {});
    }, 350);
  });
  es.addEventListener('lesson:done', (e) => {
    let d = {};
    try { d = JSON.parse(e.data || '{}'); } catch (_) {}
    toast(t('lessonDoneToast'));
    if (S.tab === 'lessons') renderLessons();
    if (S.deal && d.dealId && S.deal.deal && S.deal.deal.id === d.dealId) hooks.renderDeal();
  });
  es.addEventListener('lesson:soon', (e) => {
    let d = {};
    try { d = JSON.parse(e.data || '{}'); } catch (_) {}
    const msg = d.place ? t('lessonSoonPlace').replace('{n}', d.minutes).replace('{p}', d.place) : t('lessonSoon').replace('{n}', d.minutes);
    toast(msg);
    try {
      if (window.Notification && Notification.permission === 'granted') new Notification('WeExchange', { body: msg });
    } catch (_) {}
    if (S.tab === 'lessons') renderLessons();
    if (S.deal) renderDeal();
  });
  es.addEventListener('friend:update', () => {
    loadFriends().then(() => {
      if (S.tab === 'me') renderMe();
      if (S.peer) openPeer(S.peer.id);
      if (S.tab === 'discover') renderUsers();
      if (S.tab === 'square') renderPosts();
    });
  });
  es.addEventListener('reset', () => { location.reload(); });
  es.onerror = () => {
    es.close(); S.sse = null;
    setTimeout(() => { if (S.me) connectSSE(); }, 3000);
  };
}

/* ------------------------------------------------ 接线 */

function wire() {
  $$('[data-lang-toggle]').forEach((b) => {
    b.onclick = () => {
      setLang(LANG === 'zh' ? 'en' : 'zh');
      applyI18n();
      if (!$('#ob').hidden) obRender();
      hooks.rerender();
      renderUsers();
      if (S.thread) renderThread();
    };
  });
  const menuBtn = $('#topMenuBtn');
  const menu = $('#topMenu');
  const closeMenu = () => { if (menu) menu.hidden = true; };
  if (menuBtn && menu) {
    menuBtn.onclick = (ev) => { ev.stopPropagation(); menu.hidden = !menu.hidden; };
    document.addEventListener('click', (ev) => { if (!menu.hidden && !menu.contains(ev.target) && ev.target !== menuBtn) closeMenu(); });
    menu.querySelectorAll('[data-menu]').forEach((b) => {
      b.onclick = () => {
        const kind = b.dataset.menu;
        closeMenu();
        if (kind === 'lang') {
          setLang(LANG === 'zh' ? 'en' : 'zh');
          applyI18n();
          if (!$('#ob').hidden) obRender();
          hooks.rerender();
        } else if (kind === 'rules') {
          setTab('rules');
        }
      };
    });
  }
  window.addEventListener('popstate', () => {
    if (!S.me) return;
    setTab(routeTab() || 'discover', { noPush: true });
  });
  const topTheme = $('#topTheme');
  const sideTheme = $('#sideTheme');
  if (topTheme) topTheme.onclick = toggleTheme;
  if (sideTheme) sideTheme.onclick = toggleTheme;
  paintThemeButtons();
  $$('[data-logout]').forEach((b) => { b.onclick = doLogout; });

  $('#tabReg').onclick = () => authMode(true);
  $('#tabLogin').onclick = () => authMode(false);
  $('#regBtn').onclick = doRegister;
  $('#logBtn').onclick = doLogin;
  $('#regPin2').onkeydown = (e) => { if (e.key === 'Enter') doRegister(); };
  $('#logPin').onkeydown = (e) => { if (e.key === 'Enter') doLogin(); };

  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-tab]');
    if (!b || !b.closest('.side-nav, #tabbar')) return;
    S.unread = 0; paintUnread();
    setTab(b.dataset.tab);
  });

  $('#searchInput').oninput = (e) => {
    S.filters.q = e.target.value.trim();
    clearTimeout(window.__userTimer);
    window.__userTimer = setTimeout(loadUsers, 220);
  };
  $('#dayFilter').onchange = (e) => { S.filters.day = e.target.value; loadUsers(); };
  $('#bandFilter').onchange = (e) => { S.filters.band = e.target.value; loadUsers(); };
  $('#activeFilter').onclick = () => {
    S.filters.active = !S.filters.active;
    $('#activeFilter').classList.toggle('on', S.filters.active);
    loadUsers();
  };

  $$('#searchMode button').forEach((b) => {
    b.onclick = () => {
      S.filters.mode = b.dataset.mode;
      $$('#searchMode button').forEach((x) => x.classList.toggle('on', x === b));
      const people = S.filters.mode === 'people';
      $('#skillFilters').hidden = people;
      $('#catChips').hidden = people;
      $('#searchInput').placeholder = people ? t('searchPeoplePh') : t('searchPh');
      loadUsers();
    };
  });

  $('#peerBack').onclick = () => setTab(S.tab || 'discover');
  $('#peerChat').onclick = () => openThread(S.peer.id);
  $('#peerPropose').onclick = async () => { await openThread(S.peer.id); openPropForm(); };

  const seg = $('#inboxSeg');
  if (seg) seg.querySelectorAll('button').forEach((b) => { b.onclick = () => setInboxFilter(b.dataset.inbox); });
  $('#threadBack').onclick = () => { S.thread = null; setTab('inbox'); };
  $('#msgSend').onclick = sendMessage;
  $('#msgInput').onkeydown = (e) => { if (e.key === 'Enter') sendMessage(); };
  $('#threadPropose').onclick = () => openPropForm();
  $('#togglePropForm').onclick = () => {
    const f = $('#propForm');
    if (f.hidden) openPropForm(); else f.hidden = true;
  };
  ['#pSessions', '#pMinutes', '#pMode', '#cTheirLv', '#cMyLv'].forEach((sel) => {
    $(sel).oninput = updateCalc;
    $(sel).onchange = () => {
      if (sel === '#pMode') {
        const cash = $('#pMode').value === 'cash';
        $('#giveBackWrap').style.opacity = cash ? .4 : 1;
        $('#giveBackWrap').style.pointerEvents = cash ? 'none' : 'auto';
      }
      updateCalc();
    };
  });
  $('#pSend').onclick = sendProposal;

  $('#postBtn').onclick = publishPost;
  $$('#postFilter button').forEach((b) => {
    b.onclick = () => {
      postDraft.mine = b.dataset.pfilter === 'mine';
      postDraft.friends = b.dataset.pfilter === 'friends';
      $$('#postFilter button').forEach((x) => x.classList.toggle('on', x === b));
      loadPosts();
    };
  });
  $$('#meTabs button').forEach((b) => {
    b.onclick = () => setMeTab(b.dataset.metab);
  });
  $('#pwSave').onclick = changePassword;
  $('#postImgBtn').onclick = addPostImage;

  $('#meAvatar').onclick = changeAvatar;
  const saveHandleBtn = $('#saveHandle');
  if (saveHandleBtn) saveHandleBtn.onclick = changeHandle;
  const newHandleInput = $('#newHandle');
  if (newHandleInput) {
    let hTimer = 0;
    newHandleInput.addEventListener('input', () => {
      const msg = $('#newHandleMsg');
      const v = newHandleInput.value.trim();
      if (msg) { msg.textContent = ''; msg.className = 'tiny'; }
      if (!v) return;
      if (!/^[A-Za-z][A-Za-z0-9_-]{2,19}$/.test(v)) { if (msg) { msg.textContent = t('badHandle'); msg.className = 'tiny err'; } return; }
      clearTimeout(hTimer);
      hTimer = setTimeout(async () => {
        try {
          const r = await api('/api/handle/check?h=' + encodeURIComponent(v));
          if (msg) { msg.textContent = r.available ? t('handleFree') : t('handleTaken'); msg.className = 'tiny' + (r.available ? '' : ' err'); }
        } catch (_) {}
      }, 350);
    });
  }
  $('#saveBasic').onclick = saveBasic;
  $('#addTeach').onclick = openTeachWizard;
  $('#saveTeach').onclick = saveTeach;
  $('#addLearn').onclick = addLearnItem;
  $('#saveLearn').onclick = saveLearn;
  $('#saveSchedule').onclick = saveSchedule;
  const rv = $('#revertSchedule');
  if (rv) rv.onclick = () => revertSchedule();
  $('#meGuide').onclick = () => openWizard({ mode: 'replay' });
  $('#meAdmin').onclick = () => show('admin');

  $('#adminBack').onclick = () => setTab('me');
  $('#adminLoad').onclick = adminLoad;
  $('#adminReset').onclick = async () => {
    if (!confirm(t('resetConfirm'))) return;
    try {
      await api('/api/admin/reset?key=' + encodeURIComponent($('#adminKey').value.trim()), { method: 'POST' });
      toast(t('saved')); location.reload();
    } catch (_) { $('#adminErr').textContent = t('enterKey'); }
  };

  $('#pkClose').onclick = closeSkillPicker;
  $('#pkInput').oninput = renderPkList;
  $('#pk').onclick = (e) => { if (e.target.id === 'pk') closeSkillPicker(); };
  $('#lvClose').onclick = closeLevelPicker;
  $('#lv').onclick = (e) => { if (e.target.id === 'lv') closeLevelPicker(); };

  $('#obNext').onclick = obNext;
  $('#obSkip').onclick = obSkip;
  $('#obBack').onclick = obBack;
  $('#obLang').onclick = () => {
    setLang(LANG === 'zh' ? 'en' : 'zh');
    applyI18n();
    if (!$('#ob').hidden) obRender();
  };
  wireTeachWizard();
  wireCropper();
  wireEmojiPop();
  $$('#skillMode button').forEach((b) => { b.onclick = () => setSkillMode(b.dataset.skillmode); });
  try { setSkillMode(localStorage.getItem('wex_skill_mode') === 'learn' ? 'learn' : 'teach'); } catch (_) { setSkillMode('teach'); }
  const wireFold = (btnId, bodyId, key) => {
    const btn = $('#' + btnId);
    const body = $('#' + bodyId);
    if (!btn || !body) return;
    if (localStorage.getItem(key) === '0') {
      body.classList.add('collapsed');
      btn.classList.add('collapsed');
      btn.setAttribute('aria-expanded', 'false');
    }
    btn.onclick = () => {
      const collapsed = body.classList.toggle('collapsed');
      btn.classList.toggle('collapsed', collapsed);
      btn.setAttribute('aria-expanded', String(!collapsed));
      localStorage.setItem(key, collapsed ? '0' : '1');
    };
  };
  wireFold('teachFold', 'teachBody', 'wex_fold_teach');
  wireFold('learnFold', 'learnBody', 'wex_fold_learn');
  wireFold('peerTeachFold', 'peerTeachBody', 'wex_fold_peer_teach');
  wireTrust();
  const topRules = $('#topRules');
  if (topRules) topRules.onclick = () => setTab('rules');
  const delBtn = $('#delAccBtn');
  if (delBtn) delBtn.onclick = async () => {
    const input = $('#delAccInput');
    const err = $('#delAccErr');
    if (err) err.textContent = '';
    if (!input || !S.me) return;
    if (!confirm(t('deleteAccountHint'))) return;
    try {
      await api('/api/account/delete', { method: 'POST', body: { confirm: input.value.trim() } });
      toast(t('deleteAccountDone'));
      setTimeout(() => location.reload(), 600);
    } catch (e) { if (err) err.textContent = e.code === 'confirm_mismatch' ? t('deleteAccountErr') : errText(e.code); }
  };
  const sideRules = $('#sideRules');
  if (sideRules) sideRules.onclick = () => setTab('rules');
  wireTour();
  wireObConfirm();
  const dealBack = $('#dealBack');
  if (dealBack) dealBack.onclick = () => setTab('lessons');

  const ctl = $('#cTheirLv'), cml = $('#cMyLv');
  ctl.innerHTML = S.meta.levels.map((l) => `<option value="${l.level}" ${l.level === 3 ? 'selected' : ''}>Lv${l.level} · ${esc(pick(l))}</option>`).join('');
  cml.innerHTML = `<option value="0">${esc(t('noSkill'))}</option>` + S.meta.levels.map((l) => `<option value="${l.level}" ${l.level === 2 ? 'selected' : ''}>Lv${l.level}</option>`).join('');
}

/* ------------------------------------------------ 启动 */

async function boot() {
  try {
    S.meta = await api('/api/meta');
  } catch (e) {
    document.body.innerHTML = '<div style="padding:40px;text-align:center">Server offline</div>';
    return;
  }
  wire();
  applyI18n();
  buildPostTags();
  renderPostDraft();
  show('auth');
  try {
    const me = await api('/api/me');
    if (me.user) {
      S.me = me.user; S.quests = me.quests;
      enterApp();
    }
  } catch (_) {}
}

boot();
