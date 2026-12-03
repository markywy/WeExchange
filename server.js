'use strict';
/**
 * WeExchange — 课堂技能交换平台 (English Seminar II)
 * 零依赖 Node HTTP 服务：静态页面 + JSON API + SSE 实时推送
 * 数据落在 data/db.json，单机 40~80 人并发足够。
 */
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const os = require('node:os');

const ROOT = __dirname;
const PUBLIC_DIR = path.join(ROOT, 'public');
const DATA_DIR = path.join(ROOT, 'data');
const DB_FILE = path.join(DATA_DIR, 'db.json');

const CONFIG = JSON.parse(fs.readFileSync(path.join(ROOT, 'config.json'), 'utf8'));
const { SKILLS, SKILL_BY_ID } = require('./catalog');

// 中文姓名 -> 拼音（英文界面用）；没装依赖时原样返回
let pinyinFn = null;
try { pinyinFn = require('pinyin-pro').pinyin; } catch (_) { pinyinFn = null; }
function romanize(name) {
  const s = String(name || '').trim();
  if (!s || !/[\u4e00-\u9fa5]/.test(s) || !pinyinFn) return s;
  try {
    const parts = pinyinFn(s, { toneType: 'none', type: 'array', nonZh: 'consecutive' })
      .map((x) => String(x).trim()).filter(Boolean);
    if (!parts.length) return s;
    const cap = (w) => w.charAt(0).toUpperCase() + w.slice(1);
    const surname = cap(parts[0]);
    const given = parts.slice(1).join('');
    return given ? surname + ' ' + cap(given) : surname;
  } catch (_) { return s; }
}
const SID_RE = new RegExp(CONFIG.sidPattern);
const SESSION_MS = (CONFIG.sessionHours || 12) * 3600 * 1000;

// 密码规则：6~32 位，至少一个字母一个数字
function validPassword(p) {
  const s = String(p || '');
  return s.length >= 6 && s.length <= 32 && /[A-Za-z]/.test(s) && /\d/.test(s);
}

// 吉祥物：把图片丢进 public\mascot.png（或 .webp/.svg）就会自动出现
function mascotFile() {
  for (const f of ['mascot.png', 'mascot.webp', 'mascot.svg', 'mascot.jpg']) {
    if (fs.existsSync(path.join(PUBLIC_DIR, f))) return '/' + f;
  }
  return '';
}

// ---------------------------------------------------------------- meta

const CATEGORIES = [
  { id: 'music', en: 'Music & instruments', zh: '乐器与音乐', emoji: '🎸',
    ex_en: 'guitar, piano, singing, songwriting', ex_zh: '吉他、钢琴、唱歌、编曲' },
  { id: 'language', en: 'Languages & speaking', zh: '语言与口语', emoji: '🗣️',
    ex_en: 'spoken English, IELTS / TOEFL, Japanese, Korean', ex_zh: '英语口语、雅思托福、日语、韩语' },
  { id: 'code', en: 'Programming & tech', zh: '编程与技术', emoji: '💻',
    ex_en: 'Python, front-end, data analysis, AI tools, Excel', ex_zh: 'Python、前端、数据分析、AI 工具、Excel' },
  { id: 'design', en: 'Design & visual', zh: '设计与视觉', emoji: '🎨',
    ex_en: 'Photoshop / Illustrator, video editing, photography, drawing', ex_zh: 'PS / AI、视频剪辑、摄影、绘画' },
  { id: 'sport', en: 'Sports & fitness', zh: '运动与健身', emoji: '🏸',
    ex_en: 'basketball, badminton, swimming, gym, skateboarding', ex_zh: '篮球、羽毛球、游泳、健身、滑板' },
  { id: 'dance', en: 'Dance & performance', zh: '舞蹈与表演', emoji: '💃',
    ex_en: 'street dance, jazz, drama, hosting, voice acting', ex_zh: '街舞、爵士、话剧、主持、配音' },
  { id: 'cooking', en: 'Cooking & life skills', zh: '烹饪与生活', emoji: '🍳',
    ex_en: 'cooking, baking, coffee, cocktails, organising', ex_zh: '做饭、烘焙、咖啡、调酒、收纳' },
  { id: 'career', en: 'Study & career', zh: '学业与求职', emoji: '📄',
    ex_en: 'CV, interviews, academic writing, competitions, grad school', ex_zh: '简历、面试、论文写作、竞赛、考研' },
  { id: 'crafts', en: 'Crafts & making', zh: '手工与创作', emoji: '🧶',
    ex_en: 'journaling, pottery, knitting, models, woodwork', ex_zh: '手帐、陶艺、编织、模型、木工' },
  { id: 'business', en: 'Business & communication', zh: '商业与表达', emoji: '🎤',
    ex_en: 'public speaking, negotiation, social media, livestreaming', ex_zh: '演讲、谈判、自媒体运营、直播' },
  { id: 'games', en: 'Board & strategy games', zh: '棋牌与策略', emoji: '♟️',
    ex_en: 'Go, Chinese chess, poker, board game design', ex_zh: '围棋、象棋、德州扑克、桌游' },
];

// 桌面端分类用的短名
const CAT_SHORT = {
  music: ['音乐', 'Music'], language: ['语言', 'Lang'], code: ['编程', 'Code'],
  design: ['设计', 'Design'], sport: ['运动', 'Sport'], dance: ['舞蹈', 'Dance'],
  cooking: ['烹饪', 'Food'], career: ['学业', 'Study'], crafts: ['手工', 'Craft'],
  business: ['商业', 'Biz'], games: ['棋牌', 'Games'],
};
for (const c of CATEGORIES) {
  const pair = CAT_SHORT[c.id] || [c.zh, c.en];
  c.short_zh = pair[0];
  c.short_en = pair[1];
}

const DAYS = [
  { id: 'mon', en: 'Mon', zh: '周一', s_en: 'M', s_zh: '一', full_en: 'Monday', full_zh: '星期一' },
  { id: 'tue', en: 'Tue', zh: '周二', s_en: 'T', s_zh: '二', full_en: 'Tuesday', full_zh: '星期二' },
  { id: 'wed', en: 'Wed', zh: '周三', s_en: 'W', s_zh: '三', full_en: 'Wednesday', full_zh: '星期三' },
  { id: 'thu', en: 'Thu', zh: '周四', s_en: 'T', s_zh: '四', full_en: 'Thursday', full_zh: '星期四' },
  { id: 'fri', en: 'Fri', zh: '周五', s_en: 'F', s_zh: '五', full_en: 'Friday', full_zh: '星期五' },
  { id: 'sat', en: 'Sat', zh: '周六', s_en: 'S', s_zh: '六', full_en: 'Saturday', full_zh: '星期六' },
  { id: 'sun', en: 'Sun', zh: '周日', s_en: 'S', s_zh: '日', full_en: 'Sunday', full_zh: '星期日' },
];

// 教务处课表：13 节，上午 1-5、下午 6-10、晚上 11-13
const PERIODS = [
  { i: 1, start: '08:00', end: '08:45', band: 'am' },
  { i: 2, start: '08:50', end: '09:35', band: 'am' },
  { i: 3, start: '09:50', end: '10:35', band: 'am' },
  { i: 4, start: '10:40', end: '11:25', band: 'am' },
  { i: 5, start: '11:30', end: '12:15', band: 'am' },
  { i: 6, start: '13:30', end: '14:15', band: 'pm' },
  { i: 7, start: '14:20', end: '15:05', band: 'pm' },
  { i: 8, start: '15:10', end: '15:55', band: 'pm' },
  { i: 9, start: '16:10', end: '16:55', band: 'pm' },
  { i: 10, start: '17:00', end: '17:45', band: 'pm' },
  { i: 11, start: '18:30', end: '19:15', band: 'ev' },
  { i: 12, start: '19:20', end: '20:05', band: 'ev' },
  { i: 13, start: '20:10', end: '20:55', band: 'ev' },
];

const BANDS = [
  { id: 'am', en: 'Morning', zh: '上午', en_short: 'AM', zh_short: '上午', from: 1, to: 5 },
  { id: 'pm', en: 'Afternoon', zh: '下午', en_short: 'PM', zh_short: '下午', from: 6, to: 10 },
  { id: 'ev', en: 'Evening', zh: '晚上', en_short: 'EVE', zh_short: '晚上', from: 11, to: 13 },
];

const BAND_OF = {};
for (const p of PERIODS) BAND_OF[p.i] = p.band;

const SLOTS = [];
for (const d of DAYS) for (const p of PERIODS) SLOTS.push({ id: `${d.id}-${p.i}`, day: d.id, period: p.i, band: p.band });
const SLOT_IDS = new Set(SLOTS.map((s) => s.id));
const slotPeriod = (id) => Number(String(id).split('-')[1]) || 0;
const slotDay = (id) => String(id).split('-')[0];

const LEVELS = [
  { level: 1, en: 'Beginner-friendly', zh: '入门', coef: 1.0 },
  { level: 2, en: 'Basic', zh: '基础', coef: 1.25 },
  { level: 3, en: 'Intermediate', zh: '进阶', coef: 1.6 },
  { level: 4, en: 'Advanced', zh: '高阶', coef: 2.1 },
  { level: 5, en: 'Expert', zh: '专家', coef: 2.7 },
];
const COEF = { 1: 1.0, 2: 1.25, 3: 1.6, 4: 2.1, 5: 2.7 };

const QUESTS = [
  { id: 'sign', emoji: '🌤️', en: 'Check in today', zh: '今日打卡', target: 1 },
  { id: 'view', emoji: '👀', en: 'Visit 2 classmates', zh: '逛逛 2 位同学的主页', target: 2 },
  { id: 'chat', emoji: '💬', en: 'Say hi to someone', zh: '和一位同学聊两句', target: 1 },
  { id: 'post', emoji: '📣', en: 'Post on the square', zh: '在广场发一条帖子', target: 1 },
  { id: 'prop', emoji: '🤝', en: 'Propose an exchange', zh: '发起一次课程协商', target: 1 },
  { id: 'deal', emoji: '🏅', en: 'Close a deal', zh: '达成一单交换', target: 1 },
];

const dayKey = (d = new Date()) => {
  const p2 = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
};
function ensureDay(u) {
  const k = dayKey();
  if (!u.day || u.day.d !== k) u.day = { d: k, c: {} };
  return u.day;
}
function dayCount(u, key) {
  const day = ensureDay(u);
  return day.c[key] || 0;
}
function bumpDay(u, key, n = 1) {
  const day = ensureDay(u);
  day.c[key] = (day.c[key] || 0) + n;
  save();
  broadcastToUser(u.id, 'me:update', { key });
}
function questProgress(u) {
  const out = {};
  for (const q of QUESTS) {
    const n = Math.min(q.target, dayCount(u, q.id));
    out[q.id] = { n, target: q.target, done: n >= q.target };
  }
  return out;
}

// ---------------------------------------------------------------- store

function defaultDb() {
  return { v: 1, createdAt: Date.now(), users: [], sessions: {}, pairs: {}, proposals: [], posts: [], disputes: [], friendReq: [], reviews: [], reports: [], appointments: [], blocks: [] };
}

let db = defaultDb();
try {
  if (fs.existsSync(DB_FILE)) {
    const raw = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
    if (raw && Array.isArray(raw.users)) db = Object.assign(defaultDb(), raw);
  }
} catch (e) {
  const broken = DB_FILE + '.broken-' + Date.now();
  try { fs.copyFileSync(DB_FILE, broken); } catch (_) {}
  console.error('[db] failed to load, started fresh. backup:', broken, e.message);
}

// 老数据补拼音名
for (const u of db.users || []) {
  if (!u.nameEn) u.nameEn = romanize(u.name);
}

let saveTimer = null;
function save() {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    try {
      fs.mkdirSync(DATA_DIR, { recursive: true });
      const tmp = DB_FILE + '.tmp';
      fs.writeFileSync(tmp, JSON.stringify(db), 'utf8');
      fs.renameSync(tmp, DB_FILE);
    } catch (e) {
      console.error('[db] save failed:', e.message);
    }
  }, 400);
}

// ---------------------------------------------------------------- helpers

const now = () => Date.now();
const uid = (n = 8) => crypto.randomBytes(n).toString('hex');
const clip = (s, n) => (typeof s === 'string' ? s.trim().slice(0, n) : '');

function hashPin(pin, salt) {
  return crypto.scryptSync(String(pin), salt, 32).toString('hex');
}

function json(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Access-Control-Allow-Origin': '*',
  });
  res.end(body);
}

function fail(res, status, code, extra) {
  json(res, status, Object.assign({ ok: false, error: code }, extra || {}));
}

function readBody(req, limit = 256 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) {
        reject(new Error('body too large'));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      if (!raw) return resolve({});
      try { resolve(JSON.parse(raw)); } catch (e) { reject(new Error('bad json')); }
    });
    req.on('error', reject);
  });
}

function parseCookies(req) {
  const out = {};
  const raw = req.headers.cookie;
  if (!raw) return out;
  for (const part of raw.split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

function hueOf(id) {
  let h = 0;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) % 360;
  return h;
}

function publicUser(u, self) {
  if (!u) return null;
  return {
    id: u.id,
    name: u.isDemo ? (u.name || 'Xiaoxi') : (u.handle || ('student-' + u.id.slice(0, 4))),
    handle: u.handle || '',
    avatar: u.avatar || '',
    realName: self ? u.name : '',
    realNameEn: self ? (u.nameEn || romanize(u.name)) : '',
    bio: u.bio || '',
    hue: u.hue,
    sidMasked: u.sid ? u.sid.slice(0, 3) + '••••' + u.sid.slice(-2) : '',
    teach: (u.teach || []).map((t) => ({
      id: t.id, skillId: t.skillId || '', cat: t.cat, name: t.name, level: t.level,
      desc: t.desc || '', proof: t.proof || '', images: t.images || [], cashTopUp: t.cashTopUp || 0,
    })),
    learn: (u.learn || []).map((t) => ({ skillId: t.skillId || '', cat: t.cat, name: t.name })),
    avail: u.avail || [],
    createdAt: u.createdAt,
    onboarded: !!u.onboardedAt,
    role: u.role || '',
    online: userOnline(u),
    stars: starsOf(u.id),
    reputation: repOf(u),
    priority: repOf(u) >= 100,
    newbie: isNewbie(u),
    newbieUntil: u.newbieUntil || 0,
    state: accountState(u),
    newbieTasks: self ? newbieProgress(u) : undefined,
    penalties: self ? (u.penalties || []).slice(-10) : undefined,
  };
}

function cardOf(u) {
  return {
    id: u.id,
    name: u.isDemo ? (u.name || 'Xiaoxi') : (u.handle || ('student-' + u.id.slice(0, 4))),
    avatar: u.avatar || '',
    bio: (u.bio || '').slice(0, 90),
    hue: u.hue,
    teach: (u.teach || []).slice(0, 4).map((t) => ({ skillId: t.skillId || '', cat: t.cat, name: t.name, level: t.level })),
    teachCount: (u.teach || []).length,
    learn: (u.learn || []).slice(0, 3).map((t) => t.name),
    avail: (u.avail || []),
    createdAt: u.createdAt,
    online: userOnline(u),
    stars: starsOf(u.id),
    reputation: repOf(u),
    priority: repOf(u) >= 100,
    newbie: isNewbie(u),
  };
}

function userById(id) { return db.users.find((u) => u.id === id) || null; }
function displayNameOf(u) { return u ? (u.isDemo ? (u.name || 'Xiaoxi') : (u.handle || ('student-' + u.id.slice(0, 4)))) : '?'; }
function userBySid(sid) { return db.users.find((u) => u.sid === sid) || null; }
function areFriends(a, b) { return !!(a && b && (a.friends || []).includes(b.id)); }
function findFriendReq(fromId, toId) { return (db.friendReq || []).find((r) => r.from === fromId && r.to === toId) || null; }
function friendSummary(u) {
  return { id: u.id, name: u.isDemo ? (u.name || 'Xiaoxi') : (u.handle || ('student-' + u.id.slice(0, 4))), avatar: u.avatar || '', hue: u.hue, online: userOnline(u) };
}

function proposalView(p) {
  const target = userById(p.toId);
  const from = userById(p.fromId);
  return {
    id: p.id,
    pairId: p.pairId,
    fromId: p.fromId,
    toId: p.toId,
    skill: p.skill || '',
    skillId: p.skillId || '',
    skillLevel: p.skillLevel || (target && (target.teach || []).find((t) => t.name === p.skill) ? target.teach.find((t) => t.name === p.skill).level : 0),
    sessions: p.sessions,
    minutes: p.minutes,
    mode: p.mode,
    giveBack: p.giveBack || '',
    giveBackSkillId: p.giveBackSkillId || '',
    giveBackLevel: p.giveBackLevel || 0,
    cash: p.cash || 0,
    note: p.note || '',
    status: p.status,
    endRequestBy: p.endRequestBy || '',
    respondedAt: p.respondedAt || 0,
    createdAt: p.createdAt,
  };
}

// ---- trust & safety helpers ----
const REP_START = 90;
const NEWBIE_DAYS = 14;
const TH = { warn: 80, noTake: 60, muted: 40, banned: 20 };
const REP_FOR_STARS = { 0: -8, 1: -6, 2: -3, 3: 0, 4: 2, 5: 4 };
const REPORT_REASONS = ['noshow', 'rule_break', 'bad_content', 'harassment', 'other'];

function ensureAccount(u) {
  if (!u) return;
  if (typeof u.reputation !== 'number') u.reputation = REP_START;
  if (typeof u.newbieUntil !== 'number') u.newbieUntil = (u.createdAt || now()) + NEWBIE_DAYS * 86400000;
  if (typeof u.mutedUntil !== 'number') u.mutedUntil = 0;
  if (typeof u.bannedUntil !== 'number') u.bannedUntil = 0;
  if (!u.newbieTasks || typeof u.newbieTasks !== 'object') u.newbieTasks = {};
  if (!Array.isArray(u.penalties)) u.penalties = [];
}

function activeBlock(sid, handle) {
  const t = now();
  return (db.blocks || []).find((b) => b.until > t && ((sid && b.sid === sid) || (handle && b.handle && b.handle.toLowerCase() === String(handle).toLowerCase()))) || null;
}
function addBlock(u, until, reason) {
  db.blocks = db.blocks || [];
  db.blocks = db.blocks.filter((b) => !(b.sid === u.sid) && !(u.handle && b.handle === u.handle));
  db.blocks.push({ sid: u.sid, handle: u.handle || '', until, reason: reason || 'ban', at: now() });
}
function clearBlock(u) {
  db.blocks = (db.blocks || []).filter((b) => !(u.sid && b.sid === u.sid) && !(u.handle && b.handle === u.handle));
}

function repOf(u) { return typeof u.reputation === 'number' ? u.reputation : REP_START; }
function isNewbie(u) { return !!u && typeof u.newbieUntil === 'number' && u.newbieUntil > now(); }

function accountState(u) {
  if (!u) return { reputation: 0, banned: false, muted: false, canTake: false, canPost: false, canMessage: false, newbie: false };
  const rep = repOf(u);
  const t = now();
  const banned = (u.bannedUntil || 0) > t;
  const muted = (u.mutedUntil || 0) > t;
  return {
    reputation: rep,
    banned, muted,
    canTake: !banned && rep >= TH.noTake,
    canPost: !banned && !muted && rep >= TH.muted,
    canMessage: !banned && !muted,
    newbie: isNewbie(u),
    newbieUntil: u.newbieUntil || 0,
  };
}

function addReputation(u, delta, reason) {
  if (!u) return null;
  const before = repOf(u);
  const after = Math.max(0, Math.min(120, before + delta));
  u.reputation = after;
  if (delta) {
    u.penalties.push({ at: now(), delta, reason: reason || '', before, after });
    if (u.penalties.length > 30) u.penalties = u.penalties.slice(-30);
  }
  if (after < TH.banned) u.bannedUntil = Math.max(u.bannedUntil || 0, now() + 7 * 86400000);
  else if (after < TH.muted) u.mutedUntil = Math.max(u.mutedUntil || 0, now() + 3 * 86400000);
  save();
  broadcastToUser(u.id, 'mod:update', { reputation: after });
  return { before, after };
}

function reviewsOf(userId) {
  return (db.reviews || []).filter((r) => r.toId === userId).sort((a, b) => b.createdAt - a.createdAt);
}

function starsOf(userId) {
  const rs = reviewsOf(userId);
  const sum = rs.reduce((a, r) => a + (r.stars || 0), 0);
  return { count: rs.length, avg: rs.length ? Math.round((sum / rs.length) * 10) / 10 : 0, sum };
}

function reviewSummary(r) {
  const from = userById(r.fromId);
  return {
    id: r.id,
    from: from ? { id: from.id, name: from.handle || ('student-' + from.id.slice(0, 4)), avatar: from.avatar || '', hue: from.hue } : null,
    stars: r.stars,
    text: r.text || '',
    images: r.images || [],
    createdAt: r.createdAt,
    dealId: r.dealId || '',
  };
}

function newbieProgress(u) {
  ensureAccount(u);
  const t = u.newbieTasks || {};
  const hasMsg = (Object.values(db.pairs || {})).some((pr) => (pr.msgs || []).some((m) => m.from === u.id));
  const firstDeal = (db.proposals || []).some((p) => p.status === 'accepted' && (p.fromId === u.id || p.toId === u.id));
  const gaveReview = (db.reviews || []).some((r) => r.fromId === u.id);
  const list = [
    { id: 'avatar', done: !!(u.avatar || ''), reward: 2 },
    { id: 'bio', done: (u.bio || '').trim().length >= 6, reward: 2 },
    { id: 'teach', done: (u.teach || []).length > 0, reward: 3 },
    { id: 'learn', done: (u.learn || []).length > 0, reward: 2 },
    { id: 'avail', done: (u.avail || []).length > 0, reward: 3 },
    { id: 'sayhi', done: hasMsg, reward: 3 },
    { id: 'firstDeal', done: firstDeal, reward: 5 },
    { id: 'firstReview', done: gaveReview, reward: 3 },
  ];
  let changed = false;
  for (const item of list) {
    if (item.done && !t[item.id]) {
      t[item.id] = now();
      u.reputation = Math.max(0, Math.min(120, repOf(u) + item.reward));
      changed = true;
    }
  }
  if (changed) save();
  return list.map((x) => ({ id: x.id, done: !!t[x.id], reward: x.reward }));
}

function appointmentView(a) {
  return a;
}

for (const u of db.users || []) ensureAccount(u);

function pairKey(a, b) { return [a, b].sort().join('|'); }
function getPair(a, b, create) {
  const k = pairKey(a, b);
  if (!db.pairs[k] && create) db.pairs[k] = { id: k, msgs: [], read: {}, createdAt: now() };
  return db.pairs[k] || null;
}
function pairsOf(userId) {
  return Object.values(db.pairs).filter((p) => p.id.split('|').includes(userId));
}

// presence
function isOnline(id) {
  for (const c of sseClients) if (c.uid === id) return true;
  return false;
}
function userOnline(u) {
  if (!u) return false;
  if (u.isDemo) return true;
  return isOnline(u.id);
}
function presenceCount() {
  const seen = new Set();
  for (const c of sseClients) if (c.uid) seen.add(c.uid);
  return seen.size;
}

function sessionUser(req) {
  const c = parseCookies(req);
  const token = c.wex_token || '';
  const s = db.sessions[token];
  if (!s) return { token: null, user: null };
  if (s.exp < now()) {
    delete db.sessions[token];
    save();
    return { token: null, user: null };
  }
  const u = userById(s.uid);
  if (!u) {
    delete db.sessions[token];
    save();
    return { token: null, user: null };
  }
  return { token, user: u };
}

function cookieFor(token, maxAgeSec) {
  return `wex_token=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSec}`;
}

// ---------------------------------------------------------------- SSE

const sseClients = new Set();

function sseSend(res, event, data) {
  try {
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  } catch (_) {}
}

function sseBroadcast(event, data, filter) {
  for (const c of sseClients) {
    if (filter && !filter(c)) continue;
    sseSend(c.res, event, data);
  }
}

function broadcastToUser(userId, event, data) {
  sseBroadcast(event, data, (c) => c.uid === userId);
}

function broadcastPair(a, b, event, data) {
  sseBroadcast(event, data, (c) => c.uid === a || c.uid === b);
}

setInterval(() => {
  for (const c of sseClients) {
    try { c.res.write(': ping\n\n'); } catch (_) {}
  }
}, 25000).unref();

// ---------------------------------------------------------------- quests

function questState(u) {
  const out = {};
  for (const [k, v] of Object.entries(questProgress(u))) out[k] = v.done;
  return out;
}

// ---------------------------------------------------------------- routes

const routes = [];
function add(method, pattern, handler) {
  const keys = [];
  const re = new RegExp('^' + pattern.replace(/\/:(\w+)/g, (_, k) => {
    keys.push(k);
    return '/([^/]+)';
  }) + '$');
  routes.push({ method, re, keys, handler });
}

// ---- auth

add('POST', '/api/register', async (ctx) => {
  const name = clip(ctx.body.name, 24);
  const sid = clip(ctx.body.sid, 20);
  const pin = String(ctx.body.pin || '');
  if (name.length < 1) return fail(ctx.res, 400, 'bad_name');
  if (!SID_RE.test(sid)) return fail(ctx.res, 400, 'bad_sid');
  if (!validPassword(pin)) return fail(ctx.res, 400, 'bad_pin');
  if (userBySid(sid)) return fail(ctx.res, 409, 'sid_taken');
  const blk = activeBlock(sid, '');
  if (blk) return fail(ctx.res, 403, 'sid_blocked');
  if (db.users.length >= (CONFIG.maxUsers || 200)) return fail(ctx.res, 429, 'full');

  const salt = uid(8);
  const user = {
    id: uid(6),
    name,
    nameEn: romanize(name),
    handle: '',
    avatar: '',
    sid,
    salt,
    hash: hashPin(pin, salt),
    createdAt: now(),
    bio: '',
    hue: hueOf(sid),
    teach: [],
    learn: [],
    avail: [],
    friends: [],
    reputation: 90,
    newbieUntil: now() + 14 * 86400000,
    newbieTasks: {},
    mutedUntil: 0,
    bannedUntil: 0,
    penalties: [],
    onboardedAt: null,
    role: '',
  };
  db.users.push(user);
  bumpDay(user, 'sign');
  const token = uid(24);
  db.sessions[token] = { uid: user.id, exp: now() + SESSION_MS };
  save();
  ctx.res.setHeader('Set-Cookie', cookieFor(token, SESSION_MS / 1000));
  sseBroadcast('presence', { online: presenceCount(), total: db.users.filter((u) => !u.isDemo).length });
  sseBroadcast('user:new', { id: user.id, name: user.handle || user.name, hue: user.hue, at: user.createdAt });
  return json(ctx.res, 200, { ok: true, user: publicUser(user, true) });
});

add('POST', '/api/login', async (ctx) => {
  const sid = clip(ctx.body.sid, 20);
  const pin = String(ctx.body.pin || '');
  const u = userBySid(sid);
  if (!u) return fail(ctx.res, 401, 'no_user');
  if (hashPin(pin, u.salt) !== u.hash) return fail(ctx.res, 401, 'wrong_pin');
  bumpDay(u, 'sign');
  const token = uid(24);
  db.sessions[token] = { uid: u.id, exp: now() + SESSION_MS };
  save();
  ctx.res.setHeader('Set-Cookie', cookieFor(token, SESSION_MS / 1000));
  return json(ctx.res, 200, { ok: true, user: publicUser(u, true) });
});

add('POST', '/api/logout', async (ctx) => {
  if (ctx.token) delete db.sessions[ctx.token];
  save();
  ctx.res.setHeader('Set-Cookie', 'wex_token=; Path=/; HttpOnly; Max-Age=0');
  return json(ctx.res, 200, { ok: true });
});

add('GET', '/api/me', async (ctx) => {
  if (!ctx.user) return json(ctx.res, 200, { ok: true, user: null });
  return json(ctx.res, 200, {
    ok: true,
    user: publicUser(ctx.user, true),
    quests: questState(ctx.user),
    questProgress: questProgress(ctx.user),
    day: ensureDay(ctx.user).d,
  });
});

add('GET', '/api/meta', async (ctx) => {
  json(ctx.res, 200, {
    ok: true,
    title: CONFIG.title,
    categories: CATEGORIES,
    days: DAYS,
    bands: BANDS,
    periods: PERIODS,
    skills: SKILLS,
    mascot: mascotFile(),
    levels: LEVELS,
    coef: COEF,
    unitPrice: CONFIG.unitPricePerHour,
    maxTopUp: Number(CONFIG.maxTopUpPerHour || 60),
    quests: QUESTS,
    sidPattern: CONFIG.sidPattern,
    sidExample: CONFIG.sidExample,
    totalUsers: db.users.filter((u) => !u.isDemo).length,
  });
});

add('GET', '/api/net', async (ctx) => {
  json(ctx.res, 200, {
    ok: true,
    port: ACTUAL_PORT,
    host: os.hostname(),
    lans: lanHosts().map((h) => h.ip),
  });
});

function normTeach(t) {
  const sk = SKILL_BY_ID[t.skillId];
  if (!sk) return null;
  return {
    id: uid(4),
    skillId: sk.id,
    cat: sk.cat,
    name: clip(t.name, 40) || sk.zh,
    level: Math.min(5, Math.max(1, parseInt(t.level, 10) || 1)),
    desc: clip(t.desc, 300),
    proof: clip(t.proof, 200),
    images: Array.isArray(t.images) ? t.images.filter((x) => /^\/uploads\//.test(String(x))).slice(0, 3) : [],
    cashTopUp: Math.min(Number(CONFIG.maxTopUpPerHour || 60), Math.max(0, Math.round(Number(t.cashTopUp) || 0))),
  };
}
function normLearn(t) {
  const sk = SKILL_BY_ID[t.skillId];
  if (!sk) return null;
  return { skillId: sk.id, cat: sk.cat, name: clip(t.name, 40) || sk.zh };
}
function applyProfile(u, b) {
  if (typeof b.bio === 'string') u.bio = clip(b.bio, 300);
  if (typeof b.avatar === 'string') {
    u.avatar = /^\/uploads\//.test(b.avatar) ? b.avatar : '';
  }
  if (Array.isArray(b.avail)) {
    u.avail = [...new Set(b.avail.filter((s) => SLOT_IDS.has(s)))].slice(0, 91);
  }
  if (Array.isArray(b.teach)) u.teach = b.teach.slice(0, 12).map(normTeach).filter(Boolean);
  if (Array.isArray(b.learn)) u.learn = b.learn.slice(0, 12).map(normLearn).filter(Boolean);
}

add('PUT', '/api/profile', async (ctx) => {
  const u = ctx.user;
  if (!u) return fail(ctx.res, 401, 'auth');
  applyProfile(u, ctx.body || {});
  save();
  return json(ctx.res, 200, { ok: true, user: publicUser(u, true), quests: questState(u) });
});

// 局部更新：只改传进来的字段（「我的」页面按模块各自保存）
add('PATCH', '/api/profile', async (ctx) => {
  const u = ctx.user;
  if (!u) return fail(ctx.res, 401, 'auth');
  const b = ctx.body || {};
  if ('bio' in b || 'avatar' in b || 'avail' in b || 'teach' in b || 'learn' in b) applyProfile(u, b);
  save();
  return json(ctx.res, 200, { ok: true, user: publicUser(u, true), quests: questState(u) });
});

add('POST', '/api/onboard', async (ctx) => {
  if (!ctx.user) return fail(ctx.res, 401, 'auth');
  ctx.user.onboardedAt = ctx.user.onboardedAt || now();
  if (ctx.body && typeof ctx.body.role === 'string') ctx.user.role = clip(ctx.body.role, 12);
  save();
  return json(ctx.res, 200, { ok: true, user: publicUser(ctx.user, true), quests: questState(ctx.user) });
});

// ---- 社交 ID（handle）

const HANDLE_RE = /^[A-Za-z][A-Za-z0-9_-]{2,19}$/;
const HANDLE_RESERVED = new Set(['admin', 'wex', 'weexchange', 'root', 'staff', 'system', 'mod', 'moderator', 'support', 'help']);

function handleAvailable(h, exceptId) {
  const l = String(h || '').toLowerCase();
  if (!HANDLE_RE.test(String(h || ''))) return false;
  if (HANDLE_RESERVED.has(l)) return false;
  return !db.users.some((u) => u.id !== exceptId && (u.handle || '').toLowerCase() === l);
}

add('GET', '/api/handle/check', async (ctx) => {
  const h = String(ctx.query.h || '');
  json(ctx.res, 200, { ok: true, valid: HANDLE_RE.test(h), available: handleAvailable(h, ctx.user && ctx.user.id) });
});

add('POST', '/api/handle', async (ctx) => {
  const u = ctx.user;
  if (!u) return fail(ctx.res, 401, 'auth');
  const h = String((ctx.body || {}).handle || '').trim();
  if (!HANDLE_RE.test(h)) return fail(ctx.res, 400, 'bad_handle');
  if (u.handle && u.handle.toLowerCase() === h.toLowerCase()) return json(ctx.res, 200, { ok: true, user: publicUser(u, true) });
  if (u.handle && u.handleChangedAt && now() - u.handleChangedAt < 30 * 86400000) {
    const left = Math.ceil((30 * 86400000 - (now() - u.handleChangedAt)) / 86400000);
    return fail(ctx.res, 429, 'handle_locked');
  }
  if (activeBlock('', h)) return fail(ctx.res, 403, 'handle_blocked');
  if (!handleAvailable(h, u.id)) return fail(ctx.res, 409, 'handle_taken');
  u.handle = h;
  u.hue = hueOf(h.toLowerCase());
  u.handleChangedAt = now();
  save();
  return json(ctx.res, 200, { ok: true, user: publicUser(u, true) });
});

// ---- demo buddy "Xiaoxi": one per user, invisible to others

function demoBotFor(u) {
  return (db.users || []).find((x) => x.isDemo && x.demoOwner === u.id) || null;
}

function makeDemoBot(u) {
  const existing = demoBotFor(u);
  if (existing) return existing;
  const id = uid(12);
  const bot = {
    id,
    name: '\u5c0f\u897f',
    nameEn: 'Xiaoxi',
    sid: 'DEMO' + id.slice(0, 6).toUpperCase(),
    salt: uid(8),
    hash: 'demo',
    createdAt: now(),
    bio: '你的虚拟学习伙伴：教吉他，想学滑板。',
    avatar: '/img/xiaoxi.png',
    bioEn: 'Your demo buddy: teaches guitar, wants to learn skateboarding.',
    hue: 18,
    teach: [{ id: uid(6), skillId: 'guitar', cat: 'music', name: 'Guitar', level: 3, desc: 'Chords, rhythm and one full song.', images: [] }],
    learn: [{ skillId: 'skate', cat: 'sport', name: 'Skateboarding' }],
    avail: ['mon-1', 'mon-2', 'wed-1', 'fri-2'],
    friends: [],
    isDemo: true,
    demoOwner: u.id,
    reputation: 100,
    newbieUntil: 0,
    newbieTasks: {},
    mutedUntil: 0,
    bannedUntil: 0,
    penalties: [],
    onboardedAt: now(),
    role: 'teach',
  };
  db.users.push(bot);
  save();
  return bot;
}

add('POST', '/api/onboard/demo', async (ctx) => {
  const u = ctx.user;
  if (!u) return fail(ctx.res, 401, 'auth');
  const bot = makeDemoBot(u);
  return json(ctx.res, 200, { ok: true, bot: { id: bot.id, name: bot.handle || 'xiaoxi', display: bot.name, displayEn: bot.nameEn } });

add('POST', '/api/onboard/demo/cleanup', async (ctx) => {
  const u = ctx.user;
  if (!u) return fail(ctx.res, 401, 'auth');
  const bot = demoBotFor(u);
  if (!bot) return json(ctx.res, 200, { ok: true, removed: false });
  const bid = bot.id;
  db.users = db.users.filter((x) => x.id !== bid);
  u.friends = (u.friends || []).filter((id) => id !== bid);
  db.friendReq = (db.friendReq || []).filter((r) => r.from !== bid && r.to !== bid);
  db.proposals = (db.proposals || []).filter((p) => p.fromId !== bid && p.toId !== bid);
  db.appointments = (db.appointments || []).filter((a) => a.aId !== bid && a.bId !== bid);
  db.reviews = (db.reviews || []).filter((r) => r.fromId !== bid && r.toId !== bid);
  db.posts = (db.posts || []).filter((p) => p.authorId !== bid);
  save();
  broadcastToUser(u.id, 'friend:update', {});
  return json(ctx.res, 200, { ok: true, removed: true });
});
});

// ---- 图片上传（base64 → 文件）

const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');
const IMG_EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

add('POST', '/api/upload', async (ctx) => {
  const u = ctx.user;
  if (!u) return fail(ctx.res, 401, 'auth');
  const data = String((ctx.body || {}).data || '');
  const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(data);
  if (!m) return fail(ctx.res, 400, 'bad_image');
  const buf = Buffer.from(m[2], 'base64');
  if (buf.length > 2.5 * 1024 * 1024) return fail(ctx.res, 413, 'image_too_large');
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
  const name = `${u.id}_${Date.now().toString(36)}_${uid(3)}.${IMG_EXT[m[1]]}`;
  fs.writeFileSync(path.join(UPLOAD_DIR, name), buf);
  return json(ctx.res, 200, { ok: true, url: '/uploads/' + name });
});

// ---- discovery

add('GET', '/api/users', async (ctx) => {
  const q = (ctx.query.q || '').trim().toLowerCase();
  const field = ctx.query.field || '';
  const cat = ctx.query.cat || '';
  const lv = parseInt(ctx.query.lv, 10) || 0;
  const slot = ctx.query.slot || '';
  const day = ctx.query.day || '';
  const band = ctx.query.band || '';
  const onlyActive = ctx.query.active === '1';
  let list = db.users.filter((u) => u.id !== (ctx.user && ctx.user.id) && !u.isDemo);
  if (q) {
    if (field === 'people') {
      list = list.filter((u) =>
        (u.handle || '').toLowerCase().includes(q) ||
        u.name.toLowerCase().includes(q) ||
        (u.bio || '').toLowerCase().includes(q));
    } else {
      list = list.filter((u) =>
        (u.handle || '').toLowerCase().includes(q) ||
        u.name.toLowerCase().includes(q) ||
        (u.bio || '').toLowerCase().includes(q) ||
        (u.teach || []).some((t) => t.name.toLowerCase().includes(q) || t.desc.toLowerCase().includes(q)) ||
        (u.learn || []).some((t) => t.name.toLowerCase().includes(q)));
    }
  }
  if (cat) list = list.filter((u) => (u.teach || []).some((t) => t.cat === cat));
  if (lv) list = list.filter((u) => (u.teach || []).some((t) => t.level <= lv));
  if (slot) list = list.filter((u) => (u.avail || []).includes(slot));
  if (day) list = list.filter((u) => (u.avail || []).some((s) => slotDay(s) === day));
  if (band) list = list.filter((u) => (u.avail || []).some((s) => BAND_OF[slotPeriod(s)] === band));
  if (onlyActive) list = list.filter((u) => isOnline(u.id));
  const me = ctx.user;
  const friendRank = (u) => (me && areFriends(me, u) ? 1 : 0);
  const prioRank = (u) => (repOf(u) >= 100 ? 1 : 0);
  list.sort((a, b) => (friendRank(b) - friendRank(a)) || (prioRank(b) - prioRank(a)) || (isOnline(b.id) - isOnline(a.id)) || (b.createdAt - a.createdAt));
  return json(ctx.res, 200, {
    ok: true,
    users: list.slice(0, 200).map((u) => Object.assign(cardOf(u), { friend: !!friendRank(u), priority: repOf(u) >= 100 })),
    total: list.length,
  });
});

add('GET', '/api/users/:id', async (ctx) => {
  const u = userById(ctx.params.id);
  if (!u) return fail(ctx.res, 404, 'not_found');
  if (ctx.user && ctx.user.id !== u.id) bumpDay(ctx.user, 'view');
  let relation = 'none';
  if (ctx.user && ctx.user.id !== u.id) {
    if (areFriends(ctx.user, u)) relation = 'friend';
    else if (findFriendReq(ctx.user.id, u.id)) relation = 'outgoing';
    else if (findFriendReq(u.id, ctx.user.id)) relation = 'incoming';
  }
  return json(ctx.res, 200, { ok: true, user: publicUser(u), relation });
});

// ---- chat threads

add('GET', '/api/threads', async (ctx) => {
  if (!ctx.user) return fail(ctx.res, 401, 'auth');
  const me = ctx.user.id;
  const out = pairsOf(me).map((p) => {
    const peerId = p.id.split('|').find((x) => x !== me);
    const peer = userById(peerId);
    const last = p.msgs[p.msgs.length - 1] || null;
    const readAt = (p.read && p.read[me]) || 0;
    const unread = p.msgs.filter((m) => m.from !== me && m.at > readAt).length;
    const pending = db.proposals.filter((x) => x.pairId === p.id && x.status === 'pending' && x.toId === me).length;
    return {
      peer: peer
        ? {
            id: peer.id,
            name: displayNameOf(peer),
            handle: displayNameOf(peer),
            avatar: peer.avatar || '',
            hue: peer.hue,
            online: userOnline(peer),
            friend: areFriends(ctx.user, peer),
          }
        : null,
      last: last ? { text: last.text.slice(0, 60), at: last.at, mine: last.from === me } : null,
      pending,
      unread,
      at: last ? last.at : p.createdAt,
    };
  }).filter((x) => x.peer);
  out.sort((a, b) => b.at - a.at);
  return json(ctx.res, 200, { ok: true, threads: out, unreadTotal: out.reduce((n, t) => n + t.unread, 0) });
});

add('GET', '/api/thread/:peerId', async (ctx) => {
  if (!ctx.user) return fail(ctx.res, 401, 'auth');
  const peer = userById(ctx.params.peerId);
  if (!peer) return fail(ctx.res, 404, 'not_found');
  const pair = getPair(ctx.user.id, peer.id, true);
  pair.read = pair.read || {};
  pair.read[ctx.user.id] = now();
  const proposals = db.proposals.filter((p) => p.pairId === pair.id).map((p) => proposalView(p));
  save();
  return json(ctx.res, 200, {
    ok: true,
    peer: publicUser(peer),
    friend: areFriends(ctx.user, peer),
    messages: pair.msgs.slice(-200),
    proposals,
  });
});

add('POST', '/api/thread/:peerId/message', async (ctx) => {
  if (!ctx.user) return fail(ctx.res, 401, 'auth');
  const mst = accountState(ctx.user);
  if (mst.banned) return fail(ctx.res, 403, 'banned');
  if (!mst.canMessage) return fail(ctx.res, 403, 'muted');
  const peer = userById(ctx.params.peerId);
  if (!peer) return fail(ctx.res, 404, 'not_found');
  const text = clip(ctx.body.text, CONFIG.maxMessageLength || 800);
  if (!text) return fail(ctx.res, 400, 'empty');
  const pair = getPair(ctx.user.id, peer.id, true);
  const msg = { id: uid(5), from: ctx.user.id, text, at: now() };
  pair.msgs.push(msg);
  if (pair.msgs.length > 500) pair.msgs = pair.msgs.slice(-500);
  save();
  broadcastPair(ctx.user.id, peer.id, 'msg:new', { pairId: pair.id, peerId: ctx.user.id, msg });
  if (peer.isDemo) {
    const userLang = String((ctx.body || {}).lang || '').toLowerCase() === 'en' ? 'en' : 'zh';
    const botReply = userLang === 'en' ? 'Sure! What would you like to learn? I am free on Monday evening.' : '\u597d\u5440\uff01\u4f60\u60f3\u5b66\u4ec0\u4e48\uff1f\u6211\u5468\u4e00\u665a\u4e0a\u6709\u7a7a\u3002';
    setTimeout(() => {
      const botMsg = { id: uid(5), from: peer.id, text: botReply, at: now() };
      pair.msgs.push(botMsg);
      save();
      broadcastPair(peer.id, ctx.user.id, 'msg:new', { pairId: pair.id, peerId: peer.id, msg: botMsg });
    }, 900);
  }
  bumpDay(ctx.user, 'chat');
  return json(ctx.res, 200, { ok: true, msg });
});

// ---- proposals

add('POST', '/api/proposals', async (ctx) => {
  if (!ctx.user) return fail(ctx.res, 401, 'auth');
  const pst = accountState(ctx.user);
  if (pst.banned) return fail(ctx.res, 403, 'banned');
  if (!pst.canTake) return fail(ctx.res, 403, 'reputation_low');
  const peer = userById(ctx.body.peerId);
  if (!peer) return fail(ctx.res, 404, 'not_found');
  if (peer.id === ctx.user.id) return fail(ctx.res, 400, 'self');
  const pair = getPair(ctx.user.id, peer.id, true);
  const demoPeer = !!peer.isDemo;

  const teachOf = (u, skillId) => (u.teach || []).find((t) => (t.skillId || '') === String(skillId)) || null;
  const skillId = String(ctx.body.skillId || '').trim();
  const peerSkill = teachOf(peer, skillId);
  if (!peerSkill) return fail(ctx.res, 400, 'bad_skill');
  const giveBackId = String(ctx.body.giveBackSkillId || '').trim();
  const mySkill = giveBackId ? teachOf(ctx.user, giveBackId) : null;
  if (giveBackId && !mySkill) return fail(ctx.res, 400, 'bad_giveback');

  const item = {
    id: uid(5),
    pairId: pair.id,
    fromId: ctx.user.id,
    toId: peer.id,
    skillId: peerSkill.skillId || '',
    skill: peerSkill.name,
    skillLevel: peerSkill.level || 1,
    sessions: Math.min(40, Math.max(1, parseInt(ctx.body.sessions, 10) || 1)),
    minutes: Math.min(240, Math.max(15, parseInt(ctx.body.minutes, 10) || 60)),
    mode: ctx.body.mode === 'cash' ? 'cash' : 'exchange',
    giveBackSkillId: mySkill ? (mySkill.skillId || '') : '',
    giveBack: mySkill ? mySkill.name : '',
    giveBackLevel: mySkill ? (mySkill.level || 1) : 0,
    cash: Math.min(100000, Math.max(0, parseFloat(ctx.body.cash) || 0)),
    note: clip(ctx.body.note, 400),
    status: demoPeer ? 'accepted' : 'pending',
    respondedAt: demoPeer ? now() : 0,
    createdAt: now(),
  };
  db.proposals.push(item);
  save();
  bumpDay(ctx.user, 'prop');
  broadcastPair(ctx.user.id, peer.id, 'proposal:new', { proposal: proposalView(item) });
  return json(ctx.res, 200, { ok: true, proposal: proposalView(item) });
});

add('POST', '/api/proposals/:id/respond', async (ctx) => {
  const u = ctx.user;
  if (!u) return fail(ctx.res, 401, 'auth');
  const p = db.proposals.find((x) => x.id === ctx.params.id);
  if (!p) return fail(ctx.res, 404, 'not_found');
  if (p.toId !== u.id && p.fromId !== u.id) return fail(ctx.res, 403, 'forbidden');
  const action = ctx.body.action;
  if (action === 'accept' || action === 'decline') {
    if (p.toId !== u.id) return fail(ctx.res, 403, 'not_receiver');
    if (p.status !== 'pending') return fail(ctx.res, 409, 'not_pending');
    p.status = action === 'accept' ? 'accepted' : 'declined';
    p.respondedAt = now();
    if (action === 'accept') {
      for (const uid2 of [p.fromId, p.toId]) { const pu = userById(uid2); if (pu) bumpDay(pu, 'deal'); }
    }
  } else if (action === 'cancel') {
    if (p.fromId !== u.id) return fail(ctx.res, 403, 'not_sender');
    if (p.status !== 'pending') return fail(ctx.res, 409, 'not_pending');
    p.status = 'cancelled';
    p.respondedAt = now();
  } else {
    return fail(ctx.res, 400, 'bad_action');
  }
  save();
  broadcastPair(p.fromId, p.toId, 'proposal:update', { proposal: p });
  return json(ctx.res, 200, { ok: true, proposal: p });
});

// 修改密码：要验旧密码
add('POST', '/api/password', async (ctx) => {
  const u = ctx.user;
  if (!u) return fail(ctx.res, 401, 'auth');
  const oldPin = String((ctx.body || {}).oldPin || '');
  const newPin = String((ctx.body || {}).newPin || '');
  if (hashPin(oldPin, u.salt) !== u.hash) return fail(ctx.res, 401, 'bad_old_password');
  if (!validPassword(newPin)) return fail(ctx.res, 400, 'bad_pin');
  if (oldPin === newPin) return fail(ctx.res, 400, 'same_password');
  u.salt = uid(8);
  u.hash = hashPin(newPin, u.salt);
  save();
  return json(ctx.res, 200, { ok: true });
});

// 已达成的交换：一方申请中止，另一方确认后才真正中止
add('POST', '/api/proposals/:id/end', async (ctx) => {
  const u = ctx.user;
  if (!u) return fail(ctx.res, 401, 'auth');
  const p = db.proposals.find((x) => x.id === ctx.params.id);
  if (!p) return fail(ctx.res, 404, 'not_found');
  if (p.toId !== u.id && p.fromId !== u.id) return fail(ctx.res, 403, 'forbidden');
  if (p.status !== 'accepted') return fail(ctx.res, 409, 'not_accepted');
  const action = ctx.body.action;
  const otherId = p.fromId === u.id ? p.toId : p.fromId;

  if (action === 'request') {
    if (p.endRequestBy) return fail(ctx.res, 409, 'already_requested');
    p.endRequestBy = u.id;
    p.endRequestAt = now();
    p.endRejectedBy = '';
  } else if (action === 'withdraw') {
    if (p.endRequestBy !== u.id) return fail(ctx.res, 403, 'not_requester');
    p.endRequestBy = '';
    p.endRequestAt = null;
  } else if (action === 'confirm') {
    if (!p.endRequestBy || p.endRequestBy === u.id) return fail(ctx.res, 403, 'not_receiver');
    p.status = 'terminated';
    p.endedAt = now();
    p.endRequestBy = '';
    p.endRequestAt = null;
  } else if (action === 'reject') {
    if (!p.endRequestBy || p.endRequestBy === u.id) return fail(ctx.res, 403, 'not_receiver');
    p.endRejectedBy = u.id;
    p.endRequestBy = '';
    p.endRequestAt = null;
  } else {
    return fail(ctx.res, 400, 'bad_action');
  }
  save();
  broadcastPair(p.fromId, p.toId, 'proposal:update', { proposal: p });
  broadcastPair(otherId, u.id, 'proposal:end', { proposal: p });
  return json(ctx.res, 200, { ok: true, proposal: p });
});

// ---- appointments (lessons on the calendar)

function apptView(a, viewerId) {
  const other = userById(a.aId === viewerId ? a.bId : a.aId);
  return {
    id: a.id, dealId: a.dealId || '', startAt: a.startAt, minutes: a.minutes,
    place: a.place || '', status: a.status, byId: a.byId, createdAt: a.createdAt,
    mine: a.aId === viewerId,
    reviewed: (db.reviews || []).some((r) => r.appointmentId === a.id && r.fromId === viewerId),
    canReview: a.status === 'done' && !(db.reviews || []).some((r) => r.appointmentId === a.id && r.fromId === viewerId),
    peer: other ? { id: other.id, name: displayNameOf(other), avatar: other.avatar || '', hue: other.hue } : null,
  };
}

add('POST', '/api/appointments', async (ctx) => {
  const u = ctx.user;
  if (!u) return fail(ctx.res, 401, 'auth');
  const st = accountState(u);
  if (st.banned) return fail(ctx.res, 403, 'banned');
  if (!st.canTake) return fail(ctx.res, 403, 'reputation_low');
  const peer = userById(String(ctx.body.peerId || ''));
  if (!peer || peer.id === u.id) return fail(ctx.res, 400, 'bad_peer');
  const startAt = Number(ctx.body.startAt || 0);
  if (!startAt || startAt < now() - 86400000) return fail(ctx.res, 400, 'bad_time');
  const minutes = Math.max(15, Math.min(240, Number(ctx.body.minutes || 60)));
  const place = String(ctx.body.place || '').slice(0, 80);
  const dealId = String(ctx.body.dealId || '');
  const hasDeal = (db.proposals || []).some((p) => p.status === 'accepted' && ((p.fromId === u.id && p.toId === peer.id) || (p.fromId === peer.id && p.toId === u.id)));
  if (!hasDeal && !areFriends(u, peer)) return fail(ctx.res, 403, 'need_deal_or_friend');
  if (dealId) {
    const active = (db.appointments || []).some((a) => a.dealId === dealId && ['proposed', 'confirmed'].includes(a.status) && a.startAt + a.minutes * 60000 > now());
    if (active) return fail(ctx.res, 409, 'one_at_a_time');
  }
  const item = { id: uid(10), dealId, aId: u.id, bId: peer.id, startAt, minutes, place, status: peer.isDemo ? 'confirmed' : 'proposed', byId: u.id, createdAt: now() };
  db.appointments.push(item);
  save();
  broadcastToUser(peer.id, 'appointment:update', { id: item.id });
  broadcastToUser(u.id, 'appointment:update', { id: item.id });
  return json(ctx.res, 200, { ok: true, appointment: apptView(item, u.id) });
});

add('GET', '/api/appointments', async (ctx) => {
  const u = ctx.user;
  if (!u) return fail(ctx.res, 401, 'auth');
  const list = (db.appointments || [])
    .filter((a) => a.aId === u.id || a.bId === u.id)
    .sort((a, b) => a.startAt - b.startAt);
  // 过去的约定自动标记为待评价
  let changed = false;
  for (const a of list) {
    if (a.status === 'confirmed' && a.startAt + a.minutes * 60000 < now()) {
      a.status = 'done';
      changed = true;
      broadcastToUser(a.aId, 'lesson:done', { id: a.id, dealId: a.dealId || '' });
      broadcastToUser(a.bId, 'lesson:done', { id: a.id, dealId: a.dealId || '' });
    }
  }
  if (changed) save();
  return json(ctx.res, 200, { ok: true, appointments: list.map((a) => apptView(a, u.id)) });
});

add('POST', '/api/appointments/:id/respond', async (ctx) => {
  const u = ctx.user;
  if (!u) return fail(ctx.res, 401, 'auth');
  const a = (db.appointments || []).find((x) => x.id === ctx.params.id);
  if (!a) return fail(ctx.res, 404, 'not_found');
  if (a.aId !== u.id && a.bId !== u.id) return fail(ctx.res, 403, 'not_yours');
  const accept = !!(ctx.body && ctx.body.accept);
  if (accept) {
    const st = accountState(u);
    if (st.banned) return fail(ctx.res, 403, 'banned');
    if (!st.canTake) return fail(ctx.res, 403, 'reputation_low');
    a.status = 'confirmed';
  } else {
    a.status = 'declined';
  }
  save();
  broadcastToUser(a.aId, 'appointment:update', { id: a.id });
  broadcastToUser(a.bId, 'appointment:update', { id: a.id });
  return json(ctx.res, 200, { ok: true, appointment: apptView(a, u.id) });
});

add('POST', '/api/appointments/:id/cancel', async (ctx) => {
  const u = ctx.user;
  if (!u) return fail(ctx.res, 401, 'auth');
  const a = (db.appointments || []).find((x) => x.id === ctx.params.id);
  if (!a) return fail(ctx.res, 404, 'not_found');
  if (a.aId !== u.id && a.bId !== u.id) return fail(ctx.res, 403, 'not_yours');
  if (a.status === 'done') return fail(ctx.res, 409, 'already_done');
  a.status = 'cancelled';
  a.cancelledBy = u.id;
  save();
  broadcastToUser(a.aId, 'appointment:update', { id: a.id });
  broadcastToUser(a.bId, 'appointment:update', { id: a.id });
  return json(ctx.res, 200, { ok: true });
});

// ---- reviews

add('GET', '/api/deals', async (ctx) => {
  const u = ctx.user;
  if (!u) return fail(ctx.res, 401, 'auth');
  const list = (db.proposals || [])
    .filter((d) => d.status === 'accepted' && (d.fromId === u.id || d.toId === u.id))
    .sort((a, b) => b.createdAt - a.createdAt);
  return json(ctx.res, 200, {
    ok: true,
    deals: list.map((d) => {
      const peerId = d.fromId === u.id ? d.toId : d.fromId;
      const peer = userById(peerId);
      const appts = (db.appointments || []).filter((a) => a.dealId === d.id);
      const done = appts.filter((a) => a.status === 'done').length;
      const next = appts.filter((a) => a.status === 'confirmed' && a.startAt > now()).sort((a, b) => a.startAt - b.startAt)[0] || null;
      return {
        id: d.id, skill: d.skill, skillId: d.skillId || '', sessions: d.sessions, minutes: d.minutes, mode: d.mode,
        status: d.status, createdAt: d.createdAt, done,
        needNext: done < d.sessions,
        pendingReviews: appts.filter((a) => a.status === 'done' && !(db.reviews || []).some((r) => r.appointmentId === a.id && r.fromId === u.id)).length,
        nextAt: next ? next.startAt : 0,
        peer: peer ? { id: peer.id, name: displayNameOf(peer), avatar: peer.avatar || '', hue: peer.hue } : null,
      };
    }),
  });
});

add('GET', '/api/deals/:id', async (ctx) => {
  const u = ctx.user;
  if (!u) return fail(ctx.res, 401, 'auth');
  const d = (db.proposals || []).find((x) => x.id === ctx.params.id);
  if (!d || (d.fromId !== u.id && d.toId !== u.id)) return fail(ctx.res, 404, 'not_found');
  const peerId = d.fromId === u.id ? d.toId : d.fromId;
  const peer = userById(peerId);
  const appts = (db.appointments || []).filter((a) => a.dealId === d.id).sort((a, b) => a.startAt - b.startAt);
  const done = appts.filter((a) => a.status === 'done').length;
  const myReview = (db.reviews || []).find((r) => r.dealId === d.id && r.fromId === u.id && !r.appointmentId) || null;
  const peerReview = (db.reviews || []).find((r) => r.dealId === d.id && r.fromId === peerId && !r.appointmentId) || null;
  return json(ctx.res, 200, {
    ok: true,
    deal: { id: d.id, skill: d.skill, skillId: d.skillId || '', sessions: d.sessions, minutes: d.minutes, mode: d.mode, giveBack: d.giveBack, giveBackSkillId: d.giveBackSkillId || '', cash: d.cash, note: d.note, status: d.status, createdAt: d.createdAt },
    peer: peer ? { id: peer.id, name: displayNameOf(peer), avatar: peer.avatar || '', hue: peer.hue, stars: starsOf(peer.id), reputation: repOf(peer) } : null,
    appointments: appts.map((a) => apptView(a, u.id)),
    progress: { done, total: d.sessions, needNext: done < d.sessions },
    sessionReviews: (db.reviews || []).filter((r) => r.dealId === d.id && r.appointmentId).map((r) => Object.assign(reviewSummary(r), { appointmentId: r.appointmentId, mine: r.fromId === u.id })),
    myReview: myReview ? reviewSummary(myReview) : null,
    peerReview: peerReview ? reviewSummary(peerReview) : null,
  });
});

add('GET', '/api/reviews', async (ctx) => {
  const userId = String(ctx.query.user || '');
  const u = userById(userId);
  if (!u) return fail(ctx.res, 404, 'not_found');
  return json(ctx.res, 200, { ok: true, stars: starsOf(u.id), reviews: reviewsOf(u.id).slice(0, 30).map(reviewSummary) });
});

add('POST', '/api/reviews', async (ctx) => {
  const u = ctx.user;
  if (!u) return fail(ctx.res, 401, 'auth');
  const st = accountState(u);
  if (st.banned) return fail(ctx.res, 403, 'banned');
  if (!st.canPost) return fail(ctx.res, 403, st.muted ? 'muted' : 'reputation_low');
  const dealId = String(ctx.body.dealId || '');
  const appointmentId = String(ctx.body.appointmentId || '');
  const stars = Number(ctx.body.stars);
  const text = String(ctx.body.text || '').trim().slice(0, 300);
  if (!(stars >= 0 && stars <= 5)) return fail(ctx.res, 400, 'bad_stars');
  const appt = appointmentId ? (db.appointments || []).find((a) => a.id === appointmentId) : null;
  if (appointmentId) {
    if (!appt || (appt.aId !== u.id && appt.bId !== u.id)) return fail(ctx.res, 403, 'not_your_deal');
    if (appt.status !== 'done') return fail(ctx.res, 409, 'lesson_not_done');
    if ((db.reviews || []).some((r) => r.appointmentId === appointmentId && r.fromId === u.id)) return fail(ctx.res, 409, 'already_reviewed');
  }
  const deal = (db.proposals || []).find((p) => p.id === dealId && p.status === 'accepted');
  if (!deal || (deal.fromId !== u.id && deal.toId !== u.id)) return fail(ctx.res, 403, 'not_your_deal');
  if (!appointmentId && (db.reviews || []).some((r) => r.dealId === dealId && r.fromId === u.id && !r.appointmentId)) return fail(ctx.res, 409, 'already_reviewed');
  const toId = deal.fromId === u.id ? deal.toId : deal.fromId;
  const target = userById(toId);
  const images = Array.isArray(ctx.body.images) ? ctx.body.images.filter((x) => /^\/uploads\//.test(String(x))).slice(0, 3) : [];
  let delta = REP_FOR_STARS[Math.round(stars)] || 0;
  if (target && isNewbie(target) && delta < 0 && reviewsOf(target.id).length <= 2) delta = 0;
  const item = { id: uid(10), dealId, appointmentId, fromId: u.id, toId, stars: Math.round(stars), text, images, delta, createdAt: now() };
  db.reviews.push(item);
  addReputation(target, delta, 'review:' + item.stars);
  if (ctx.body && ctx.body.share) {
    const starTxt = '\u2605'.repeat(item.stars) + '\u2606'.repeat(5 - item.stars);
    const post = {
      id: uid(5),
      authorId: u.id,
      title: starTxt + '  ' + (deal.skill || ''),
      body: (item.text || '') + (item.text ? '\n\n' : '') + '\u2014 ' + (target ? (target.handle || '') : ''),
      tag: 'review',
      images: images.slice(),
      likes: [],
      comments: [],
      createdAt: now(),
    };
    db.posts.push(post);
    sseBroadcast('post:new', { post: { id: post.id, authorId: post.authorId } });
  }
  save();
  broadcastToUser(toId, 'review:new', { id: item.id });
  return json(ctx.res, 200, { ok: true, review: reviewSummary(item), stars: starsOf(toId) });
});

// ---- edit / delete a review

function reviewDeltaOf(r) {
  return typeof r.delta === 'number' ? r.delta : (REP_FOR_STARS[r.stars] || 0);
}

add('PATCH', '/api/reviews/:id', async (ctx) => {
  const u = ctx.user;
  if (!u) return fail(ctx.res, 401, 'auth');
  const r = (db.reviews || []).find((x) => x.id === ctx.params.id);
  if (!r) return fail(ctx.res, 404, 'not_found');
  if (r.fromId !== u.id) return fail(ctx.res, 403, 'not_your_review');
  const stars = Number(ctx.body.stars);
  if (!(stars >= 0 && stars <= 5)) return fail(ctx.res, 400, 'bad_stars');
  const text = String(ctx.body.text || '').trim().slice(0, 300);
  const images = Array.isArray(ctx.body.images)
    ? ctx.body.images.filter((x) => /^\/uploads\//.test(String(x))).slice(0, 3)
    : (r.images || []);
  const before = reviewDeltaOf(r);
  r.stars = Math.round(stars);
  r.text = text;
  r.images = images;
  r.delta = REP_FOR_STARS[r.stars] || 0;
  r.editedAt = now();
  const target = userById(r.toId);
  const diff = r.delta - before;
  if (target && diff) addReputation(target, diff, 'review:edit');
  save();
  broadcastToUser(r.toId, 'review:new', { id: r.id });
  return json(ctx.res, 200, { ok: true, review: reviewSummary(r) });
});

add('DELETE', '/api/reviews/:id', async (ctx) => {
  const u = ctx.user;
  if (!u) return fail(ctx.res, 401, 'auth');
  const idx = (db.reviews || []).findIndex((x) => x.id === ctx.params.id);
  if (idx < 0) return fail(ctx.res, 404, 'not_found');
  const r = db.reviews[idx];
  if (r.fromId !== u.id) return fail(ctx.res, 403, 'not_your_review');
  db.reviews.splice(idx, 1);
  const target = userById(r.toId);
  const back = reviewDeltaOf(r);
  if (target && back) addReputation(target, -back, 'review:delete');
  save();
  broadcastToUser(r.toId, 'review:new', { id: '' });
  return json(ctx.res, 200, { ok: true });
});

// ---- reports

add('POST', '/api/reports', async (ctx) => {
  const u = ctx.user;
  if (!u) return fail(ctx.res, 401, 'auth');
  const st = accountState(u);
  if (st.banned) return fail(ctx.res, 403, 'banned');
  const targetType = String(ctx.body.targetType || '');
  const targetId = String(ctx.body.targetId || '');
  const reason = String(ctx.body.reason || '');
  const detail = String(ctx.body.detail || '').slice(0, 500);
  if (!['user', 'post', 'deal'].includes(targetType)) return fail(ctx.res, 400, 'bad_target');
  if (!REPORT_REASONS.includes(reason)) return fail(ctx.res, 400, 'bad_reason');
  if (targetType === 'user' && targetId === u.id) return fail(ctx.res, 400, 'self');
  const dup = (db.reports || []).some((r) => r.fromId === u.id && r.targetType === targetType && r.targetId === targetId && now() - r.createdAt < 12 * 3600000 && r.status === 'open');
  if (dup) return fail(ctx.res, 409, 'already_reported');
  const item = { id: uid(10), fromId: u.id, targetType, targetId, reason, detail, status: 'open', createdAt: now() };
  db.reports.push(item);
  save();
  return json(ctx.res, 200, { ok: true, report: item });
});


add('GET', '/api/friends', async (ctx) => {
  const u = ctx.user;
  if (!u) return fail(ctx.res, 401, 'auth');
  const friends = (u.friends || []).map((id) => userById(id)).filter(Boolean).map(friendSummary);
  const incoming = (db.friendReq || []).filter((r) => r.to === u.id)
    .map((r) => { const from = userById(r.from); return from ? Object.assign(friendSummary(from), { at: r.at }) : null; })
    .filter(Boolean);
  const outgoing = (db.friendReq || []).filter((r) => r.from === u.id).map((r) => r.to);
  return json(ctx.res, 200, { ok: true, friends, incoming, outgoing });
});

add('POST', '/api/friends/:id/request', async (ctx) => {
  const u = ctx.user;
  if (!u) return fail(ctx.res, 401, 'auth');
  const target = userById(ctx.params.id);
  if (!target) return fail(ctx.res, 404, 'not_found');
  if (target.id === u.id) return fail(ctx.res, 400, 'self');
  if (areFriends(u, target)) return fail(ctx.res, 409, 'already_friends');
  if (target.isDemo) {
    (u.friends || (u.friends = [])).push(target.id);
    (target.friends || (target.friends = [])).push(u.id);
    save();
    broadcastToUser(u.id, 'friend:update', {});
    return json(ctx.res, 200, { ok: true, relation: 'friend' });
  }
  if (findFriendReq(u.id, target.id)) return fail(ctx.res, 409, 'already_requested');
  const reverse = findFriendReq(target.id, u.id);
  if (reverse) {
    db.friendReq = db.friendReq.filter((r) => r !== reverse);
    (u.friends || (u.friends = [])).push(target.id);
    (target.friends || (target.friends = [])).push(u.id);
    save();
    broadcastToUser(target.id, 'friend:update', {});
    broadcastToUser(u.id, 'friend:update', {});
    return json(ctx.res, 200, { ok: true, relation: 'friend' });
  }
  db.friendReq.push({ from: u.id, to: target.id, at: now() });
  save();
  broadcastToUser(target.id, 'friend:update', {});
  broadcastToUser(u.id, 'friend:update', {});
  return json(ctx.res, 200, { ok: true, relation: 'outgoing' });
});

add('POST', '/api/friends/:id/respond', async (ctx) => {
  const u = ctx.user;
  if (!u) return fail(ctx.res, 401, 'auth');
  const from = userById(ctx.params.id);
  if (!from) return fail(ctx.res, 404, 'not_found');
  const req = findFriendReq(from.id, u.id);
  if (!req) return fail(ctx.res, 404, 'no_request');
  db.friendReq = db.friendReq.filter((r) => r !== req);
  if (ctx.body && ctx.body.accept) {
    (u.friends || (u.friends = [])).push(from.id);
    (from.friends || (from.friends = [])).push(u.id);
  }
  save();
  broadcastToUser(from.id, 'friend:update', {});
  broadcastToUser(u.id, 'friend:update', {});
  return json(ctx.res, 200, { ok: true, relation: ctx.body && ctx.body.accept ? 'friend' : 'none' });
});

add('DELETE', '/api/friends/:id', async (ctx) => {
  const u = ctx.user;
  if (!u) return fail(ctx.res, 401, 'auth');
  const target = userById(ctx.params.id);
  if (!target) return fail(ctx.res, 404, 'not_found');
  u.friends = (u.friends || []).filter((id) => id !== target.id);
  target.friends = (target.friends || []).filter((id) => id !== u.id);
  save();
  broadcastToUser(target.id, 'friend:update', {});
  broadcastToUser(u.id, 'friend:update', {});
  return json(ctx.res, 200, { ok: true, relation: 'none' });
});

add('GET', '/api/posts', async (ctx) => {
  const tag = ctx.query.tag || '';
  const mine = ctx.query.mine === '1';
  const onlyFriends = ctx.query.friends === '1';
  const authorId = ctx.query.user || '';
  let list = db.posts.slice().sort((a, b) => b.createdAt - a.createdAt);
  if (mine) {
    if (!ctx.user) return fail(ctx.res, 401, 'auth');
    list = list.filter((p) => p.authorId === ctx.user.id);
  }
  if (onlyFriends) {
    if (!ctx.user) return fail(ctx.res, 401, 'auth');
    const ids = new Set(ctx.user.friends || []);
    list = list.filter((p) => ids.has(p.authorId));
  }
  if (authorId) list = list.filter((p) => p.authorId === authorId);
  if (tag) list = list.filter((p) => p.tag === tag);
  const me = ctx.user ? ctx.user.id : null;
  return json(ctx.res, 200, {
    ok: true,
    posts: list.slice(0, 80).map((p) => {
      const author = userById(p.authorId);
      return {
        id: p.id,
        title: p.title,
        body: p.body,
        tag: p.tag,
        images: p.images || [],
        at: p.createdAt,
        author: author ? { id: author.id, name: author.handle || author.name, avatar: author.avatar || '', hue: author.hue } : { id: p.authorId, name: '?', hue: 0 },
        likes: p.likes.length,
        liked: me ? p.likes.includes(me) : false,
        comments: (p.comments || []).map((c) => {
          const cu = userById(c.uid);
          const mapOne = (x) => {
            const xu = userById(x.uid);
            return {
              id: x.id,
              text: x.text,
              at: x.at,
              fromId: x.uid,
              mine: !!(me && x.uid === me),
              canDelete: !!(me && (x.uid === me || p.authorId === me)),
              name: xu ? (xu.handle || xu.name) : '?',
              hue: xu ? xu.hue : 0,
            };
          };
          return Object.assign(mapOne(c), { replies: (c.replies || []).map(mapOne) });
        }),
      };
    }),
  });
});

add('POST', '/api/posts', async (ctx) => {
  if (!ctx.user) return fail(ctx.res, 401, 'auth');
  const postState = accountState(ctx.user);
  if (postState.banned) return fail(ctx.res, 403, 'banned');
  if (!postState.canPost) return fail(ctx.res, 403, postState.muted ? 'muted' : 'reputation_low');
  const title = clip(ctx.body.title, 80);
  const body = clip(ctx.body.body, CONFIG.maxPostLength || 4000);
  const tag = clip(ctx.body.tag, 20) || 'share';
  if (!title && !body) return fail(ctx.res, 400, 'empty');
  const images = Array.isArray(ctx.body.images)
    ? ctx.body.images.filter((x) => /^\/uploads\//.test(String(x))).slice(0, 3)
    : [];
  const post = {
    id: uid(5),
    authorId: ctx.user.id,
    title: title || body.slice(0, 40),
    body,
    tag,
    images,
    likes: [],
    comments: [],
    createdAt: now(),
  };
  db.posts.push(post);
  if (db.posts.length > 400) db.posts = db.posts.slice(-400);
  save();
  bumpDay(ctx.user, 'post');
  sseBroadcast('post:new', {
    id: post.id, title: post.title, tag: post.tag, at: post.createdAt,
    author: { id: ctx.user.id, name: ctx.user.handle || ('student-' + ctx.user.id.slice(0, 4)), hue: ctx.user.hue },
  });
  return json(ctx.res, 200, { ok: true, id: post.id });
});

add('DELETE', '/api/posts/:id', async (ctx) => {
  const u = ctx.user;
  if (!u) return fail(ctx.res, 401, 'auth');
  const idx = db.posts.findIndex((x) => x.id === ctx.params.id);
  if (idx < 0) return fail(ctx.res, 404, 'not_found');
  if (db.posts[idx].authorId !== u.id) return fail(ctx.res, 403, 'forbidden');
  db.posts.splice(idx, 1);
  save();
  sseBroadcast('post:delete', { id: ctx.params.id });
  return json(ctx.res, 200, { ok: true });
});

add('POST', '/api/posts/:id/like', async (ctx) => {
  if (!ctx.user) return fail(ctx.res, 401, 'auth');
  const p = db.posts.find((x) => x.id === ctx.params.id);
  if (!p) return fail(ctx.res, 404, 'not_found');
  const i = p.likes.indexOf(ctx.user.id);
  if (i >= 0) p.likes.splice(i, 1); else p.likes.push(ctx.user.id);
  save();
  sseBroadcast('post:like', { id: p.id, likes: p.likes.length });
  return json(ctx.res, 200, { ok: true, likes: p.likes.length, liked: i < 0 });
});

add('POST', '/api/posts/:id/comment', async (ctx) => {
  if (!ctx.user) return fail(ctx.res, 401, 'auth');
  const cst = accountState(ctx.user);
  if (cst.banned) return fail(ctx.res, 403, 'banned');
  if (!cst.canPost) return fail(ctx.res, 403, cst.muted ? 'muted' : 'reputation_low');
  const p = db.posts.find((x) => x.id === ctx.params.id);
  if (!p) return fail(ctx.res, 404, 'not_found');
  const text = clip(ctx.body.text, 500);
  if (!text) return fail(ctx.res, 400, 'empty');
  const parentId = String(ctx.body.parentId || '');
  const parent = parentId ? (p.comments || []).find((c) => c.id === parentId) : null;
  if (parentId && !parent) return fail(ctx.res, 404, 'not_found');
  const c = { id: uid(5), uid: ctx.user.id, text, at: now() };
  if (parent) {
    parent.replies = parent.replies || [];
    parent.replies.push(c);
  } else {
    p.comments.push(c);
  }
  save();
  sseBroadcast('post:comment', { id: p.id, comment: { text, at: c.at } });
  return json(ctx.res, 200, { ok: true, comment: { id: c.id, parentId: parent ? parent.id : '' } });
});

add('DELETE', '/api/posts/:id/comment/:commentId', async (ctx) => {
  const u = ctx.user;
  if (!u) return fail(ctx.res, 401, 'auth');
  const p = db.posts.find((x) => x.id === ctx.params.id);
  if (!p) return fail(ctx.res, 404, 'not_found');
  const cid = ctx.params.commentId;
  const mayDelete = (c) => c.uid === u.id || p.authorId === u.id || adminOk(ctx);
  let removed = false;
  const top = p.comments.findIndex((c) => c.id === cid);
  if (top >= 0) {
    if (!mayDelete(p.comments[top])) return fail(ctx.res, 403, 'forbidden');
    p.comments.splice(top, 1);
    removed = true;
  } else {
    for (const c of p.comments) {
      const ri = (c.replies || []).findIndex((r) => r.id === cid);
      if (ri >= 0) {
        if (!mayDelete(c.replies[ri])) return fail(ctx.res, 403, 'forbidden');
        c.replies.splice(ri, 1);
        removed = true;
        break;
      }
    }
  }
  if (!removed) return fail(ctx.res, 404, 'not_found');
  save();
  sseBroadcast('post:comment', { id: p.id });
  return json(ctx.res, 200, { ok: true });
});

// ---- wall / stats

add('GET', '/api/wall', async (ctx) => {
  const me = ctx.user;
  const users = db.users.filter((u) => !u.isDemo);
  const displayName = (u) => (u ? (u.handle || ('student-' + u.id.slice(0, 4))) : '?');
  const counts = {};
  for (const q of QUESTS) counts[q.id] = 0;
  for (const u of users) {
    const q = questState(u);
    for (const k of Object.keys(counts)) if (q[k]) counts[k]++;
  }
  const tagCount = {};
  for (const p of db.posts) tagCount[p.tag] = (tagCount[p.tag] || 0) + 1;
  const catCount = {};
  for (const u of users) for (const t of u.teach || []) catCount[t.cat] = (catCount[t.cat] || 0) + 1;
  const wantCount = {};
  for (const u of users) for (const t of u.learn || []) wantCount[t.cat] = (wantCount[t.cat] || 0) + 1;

  const deals = db.proposals
    .filter((p) => p.status === 'accepted')
    .sort((a, b) => (b.respondedAt || b.createdAt) - (a.respondedAt || a.createdAt))
    .slice(0, 6)
    .map((p) => ({
      skill: p.skill,
      at: p.respondedAt || p.createdAt,
      teacher: displayName(userById(p.toId)),
      learner: displayName(userById(p.fromId)),
      sessions: p.sessions,
      minutes: p.minutes,
      cash: p.cash || 0,
    }));

  const recentPosts = db.posts.slice(-8).reverse().map((p) => {
    const a = userById(p.authorId);
    return {
      id: p.id,
      title: p.title,
      tag: p.tag,
      at: p.createdAt,
      author: displayName(a),
      hue: a ? a.hue : 0,
      avatar: a ? (a.avatar || '') : '',
      image: (p.images || [])[0] || '',
    };
  });

  const pendingList = db.proposals
    .filter((p) => p.status === 'pending')
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, 5)
    .map((p) => ({
      skill: p.skill,
      at: p.createdAt,
      from: displayName(userById(p.fromId)),
      to: displayName(userById(p.toId)),
    }));

  return json(ctx.res, 200, {
    ok: true,
    total: users.length,
    online: presenceCount(),
    counts,
    quests: QUESTS,
    totalQuests: users.length * QUESTS.length,
    doneQuests: Object.values(counts).reduce((a, b) => a + b, 0),
    recentUsers: users.slice(-8).reverse().map((u) => ({
      id: u.id, name: displayName(u), hue: u.hue, avatar: u.avatar || '', at: u.createdAt,
      teach: (u.teach || [])[0] ? u.teach[0].name : '',
      teachId: (u.teach || [])[0] ? (u.teach[0].skillId || '') : '',
    })),
    recentPosts,
    recentMsgs: Object.values(db.pairs).flatMap((p) => p.msgs.map((m) => ({ ...m, pairId: p.id })))
      .sort((a, b) => b.at - a.at).slice(0, 10)
      .map((m) => {
        const u = userById(m.from);
        return { text: m.text.slice(0, 160), at: m.at, name: displayName(u), hue: u ? u.hue : 0, avatar: u ? (u.avatar || '') : '' };
      }),
    recentDeals: deals,
    pendingList,
    roster: users.slice(-24).map((u) => ({ name: displayName(u), hue: u.hue, avatar: u.avatar || '', online: userOnline(u) })),
    catCount,
    wantCount,
    tagCount,
    accepted: db.proposals.filter((p) => p.status === 'accepted').length,
    pending: db.proposals.filter((p) => p.status === 'pending').length,
    posts: db.posts.length,
    messages: Object.values(db.pairs).reduce((n, p) => n + p.msgs.length, 0),
    myQuests: me ? questState(me) : null,
  });
});

// ---- disputes

add('POST', '/api/disputes', async (ctx) => {
  if (!ctx.user) return fail(ctx.res, 401, 'auth');
  const text = clip(ctx.body.text, 800);
  if (!text) return fail(ctx.res, 400, 'empty');
  const d = { id: uid(5), fromId: ctx.user.id, againstId: clip(ctx.body.againstId, 40), text, status: 'open', note: '', createdAt: now() };
  db.disputes.push(d);
  save();
  return json(ctx.res, 200, { ok: true, id: d.id });
});

// ---- admin

function adminOk(ctx) {
  return ctx.query.key === CONFIG.adminKey;
}

add('GET', '/api/admin/overview', async (ctx) => {
  if (!adminOk(ctx)) return fail(ctx.res, 403, 'forbidden');
  return json(ctx.res, 200, {
    ok: true,
    users: db.users.filter((u) => !u.isDemo || (ctx.admin && ctx.query.demo === '1')).map((u) => ({
      id: u.id, name: u.name, nameEn: u.nameEn || romanize(u.name), handle: u.handle || '', avatar: u.avatar || '', sid: u.sid, createdAt: u.createdAt,
      teach: u.teach.length, learn: u.learn.length, avail: u.avail.length, online: isOnline(u.id),
      reputation: repOf(u), banned: (u.bannedUntil || 0) > now(), muted: (u.mutedUntil || 0) > now(), newbie: isNewbie(u),
    })),
    blocks: (db.blocks || []).filter((b) => b.until > now()),
    disputes: db.disputes.slice().sort((a, b) => b.createdAt - a.createdAt),
    posts: db.posts.length,
    proposals: db.proposals.length,
    messages: Object.values(db.pairs).reduce((n, p) => n + p.msgs.length, 0),
  });
});

add('POST', '/api/admin/user/:id/punish', async (ctx) => {
  if (!adminOk(ctx)) return fail(ctx.res, 403, 'forbidden');
  const u = userById(ctx.params.id);
  if (!u) return fail(ctx.res, 404, 'not_found');
  const action = String((ctx.body || {}).action || '');
  const days = Math.max(1, Math.min(365, Number((ctx.body || {}).days) || 7));
  if (action === 'ban') { u.bannedUntil = now() + days * 86400000; addBlock(u, u.bannedUntil, 'ban'); }
  else if (action === 'unban') { u.bannedUntil = 0; clearBlock(u); }
  else if (action === 'mute') u.mutedUntil = now() + days * 86400000;
  else if (action === 'unmute') u.mutedUntil = 0;
  else if (action === 'rep') {
    const delta = Number((ctx.body || {}).delta);
    if (!delta || Math.abs(delta) > 100) return fail(ctx.res, 400, 'bad_delta');
    addReputation(u, delta, String((ctx.body || {}).reason || 'staff'));
  } else return fail(ctx.res, 400, 'bad_action');
  save();
  broadcastToUser(u.id, 'mod:update', {});
  return json(ctx.res, 200, {
    ok: true,
    user: { id: u.id, name: u.name, reputation: repOf(u), banned: (u.bannedUntil || 0) > now(), muted: (u.mutedUntil || 0) > now() },
  });
});

add('POST', '/api/admin/dispute/:id', async (ctx) => {
  if (!adminOk(ctx)) return fail(ctx.res, 403, 'forbidden');
  const d = db.disputes.find((x) => x.id === ctx.params.id);
  if (!d) return fail(ctx.res, 404, 'not_found');
  d.status = ctx.body.status === 'resolved' ? 'resolved' : 'open';
  d.note = clip(ctx.body.note, 500);
  save();
  return json(ctx.res, 200, { ok: true });
});

add('GET', '/api/admin/reports', async (ctx) => {
  if (!adminOk(ctx)) return fail(ctx.res, 403, 'forbidden');
  const list = (db.reports || []).slice().sort((a, b) => b.createdAt - a.createdAt);
  return json(ctx.res, 200, {
    ok: true,
    reports: list.map((r) => {
      const from = userById(r.fromId);
      const targetUser = r.targetType === 'user' ? userById(r.targetId) : null;
      const post = r.targetType === 'post' ? (db.posts || []).find((p) => p.id === r.targetId) : null;
      return {
        id: r.id, fromId: r.fromId, targetType: r.targetType, targetId: r.targetId,
        reason: r.reason, detail: r.detail || '', status: r.status, createdAt: r.createdAt,
        from: from ? { id: from.id, name: from.handle || ('student-' + from.id.slice(0, 4)) } : null,
        target: targetUser ? { id: targetUser.id, name: targetUser.handle || ('student-' + targetUser.id.slice(0, 4)), reputation: repOf(targetUser), stars: starsOf(targetUser.id) } : null,
        post: post ? { id: post.id, title: post.title, authorId: post.authorId } : null,
      };
    }),
  });
});

add('POST', '/api/admin/reports/:id/resolve', async (ctx) => {
  if (!adminOk(ctx)) return fail(ctx.res, 403, 'forbidden');
  const r = (db.reports || []).find((x) => x.id === ctx.params.id);
  if (!r) return fail(ctx.res, 404, 'not_found');
  if (r.status !== 'open') return fail(ctx.res, 409, 'already_handled');
  const action = ctx.body.action === 'uphold' ? 'uphold' : 'dismiss';
  r.status = action;
  r.note = clip(ctx.body.note, 300);
  r.resolvedAt = now();
  if (action === 'uphold') {
    if (r.targetType === 'user') {
      const t = userById(r.targetId);
      if (t) addReputation(t, -(Math.abs(Number(ctx.body.penalty)) || 10), 'report:' + r.reason);
    } else if (r.targetType === 'post') {
      db.posts = (db.posts || []).filter((p) => p.id !== r.targetId);
      sseBroadcast('post:delete', { id: r.targetId });
    } else if (r.targetType === 'deal') {
      const d = (db.proposals || []).find((p) => p.id === r.targetId);
      if (d) { d.status = 'terminated'; d.endRequestBy = 'staff'; }
    }
  }
  save();
  return json(ctx.res, 200, { ok: true, status: r.status });
});

add('POST', '/api/admin/block/remove', async (ctx) => {
  if (!adminOk(ctx)) return fail(ctx.res, 403, 'forbidden');
  const sid = String((ctx.body || {}).sid || '');
  db.blocks = (db.blocks || []).filter((b) => b.sid !== sid);
  save();
  return json(ctx.res, 200, { ok: true });
});

add('POST', '/api/admin/reset', async (ctx) => {
  if (!adminOk(ctx)) return fail(ctx.res, 403, 'forbidden');
  db = defaultDb();
  save();
  sseBroadcast('reset', {});
  return json(ctx.res, 200, { ok: true });
});

// 删除单个账号（工作人员用；测试数据清理也靠它）
function deleteAccount(id) {
  const user = userById(id);
  if (!user) return false;
  // remove uploads referenced by this user
  const files = new Set();
  const addFile = (url) => {
    if (url && String(url).startsWith('/uploads/')) files.add(path.join(UPLOAD_DIR, path.basename(String(url))));
  };
  addFile(user.avatar);
  for (const t of user.teach || []) for (const img of t.images || []) addFile(img);
  for (const post of db.posts || []) if (post.authorId === id) for (const img of post.images || []) addFile(img);
  for (const f of files) { try { fs.unlinkSync(f); } catch (_) {} }

  const bot = (db.users || []).find((u) => u.isDemo && u.demoOwner === id);
  const ids = [id, ...(bot ? [bot.id] : [])];
  db.users = db.users.filter((u) => !ids.includes(u.id));
  for (const token of Object.keys(db.sessions)) if (ids.includes(db.sessions[token].uid)) delete db.sessions[token];
  db.posts = (db.posts || []).filter((p) => !ids.includes(p.authorId));
  db.proposals = (db.proposals || []).filter((p) => !ids.includes(p.fromId) && !ids.includes(p.toId));
  db.reviews = (db.reviews || []).filter((r) => !ids.includes(r.fromId) && !ids.includes(r.toId));
  db.reports = (db.reports || []).filter((r) => !ids.includes(r.fromId) && !(r.targetType === 'user' && ids.includes(r.targetId)));
  db.appointments = (db.appointments || []).filter((a) => !ids.includes(a.aId) && !ids.includes(a.bId));
  db.friendReq = (db.friendReq || []).filter((r) => !ids.includes(r.from) && !ids.includes(r.to));
  for (const key of Object.keys(db.pairs)) if (key.split('|').some((x) => ids.includes(x))) delete db.pairs[key];
  for (const other of db.users) other.friends = (other.friends || []).filter((fid) => !ids.includes(fid));
  save();
  return true;
}

add('POST', '/api/account/delete', async (ctx) => {
  const u = ctx.user;
  if (!u) return fail(ctx.res, 401, 'auth');
  const confirm = String((ctx.body || {}).confirm || '').trim();
  if (!u.handle || confirm.toLowerCase() !== u.handle.toLowerCase()) return fail(ctx.res, 400, 'confirm_mismatch');
  const id = u.id;
  deleteAccount(id);
  ctx.res.setHeader('Set-Cookie', 'wex_token=; Path=/; HttpOnly; Max-Age=0');
  return json(ctx.res, 200, { ok: true, deleted: id });
});

add('POST', '/api/admin/user/delete', async (ctx) => {
  if (!adminOk(ctx)) return fail(ctx.res, 403, 'forbidden');
  const id = String((ctx.body || {}).id || '');
  const idx = db.users.findIndex((u) => u.id === id);
  if (idx < 0) return fail(ctx.res, 404, 'not_found');
  const bot = (db.users || []).find((u) => u.isDemo && u.demoOwner === id);
  if (bot) db.users.splice(db.users.indexOf(bot), 1);
  db.users.splice(idx, 1);
  for (const token of Object.keys(db.sessions)) if (db.sessions[token].uid === id) delete db.sessions[token];
  db.posts = db.posts.filter((p) => p.authorId !== id);
  for (const key of Object.keys(db.pairs)) {
    if (key.split('|').includes(id)) delete db.pairs[key];
  }
  db.proposals = db.proposals.filter((p) => p.fromId !== id && p.toId !== id);
  db.friendReq = (db.friendReq || []).filter((r) => r.from !== id && r.to !== id);
  db.reports = (db.reports || []).filter((r) => r.fromId !== id && r.targetId !== id);
  db.reviews = (db.reviews || []).filter((r) => r.fromId !== id && r.toId !== id);
  db.appointments = (db.appointments || []).filter((a) => a.aId !== id && a.bId !== id);
  for (const other of db.users) {
    if (Array.isArray(other.friends)) other.friends = other.friends.filter((fid) => fid !== id);
  }
  save();
  return json(ctx.res, 200, { ok: true });
});

// ---- SSE endpoint

add('GET', '/api/events', async (ctx) => {
  const res = ctx.res;
  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  res.write('retry: 3000\n\n');
  const entry = { res, uid: ctx.user ? ctx.user.id : null };
  sseClients.add(entry);
  sseSend(res, 'hello', { online: presenceCount(), total: db.users.filter((u) => !u.isDemo).length, uid: entry.uid });
  if (entry.uid) sseBroadcast('presence', { online: presenceCount(), total: db.users.filter((u) => !u.isDemo).length });
  const cleanup = () => {
    sseClients.delete(entry);
    if (entry.uid) sseBroadcast('presence', { online: presenceCount(), total: db.users.filter((u) => !u.isDemo).length });
  };
  ctx.req.on('close', cleanup);
  ctx.req.on('aborted', cleanup);
});

// ---------------------------------------------------------------- static

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

let ERROR_PAGE = null;
let ERROR_MTIME = 0;
function errorPage() {
  const file = path.join(PUBLIC_DIR, 'error.html');
  try {
    const mtime = fs.statSync(file).mtimeMs;
    if (!ERROR_PAGE || mtime !== ERROR_MTIME) {
      ERROR_PAGE = fs.readFileSync(file);
      ERROR_MTIME = mtime;
    }
  } catch (_) {
    ERROR_PAGE = Buffer.from('Error', 'utf8');
  }
  return ERROR_PAGE;
}
function serveError(res, code) {
  const body = errorPage();
  res.writeHead(code, {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-cache',
    'Content-Length': body.length,
  });
  res.end(body);
}

function serveStatic(req, res, pathname) {
  let rel = decodeURIComponent(pathname);
  const SPA_ROUTES = new Set(['/discover', '/inbox', '/friends', '/lessons', '/square', '/me', '/rules']);
  if (!isWallPort(req) && SPA_ROUTES.has(rel)) rel = '/index.html';
  if (rel === '/' || rel === '') rel = isWallPort(req) ? '/wall.html' : '/index.html';
  if (rel === '/wall') rel = '/wall.html';
  if (rel === '/favicon.ico') { res.writeHead(204); res.end(); return; }
  if (rel.startsWith('/uploads/')) {
    const name = path.basename(rel);
    const file = path.join(UPLOAD_DIR, name);
    fs.stat(file, (err, st) => {
      if (err || !st.isFile()) { res.writeHead(404); res.end(); return; }
      const ext = path.extname(file).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': 'max-age=86400', 'Content-Length': st.size });
      fs.createReadStream(file).pipe(res);
    });
    return;
  }
  const file = path.join(PUBLIC_DIR, path.normalize(rel).replace(/^([/\\])+/, ''));
  if (!file.startsWith(PUBLIC_DIR)) {
    res.writeHead(403); res.end('forbidden'); return;
  }
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) {
      serveError(res, 404);
      return;
    }
    const ext = path.extname(file).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Cache-Control': 'no-cache',
      'Content-Length': st.size,
      'X-Content-Type-Options': 'nosniff',
    });
    fs.createReadStream(file).pipe(res);
  });
}

// ---------------------------------------------------------------- server

const server = http.createServer(handleRequest);
const wallServer = http.createServer(handleRequest);

const WALL_KEY = () => String(CONFIG.wallKey || CONFIG.adminKey || '');

function wallCookieOk(req) {
  const c = parseCookies(req);
  return c.wex_wall && c.wex_wall === WALL_KEY();
}

function wallGateHtml() {
  return `<!DOCTYPE html><html lang="zh"><head><meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>WeExchange · 大屏访问口令</title>
<style>
  body{margin:0;min-height:100dvh;display:grid;place-items:center;background:#14110e;color:#f7f2e8;font-family:Segoe UI,PingFang SC,Microsoft YaHei,sans-serif}
  form{background:#1f1b17;border:1px solid #302a23;border-radius:18px;padding:26px;width:min(86vw,340px);text-align:center}
  h1{font-size:18px;margin:0 0 6px}
  p{color:#a89c8b;font-size:12.5px;margin:0 0 16px}
  input{width:100%;box-sizing:border-box;padding:11px 12px;border-radius:11px;border:1px solid #302a23;background:#14110e;color:#f7f2e8;outline:none}
  button{margin-top:12px;width:100%;padding:11px;border-radius:11px;border:0;background:#e0573b;color:#fff;font-weight:800}
</style></head><body>
<form method="get" action="/">
  <h1>WeExchange 大屏</h1>
  <p>输入访问口令（仅老师）</p>
  <input name="k" type="password" autofocus placeholder="口令" />
  <button type="submit">进入大屏</button>
</form>
</body></html>`;
}

function isWallPort(req) {
  return !!CONFIG.wallPort && Number(req.socket.localPort) === Number(CONFIG.wallPort);
}

async function handleRequest(req, res) {
  const started = Date.now();
  const url = new URL(req.url, 'http://localhost');
  const pathname = url.pathname;

  res.on('finish', () => {
    if (pathname.startsWith('/api/')) {
      const ms = Date.now() - started;
      if (ms > 400 || res.statusCode >= 400) console.log(`[api] ${req.method} ${pathname} ${res.statusCode} ${ms}ms`);
    }
  });

  // Projector wall requires the access key (URL ?k=... or cookie wex_wall)
  if (isWallPort(req)) {
    const search = new URL(req.url, 'http://x');
    const key = search.searchParams.get('k');
    if (key === WALL_KEY()) {
      res.setHeader('Set-Cookie', `wex_wall=${encodeURIComponent(WALL_KEY())}; Path=/; HttpOnly; SameSite=Lax; Max-Age=2592000`);
    } else if (!wallCookieOk(req)) {
      const isAsset = /^\/(style\.css|wall\.js|logo\.svg|favicon\.svg|vendor\/)/.test(pathname);
      if (!isAsset) {
        res.writeHead(401, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
        res.end(wallGateHtml());
        return;
      }
    }
  }

  if (pathname.startsWith('/api/')) {
    let body = {};
    if (req.method === 'POST' || req.method === 'PUT' || req.method === 'PATCH') {
      try { body = await readBody(req, pathname === '/api/upload' ? 8 * 1024 * 1024 : 256 * 1024); } catch (e) { return fail(res, 400, e.message); }
    }
    const route = routes.find((r) => r.method === req.method && r.re.test(pathname));
    if (!route) return fail(res, 404, 'no_route');
    const m = pathname.match(route.re);
    const params = {};
    route.keys.forEach((k, i) => { params[k] = decodeURIComponent(m[i + 1]); });
    const ctx = { req, res, params, query: Object.fromEntries(url.searchParams), body, ...sessionUser(req) };
    try {
      await route.handler(ctx);
    } catch (e) {
      console.error('[api error]', req.method, pathname, e);
      if (!res.headersSent) fail(res, 500, 'server_error');
      else res.end();
    }
    return;
  }

  if (pathname === '/__wex_probe') {
    res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('wex-ok');
    return;
  }

  // 大屏只在大屏端口开放，学生端拿不到
  if ((pathname === '/wall' || pathname === '/wall.html') && !isWallPort(req)) {
    serveError(res, 404);
    return;
  }

  serveStatic(req, res, pathname);
}

function lanHosts() {
  const out = [];
  for (const [name, list] of Object.entries(os.networkInterfaces())) {
    for (const a of list || []) {
      if (a.family === 'IPv4' && !a.internal) out.push({ name, ip: a.address });
    }
  }
  return out;
}

const urlFor = (ip, port) => `http://${ip}${port === 80 ? '' : ':' + port}`;

let ACTUAL_PORT = Number(CONFIG.port) || 80;

function banner(port) {
  ACTUAL_PORT = port;
  console.log('');
  console.log('  WeExchange 在线');
  console.log('  --------------------------------------------');
  for (const h of lanHosts()) console.log(`  ${h.name.padEnd(12)} ${urlFor(h.ip, port)}`);
  console.log(`  本机               ${urlFor('127.0.0.1', port)}`);
  if (CONFIG.wallPort) {
    console.log(`  大屏（局域网+口令）http://${(lanHosts()[0] || { ip: '127.0.0.1' }).ip}:${CONFIG.wallPort}/?k=${encodeURIComponent(CONFIG.wallKey || '')}`);
  }
  console.log('  --------------------------------------------');
  console.log(`  已注册 ${db.users.length} 人｜数据文件 ${DB_FILE}`);
  console.log('');
  try {
    const first = lanHosts()[0];
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(path.join(DATA_DIR, 'runtime.json'), JSON.stringify({
      port,
      url: first ? urlFor(first.ip, port) : urlFor('127.0.0.1', port),
      host: first ? first.ip : '127.0.0.1',
      wallUrl: CONFIG.wallPort ? `http://${(lanHosts()[0] || { ip: '127.0.0.1' }).ip}:${CONFIG.wallPort}/?k=${encodeURIComponent(CONFIG.wallKey || '')}` : '',
      at: Date.now(),
    }, null, 2), 'utf8');
  } catch (_) {}
}

// 绑定成功不代表端口真是我们的：Windows 上 SO_REUSEADDR 会让两个进程绑同一端口，
// 或者是 http.sys 提前占着。起服务后自己访问一个探针确认一下。
function selfCheck(port, cb) {
  const req = http.get({ host: '127.0.0.1', port, path: '/__wex_probe', timeout: 1500 }, (res) => {
    let body = '';
    res.on('data', (c) => { body += c; });
    res.on('end', () => cb(body === 'wex-ok'));
  });
  req.on('error', () => cb(false));
  req.on('timeout', () => { req.destroy(); cb(false); });
}

function startServer(port, fallbackPort) {
  server.removeAllListeners('error');
  server.once('error', (e) => {
    if (e.code === 'EADDRINUSE' && fallbackPort) {
      console.warn(`\n  [warn] 端口 ${port} 被占用，自动改用 ${fallbackPort}`);
      startServer(fallbackPort, null);
      return;
    }
    console.error('\n  启动失败：', e.message);
    process.exit(1);
  });
  server.listen(port, CONFIG.host, () => {
    selfCheck(port, (ok) => {
      if (ok) { banner(port); return; }
      if (!fallbackPort) {
        console.error(`\n  [error] 端口 ${port} 上没有响应到 WeExchange（可能被别的服务占着）。`);
        process.exit(1);
        return;
      }
      console.warn(`\n  [warn] 端口 ${port} 上跑的不是 WeExchange，自动改用 ${fallbackPort}`);
      server.close(() => startServer(fallbackPort, null));
    });
  });
}

startServer(ACTUAL_PORT, Number(CONFIG.fallbackPort) || 8080);

// 每 60 秒扫一次：课程前 30 分钟 / 前 5 分钟提醒
setInterval(() => {
  const t = now();
  let changed = false;
  for (const a of db.appointments || []) {
    if (a.status !== 'confirmed') continue;
    if (a.startAt + a.minutes * 60000 <= t) {
      a.status = 'done';
      changed = true;
      broadcastToUser(a.aId, 'lesson:done', { id: a.id, dealId: a.dealId || '' });
      broadcastToUser(a.bId, 'lesson:done', { id: a.id, dealId: a.dealId || '' });
      continue;
    }
    const ms = a.startAt - t;
    if (ms <= 0) continue;
    const fire = (flag, minutes) => {
      if (a[flag] || ms > minutes * 60000) return;
      a[flag] = true;
      changed = true;
      const payload = { id: a.id, minutes, place: a.place || '', startAt: a.startAt, dealId: a.dealId || '' };
      broadcastToUser(a.aId, 'lesson:soon', payload);
      broadcastToUser(a.bId, 'lesson:soon', payload);
    };
    if (ms <= 5 * 60000) fire('reminded5', 5);
    else if (ms <= 30 * 60000) fire('reminded30', 30);
  }
  if (changed) save();
}, 60000).unref?.();

// 大屏单独一个端口，默认只绑本机（127.0.0.1），学生扫不到也点不进去
function startWall() {
  if (!CONFIG.wallPort) return;
  wallServer.once('error', (e) => {
    console.warn(`\n  [warn] 大屏端口 ${CONFIG.wallPort} 启动失败：${e.message}（学生端不受影响）`);
  });
  wallServer.listen(Number(CONFIG.wallPort), CONFIG.wallHost || '127.0.0.1', () => {
    console.log(`  大屏已就绪：http://${CONFIG.wallHost || '127.0.0.1'}:${CONFIG.wallPort}\n`);
  });
}
startWall();

process.on('SIGINT', () => {
  console.log('\n正在保存数据…');
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(DB_FILE + '.tmp', JSON.stringify(db), 'utf8');
    fs.renameSync(DB_FILE + '.tmp', DB_FILE);
  } catch (_) {}
  process.exit(0);
});
