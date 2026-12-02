# WeExchange

**A self-hosted skill-exchange board for a classroom — trade skills, not money.**

[![Node](https://img.shields.io/badge/node-%E2%89%A518-3c873a?logo=node.js&logoColor=white)](#quick-start)
[![Dependencies](https://img.shields.io/badge/dependencies-1%20optional-blue)](#quick-start)
[![License](https://img.shields.io/badge/license-MIT-black)](LICENSE)
[![PRs](https://img.shields.io/badge/PRs-welcome-brightgreen)](#contributing)

WeExchange lets students list what they can teach and what they want to learn, match with
each other, book sessions from a shared timetable, and build a reputation through peer
reviews. It runs on one laptop on a local network with no cloud account, no database server
and no platform fee — the exchange itself is the currency.

Built for a ~40-person university class, but nothing about it is course-specific: any group
that wants to swap skills can run it.

![Discover](docs/screenshots/discover.png)

---

## Features

**Matching & profiles**
- Discover feed filtered by skill, weekday, time block and online status
- Profiles with teach/learn lists, 5 proficiency levels and per-level descriptions
- Optional proof (links, notes, up to 3 images per skill)
- Proposals are built from the other side's actual teach list (no free-text skills), with an optional cash top-up for uneven swaps

**Availability & booking**
- 7 × 13-class-period timetable with mouse drag / touch long-press multi-select
- Quick presets (pick a day, pick morning/afternoon/evening) and a saved-vs-editing summary
- One active session per exchange, reminders at 30 and 5 minutes, auto-complete when the slot ends
- Booking form accepts any counterpart, friend or not; the guided tour walks chat → proposal → booking → finishing the lesson → review

**Reviews & reputation**
- Star ratings per session with text, emoji and optional photos
- Reviews can be edited or deleted by their author; reputation follows the change
- Reputation starts at 90, caps at 120; low scores trigger warnings, mutes and bans
- Report flow with a staff queue, penalties and a blocklist that survives account deletion

**Social layer**
- Square with posts, responsive image grids, emoji, threaded comments (reply/delete), likes; "friends only" filter
- Friends, direct messages and proposal threads; the inbox separates friends from people you have not added yet, shows handles only, and clears unread dots per conversation
- Daily quests and a newcomer task checklist with reputation rewards

**Operations**
- Separate big-screen wall (own port + access key) with QR join code and live stats
- Staff panel: user management, report handling, ban list management
- Bilingual UI (English / 简体中文), day & night themes, mobile-first layout
- Per-section URLs (`/discover`, `/friends`, `/lessons`, `/square`, `/me`) that survive refresh

| Wall | Dark mode |
|---|---|
| ![Wall](docs/screenshots/wall.png) | ![Dark](docs/screenshots/discover-dark.png) |

| Lessons | Mobile |
|---|---|
| ![Lessons](docs/screenshots/lessons.png) | ![Mobile](docs/screenshots/mobile-discover.png) |

> Screenshots come from an isolated demo instance seeded with fake accounts (`avalearns`,
> `noahcodes`, `miafilm`); no real user data is included in this repository.

---

## Quick start

Requires **Node.js 18+** (uses the built-in `http`, `crypto` and `fetch`).

```bash
git clone https://github.com/markywy/WeExchange.git
cd WeExchange

# 1. create your own config (the real one is git-ignored)
cp config.example.json config.json          # Windows: Copy-Item config.example.json config.json

# 2. edit config.json and set adminKey / wallKey to your own values

# 3. optional: nicer Chinese → pinyin names in the English UI
npm install

# 4. run
node server.js
```

Then open the printed address (default `http://localhost`, or `http://<your-lan-ip>`).
The big screen lives on a second port: `http://<your-lan-ip>:8090/?k=<wallKey>`.

There is no build step. Static files are served straight from `public/`.

---

## Configuration

`config.json` (start from `config.example.json`):

| Key | Default | Meaning |
|---|---|---|
| `port` | `80` | Main student-facing port |
| `fallbackPort` | `8080` | Used automatically if `port` is busy |
| `wallPort` | `8090` | Big-screen port |
| `wallHost` | `0.0.0.0` | Set to `127.0.0.1` to keep the wall local only |
| `host` | `0.0.0.0` | Bind address |
| `title` | `WeExchange` | Shown in the UI |
| `adminKey` | — | Staff panel passphrase (**change it**) |
| `wallKey` | — | Big-screen access key (**change it**) |
| `sidPattern` | `^202\d{3}[1-4]\d{4}$` | Accepted student-ID shape |
| `sidExample` | `20220112345` | Placeholder shown in the form |
| `unitPricePerHour` | `30` | Base value for an hour of teaching |
| `maxTopUpPerHour` | `60` | Hard cap for cash top-up |
| `maxUsers` | `200` | Registration limit |
| `sessionHours` | `12` | Login session lifetime |
| `maxMessageLength` | `800` | Chat message limit |
| `maxPostLength` | `4000` | Post body limit |

Adjust `sidPattern` if your institution's student IDs look different.

---

## How it works

- **Zero-framework server** — one `server.js` on Node's built-in `http`; routes are a small
  table, responses are JSON.
- **Storage** — a single JSON file (`data/db.json`) written atomically with a debounced
  save. Plenty for a class-sized deployment and trivial to back up.
- **Realtime** — Server-Sent Events (`/api/events`) push presence, new posts, messages and
  review updates; the browser reconnects automatically.
- **Auth** — student ID + password; passwords are hashed with `scrypt` and a per-user salt;
  sessions are opaque tokens in an HttpOnly cookie.
- **Front end** — plain ES modules, no bundler: `public/js/{core,components,social,profile,
  lessons,trust,onboarding,levels,app}.js`, one stylesheet, inline SVG art.

```
server.js              HTTP API, auth, deals, reviews, wall, staff tools
catalog.js             skills + categories catalog
public/                student app (index.html, js/, style.css, img/, vendor/)
public/wall.html       big-screen wall (+ wall.js)
scripts/               start/stop, self-test, load test, classroom reset
config.example.json    template — copy to config.json
```

---

## Deployment notes

- **LAN only by design.** The app prints its LAN address on boot; the wall QR encodes it.
- Windows: `scripts/start-wex.ps1` runs it in the background, `stop-wex.ps1` stops it, and
  `open-firewall.ps1` opens the ports. macOS/Linux: just `node server.js`.
- If port 80 is taken (IIS, `http.sys`), the server falls back to `8080` and prints the real
  address instead of failing silently.
- Exposing this to the public internet is not supported out of the box — put it behind a
  reverse proxy with TLS and change both keys first.

---

## Privacy & security

The design assumes a trusted local network and keeps data on the machine that runs it.

- **Nothing leaves the box.** No analytics, no telemetry, no third-party requests.
- **Passwords** are stored as `scrypt` hashes with a per-user salt — never in plain text.
- **Student IDs** are never shown to other users (masked as `202••••05`); people only see a
  chosen handle.
- **Real names** are stored for staff purposes and never published in the UI.
- **This repository contains no user data.** `data/` (database, uploads, backups) and
  `config.json` (keys) are git-ignored; `config.example.json` ships placeholders only.

Before running in public: change `adminKey` and `wallKey`, keep `data/` backed up, and
prefer `wallHost: "127.0.0.1"` unless the wall is meant for a projector on the same network.

---

## Limitations

- Single-process, single-file storage — fine for hundreds of users, not a multi-node setup.
- No email or password reset; the staff panel can reset a password manually.
- The onboarding tour's "demo buddy" account is local to each user and never shown to others.
- No mobile app; the web UI is responsive and works offline-ish only as far as the LAN goes.

---

## Contributing

Issues and pull requests are welcome — especially translations, accessibility fixes and
extra skill categories.

```bash
node server.js                      # run locally
pwsh scripts/selftest.ps1           # 60+ end-to-end checks against a running instance
```

The self-test reads both keys from `config.json`, creates its own test accounts and removes
them afterwards. Please keep the repository free of personal data: never commit `data/`,
`config.json`, uploaded images or screenshots of real accounts.

## License

[MIT](LICENSE) © 2026 markywy

---

If this is useful for your own class, a ⭐ helps other students find it.
