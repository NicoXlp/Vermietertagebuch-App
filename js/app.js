import './compat.js';
import { createStore, newId, COLLECTIONS, readLocal } from './store.js';
import { parseICS, buildICS } from './ics.js';
import { NEWS } from './news.js';
import {
  GAMES, tttNew, tttMove, farbenNew, farbenPlay, farbenDraw, farbenPass, canPlay, colorOf, valueOf, topCard, activeColor, COLORS,
  RPS, rpsNew, rpsPick, emojiNew, emojiGuess, emojiPattern, emojiMatch, EMOJI_TRIES, waitingFor,
  VIER_W, vierNew, vierMove, vierDrop, SHIPS_N, FLEET, shipsNew, shipsShuffle, shipsReady, shipsShoot, shipsSunk, shipsCellsOf,
  WORT_LEN, WORT_TRIES, wortNew, wortSetSecret, wortGuess, wortScore, wortDone, wortSolved, wortClean, wortValid,
  MEM_PAIRS, memoryNew, memoryFlip,
} from './games.js';
import * as CONFIG from './config.js';
// Als Namensraum importiert: fehlt ein Eintrag (z. B. ältere config.js im Zwischenspeicher), gilt er als „nicht gesetzt“
const FIREBASE_CONFIG = CONFIG.FIREBASE_CONFIG ?? null;
const VAPID_PUBLIC_KEY = CONFIG.VAPID_PUBLIC_KEY ?? null;
const PUSH_WORKER_URL = CONFIG.PUSH_WORKER_URL ?? null;
import { prepareFile, uploadMedia, loadMediaURL, cachedURL, removeMedia, primeMediaAudio, isGifFile, MAX_ITEMS } from './media.js';
import {
  pad, iso, parseISO, addDays, daysBetween, binDates, binWho as binWhoRaw, doneInfo, binAppliesTo, binColorFor,
  isAway, weekStart, weekPoints, dueReminders, reminderText, DEFAULT_PREFS, EVENT_TYPES,
} from './trash-logic.js';

/* ═══════════════════════════════════════════════════════════════════════════
   Hilfsfunktionen
   ═══════════════════════════════════════════════════════════════════════════ */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const LS = {
  get(k, d = null) { try { const v = localStorage.getItem('vt.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('vt.' + k, JSON.stringify(v)); } catch { /* privat */ } },
  del(k) { try { localStorage.removeItem('vt.' + k); } catch { /* privat */ } },
};
const haptic = (ms = 8) => { try { if (navigator.userActivation?.hasBeenActive !== false) navigator.vibrate?.(ms); } catch { /* egal */ } }; // ms darf auch ein Muster sein

// Datum (immer lokale Kalendertage als 'YYYY-MM-DD')
const today = () => iso(new Date());
// Formatierer nur einmal je Format erzeugen (schneller, besonders in langen Listen und Chats)
const DTF_CACHE = new Map();
const dtf = (o) => { const k = JSON.stringify(o); let f = DTF_CACHE.get(k); if (!f) { f = new Intl.DateTimeFormat('de-DE', o); DTF_CACHE.set(k, f); } return f; };
const clock = (ts) => (Number.isFinite(+ts) && ts ? safeFmt({ hour: '2-digit', minute: '2-digit' }, ts) : '');
const safeFmt = (o, ts) => { const d = new Date(ts); return Number.isNaN(+d) ? '' : dtf(o).format(d); };
const fmt = (s, o) => { const d = parseISO(s); return Number.isNaN(+d) ? '' : dtf(o).format(d); }; // ungültiges Datum → leer statt Absturz
function fmtDay(s) {
  const n = daysBetween(today(), s);
  if (n === 0) return 'Heute';
  if (n === 1) return 'Morgen';
  if (n === 2) return 'Übermorgen';
  if (n === -1) return 'Gestern';
  if (n > 2 && n < 7) return fmt(s, { weekday: 'long' });
  return fmt(s, { weekday: 'short', day: 'numeric', month: 'short' });
}
const fmtLong = (s) => fmt(s, { weekday: 'long', day: 'numeric', month: 'long' });
function relTime(ts) {
  // Fehlende/kaputte Zeitangabe (ältere Daten) darf nie ein ganzes Fenster abstürzen lassen
  if (!Number.isFinite(+ts) || !ts) return '';
  const s = (Date.now() - ts) / 1000;
  if (s < 60) return 'gerade eben';
  if (s < 3600) return `vor ${Math.floor(s / 60)} Min.`;
  if (s < 86400) return `vor ${Math.floor(s / 3600)} Std.`;
  const d = Math.floor(s / 86400);
  if (d === 1) return 'gestern';
  if (d < 7) return `vor ${d} Tagen`;
  return safeFmt({ day: 'numeric', month: 'short' }, ts);
}
function greeting() {
  // Morgens 5–11 Uhr, tagsüber 11–18 Uhr, abends 18–5 Uhr
  const h = new Date().getHours();
  if (h >= 5 && h < 11) return 'Guten Morgen';
  if (h >= 11 && h < 18) return 'Guten Tag';
  return 'Guten Abend';
}
function genCode() {
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const r = crypto.getRandomValues(new Uint8Array(10));
  const s = [...r].map((x) => A[x % A.length]).join('');
  return `${s.slice(0, 5)}-${s.slice(5)}`;
}
const normCode = (c) => String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/^(.{5})(.+)$/, '$1-$2');
const b64e = (s) => btoa(unescape(encodeURIComponent(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const b64d = (s) => decodeURIComponent(escape(atob(s.replace(/-/g, '+').replace(/_/g, '/'))));
function download(name, content, type) {
  const blob = new Blob([content], { type });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
}
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

/* ═══════════════════════════════════════════════════════════════════════════
   Icons (SF-Symbols-artige Strichzeichnungen)
   ═══════════════════════════════════════════════════════════════════════════ */
const svg = (d, w = 2) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const I = {
  home: svg('<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V20a1 1 0 0 0 1 1h4v-6h4v6h4a1 1 0 0 0 1-1V9.5"/>'),
  tasks: svg('<rect x="3.5" y="3.5" width="17" height="17" rx="4.5"/><path d="m8 12.2 2.6 2.6L16 9.4"/>'),
  trash: svg('<path d="M4 7h16"/><path d="M9.5 7V4.8c0-.4.4-.8.8-.8h3.4c.4 0 .8.4.8.8V7"/><path d="M6 7l1 12.2A2 2 0 0 0 9 21h6a2 2 0 0 0 2-1.8L18 7"/><path d="M10 11v6M14 11v6"/>'),
  board: svg('<path d="M20 15.5a2 2 0 0 1-2 2H8l-4.5 3.5V6a2 2 0 0 1 2-2H18a2 2 0 0 1 2 2Z"/><path d="M8 9h8M8 12.5h5"/>'),
  reply: svg('<path d="M9.5 6 4 11.5 9.5 17"/><path d="M4.5 11.5H14a6 6 0 0 1 6 6V19"/>'),
  dm: svg('<path d="M21 11.5a8.5 8.5 0 0 1-12.3 7.6L3.5 20.5l1.4-4.8A8.5 8.5 0 1 1 21 11.5Z"/><path d="M8.5 11.5h.01M12.5 11.5h.01M16.5 11.5h.01" stroke-width="2.6"/>'),
  people: svg('<circle cx="9" cy="8" r="3.2"/><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6"/><circle cx="17" cy="9" r="2.6"/><path d="M15.5 14.3A5 5 0 0 1 21 19"/>'),
  plus: svg('<path d="M12 5v14M5 12h14"/>', 2.6),
  check: svg('<path d="m5 12.5 4.5 4.5L19 7.5"/>', 3),
  close: svg('<path d="M6 6l12 12M18 6 6 18"/>', 2.4),
  heart: svg('<path d="M12 20.5s-7.5-4.4-9.2-9.4C1.6 7.4 4 4 7.4 4c2 0 3.6 1.2 4.6 2.8C13 5.2 14.6 4 16.6 4 20 4 22.4 7.4 21.2 11.1 19.5 16.1 12 20.5 12 20.5Z"/>'),
  heartFill: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 20.5s-7.5-4.4-9.2-9.4C1.6 7.4 4 4 7.4 4c2 0 3.6 1.2 4.6 2.8C13 5.2 14.6 4 16.6 4 20 4 22.4 7.4 21.2 11.1 19.5 16.1 12 20.5 12 20.5Z"/></svg>',
  comment: svg('<path d="M21 12a8.5 8.5 0 0 1-12.6 7.4L3 21l1.6-5A8.5 8.5 0 1 1 21 12Z"/>'),
  smile: svg('<circle cx="12" cy="12" r="9"/><path d="M8.5 14.5a4.5 4.5 0 0 0 7 0"/><path d="M9 9.5h.01M15 9.5h.01"/><path d="M19 3v4M17 5h4"/>'),
  more: svg('<circle cx="5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="19" cy="12" r="1.3"/>', 2.2),
  cal: svg('<rect x="3.5" y="5" width="17" height="15.5" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4"/>'),
  clock: svg('<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>'),
  pin: svg('<path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11Z"/><circle cx="12" cy="10" r="2.3"/>'),
  repeat: svg('<path d="M17 2.5 20.5 6 17 9.5"/><path d="M3.5 11.5V10a4 4 0 0 1 4-4h13"/><path d="M7 21.5 3.5 18 7 14.5"/><path d="M20.5 12.5V14a4 4 0 0 1-4 4h-13"/>'),
  chart: svg('<path d="M5 20V11M12 20V5M19 20v-6"/>', 2.6),
  pen: svg('<path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16v4Z"/><path d="m13.5 6.5 4 4"/>'),
  send: svg('<path d="M12 19V5M6 11l6-6 6 6"/>', 2.6),
  chev: svg('<path d="m9 5 7 7-7 7"/>', 2.4),
  left: svg('<path d="m15 5-7 7 7 7"/>', 2.4),
  share: svg('<path d="M12 3v12M7.5 7.5 12 3l4.5 4.5"/><path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7"/>'),
  copy: svg('<rect x="8" y="8" width="12" height="12" rx="3"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>'),
  cloud: svg('<path d="M7 18.5a4.5 4.5 0 0 1-.5-9 6 6 0 0 1 11.6 1.5A3.8 3.8 0 0 1 17.5 18.5Z"/>'),
  download: svg('<path d="M12 3v12M7.5 10.5 12 15l4.5-4.5"/><path d="M5 19h14"/>'),
  upload: svg('<path d="M12 15V3M7.5 7.5 12 3l4.5 4.5"/><path d="M5 19h14"/>'),
  moon: svg('<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z"/>'),
  user: svg('<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4.4 3.6-8 8-8s8 3.6 8 8"/>'),
  door: svg('<path d="M14 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4"/><path d="M10 16.5 14.5 12 10 7.5M14.5 12H3"/>'),
  star: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9Z"/></svg>',
  bell: svg('<path d="M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15Z"/><path d="M10 21h4"/>'),
  pinned: svg('<path d="M9 3h6l-1 6 4 4H6l4-4Z"/><path d="M12 13v8"/>'),
  sparkle: svg('<path d="M12 3c.6 4.5 2.5 6.4 7 7-4.5.6-6.4 2.5-7 7-.6-4.5-2.5-6.4-7-7 4.5-.6 6.4-2.5 7-7Z"/>'),
  play: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5.5v13a1 1 0 0 0 1.5.9l10.2-6.5a1 1 0 0 0 0-1.8L9.5 4.6A1 1 0 0 0 8 5.5Z"/></svg>',
  pause: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6" y="5" width="4.2" height="14" rx="1.4"/><rect x="13.8" y="5" width="4.2" height="14" rx="1.4"/></svg>',
  photo: svg('<rect x="3" y="5" width="18" height="15" rx="3.5"/><circle cx="12" cy="12.5" r="3.6"/><path d="M8.5 5 10 3h4l1.5 2"/>'),
  sticker: svg('<path d="M20.5 13.5V7A3.5 3.5 0 0 0 17 3.5H7A3.5 3.5 0 0 0 3.5 7v10A3.5 3.5 0 0 0 7 20.5h6.5z"/><path d="M13.5 20.5v-3.5a3.5 3.5 0 0 1 3.5-3.5h3.5"/><path d="M8.5 10h.01M14.5 10h.01M9 14c1.6 1.2 3.4 1.2 5 0"/>'),
  mic: svg('<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21"/>'),
  house: svg('<path d="M3 11 12 4l9 7"/><path d="M5.5 9.5V20h13V9.5"/><path d="M10 20v-5h4v5"/>'),
};

/* ═══════════════════════════════════════════════════════════════════════════
   Konstanten
   ═══════════════════════════════════════════════════════════════════════════ */
const TABS = [
  { id: 'home', label: 'Übersicht', icon: I.home },
  { id: 'tasks', label: 'Aufgaben', icon: I.tasks },
  { id: 'trash', label: 'Müll', icon: I.trash },
  { id: 'termine', label: 'Termine', icon: I.cal },
  { id: 'board', label: 'Social Hub', icon: I.board },
  { id: 'house', label: 'Haus', icon: I.people },
];
const MEMBER_EMOJIS = ['😀', '😎', '🥰', '🤓', '🦊', '🐼', '🐨', '🦁', '🐸', '🐙', '🦄', '🐝', '🐱', '🐶', '🌻', '🌈', '⭐', '🍕', '☕', '🎸', '👑', '💜', '🌸', '🍀'];
const MEMBER_COLORS = ['#ff6b6b', '#ff922b', '#fcc419', '#51cf66', '#20c997', '#339af0', '#5c7cfa', '#cc5de8', '#f06595', '#868e96'];
const QUICK_REACTIONS = ['❤️', '👍', '😂', '😮', '😢', '🎉', '🙏', '🔥'];
const ALL_EMOJIS = ['😀', '😃', '😄', '😁', '😆', '🥹', '😅', '😂', '🤣', '😊', '😇', '🙂', '😉', '😍', '🥰', '😘', '😋', '😜', '🤪', '🤨', '🧐', '🤓', '😎', '🥳', '😏', '😒', '😞', '😔', '😟', '😕', '🙁', '😣', '😫', '😩', '🥺', '😢', '😭', '😤', '😠', '😡', '🤯', '😳', '🥵', '🥶', '😱', '😨', '🤗', '🤔', '🫡', '🤭', '🫢', '🤫', '😶', '😐', '🙄', '😬', '😴', '🤤', '🤢', '🤧', '😷', '🤒', '🤠', '😈', '👻', '💩', '🤡', '👽', '🤖', '🎃', '❤️', '🧡', '💛', '💚', '💙', '💜', '🖤', '🤍', '💔', '💯', '💥', '✨', '🔥', '⭐', '👍', '👎', '👌', '✌️', '🤞', '🤝', '👏', '🙌', '🙏', '💪', '👀', '🫶', '🎉', '🎊', '🎂', '🍕', '🍔', '🍝', '🍰', '🍺', '🍷', '☕', '🧹', '🧽', '🧺', '🗑️', '♻️', '🛒', '🏠', '🔑', '💡', '🚿', '🛁', '🌱', '🌻', '🐶', '🐱', '☀️', '🌧️', '❄️', '⚡', '✅', '❌', '⚠️', '❓', '💤', '📦', '📅', '💶'];
const BIN_COLORS = [
  ['Grau', '#6b7280'], ['Schwarz', '#2c2c30'], ['Braun', '#8b5a2b'], ['Blau', '#2f7de1'],
  ['Gelb', '#eab308'], ['Grün', '#2fa84f'], ['Türkis', '#14b8a6'], ['Rot', '#e5484d'], ['Orange', '#f08c2e'], ['Lila', '#8e5cf7'],
];
const BIN_PRESETS = [
  ['Restmüll', '#6b7280'], ['Biotonne', '#8b5a2b'], ['Papier', '#2fa84f'], ['Gelber Sack', '#eab308'], ['Glas', '#14b8a6'], ['Sperrmüll', '#e5484d'],
];
const DEFAULT_BINS = [
  { name: 'Restmüll', color: '#6b7280' },
  { name: 'Biotonne', color: '#8b5a2b' },
  { name: 'Papier', color: '#2fa84f' },
  { name: 'Gelber Sack', color: '#eab308' },
];
const REPEAT = { none: 'Einmalig', daily: 'Täglich', weekly: 'Wöchentlich', biweekly: 'Alle 2 Wochen', monthly: 'Monatlich' };

/* ═══════════════════════════════════════════════════════════════════════════
   Zustand
   ═══════════════════════════════════════════════════════════════════════════ */
const state = {
  ready: false,
  hid: null,
  house: null,
  members: [], tasks: [], feed: [], trash: [], messages: [], feedback: [], shopping: [], loans: [], parcels: [], appointments: [], defects: [],
  apptFilter: 'all',
  apptMonth: null,
  loaded: new Set(),
  synced: new Set(), // Sammlungen, die wirklich vom Server (nicht nur aus dem Zwischenspeicher) kamen
  me: null,
  tab: LS.get('tab', 'home'),
  taskView: 'open',
  taskPerson: 'all',
  feedFilter: 'all',
  binScope: LS.get('binScope', 'mine'),
  binView: LS.get('binView', 'next'),
  calMonth: null,
  presence: [],
};
if (!TABS.some((t) => t.id === state.tab)) state.tab = 'home';
let store = null;
const cloudConfig = () => FIREBASE_CONFIG || LS.get('fbconfig');

const member = (id) => state.members.find((m) => m.id === id);
const membersSorted = () => [...state.members].sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
const me = () => member(state.me);

function avatar(id, size = 32) {
  if (id === 'all') return `<span class="av" style="--s:${size}px;--c:#8e8e93" title="Alle">👥</span>`;
  const m = member(id);
  if (!m) return `<span class="av" style="--s:${size}px;--c:#8e8e93">?</span>`;
  const dot = size >= 20 && id !== state.me && presenceOf(id)?.online ? '<i class="online-dot" aria-label="online"></i>' : '';
  if (m.photo) return `<span class="av photo" role="img" aria-label="${esc(dn(id))}" style="--s:${size}px;--c:${esc(m.color)};background-image:url(${esc(m.photo)})" title="${esc(dn(id))}">${dot}</span>`;
  return `<span class="av" style="--s:${size}px;--c:${esc(m.color)}" title="${esc(dn(id))}">${esc(m.emoji || m.name.slice(0, 1))}${dot}</span>`;
}

/* ─── Online-Status ───────────────────────────────────────────────────────
   Jede:r schreibt einmal pro Minute „bin da“ in presence/{memberId}.
   Bleibt das länger als PRESENCE_TTL aus, gilt man als offline. */
const PRESENCE_TTL = 150e3;
const myPresence = () => state.presence.find((x) => x.id === state.me);
const presenceHidden = () => myPresence()?.hidden ?? LS.get('presenceOff', false);
function presenceOf(id) {
  const p = state.presence.find((x) => x.id === id);
  if (!p || p.hidden || !p.lastSeen) return null;
  return { online: !!p.online && Date.now() - p.lastSeen < PRESENCE_TTL, lastSeen: p.lastSeen };
}
function lastSeenLabel(ts) {
  const diff = Date.now() - ts;
  if (diff < 60e3) return 'gerade eben';
  if (diff < 3600e3) return `vor ${Math.floor(diff / 60e3)} Min.`;
  const d = iso(new Date(ts));
  const t = clock(ts);
  const n = daysBetween(d, today());
  if (n === 0) return `heute um ${t}`;
  if (n === 1) return `gestern um ${t}`;
  if (n < 7) return `am ${safeFmt({ weekday: 'long' }, ts)} um ${t}`;
  return `am ${safeFmt({ day: 'numeric', month: 'short' }, ts)}`;
}
/** HTML für die Statuszeile, leer wenn unbekannt/verborgen */
function presenceText(id) {
  const m = member(id);
  if (isAway(m, today())) return `<span class="presence away">🏝️ Abwesend bis ${esc(fmt(m.away.to, { day: 'numeric', month: 'short' }))}</span>`;
  if (id === state.me) return presenceHidden() ? '<span class="presence off">Status verborgen</span>' : '<span class="presence on">Online</span>';
  const p = presenceOf(id);
  if (!p) return '';
  return p.online ? '<span class="presence on">Online</span>' : `<span class="presence">Zuletzt online ${lastSeenLabel(p.lastSeen)}</span>`;
}
function beat(online = true) {
  if (!state.ready || !state.me || !store || !member(state.me)) return;
  const doc = presenceHidden()
    ? { hidden: true, memberId: state.me }
    : { hidden: false, online, lastSeen: Date.now(), memberId: state.me };
  store.set('presence', state.me, doc).catch(() => {});
}
function setPresenceVisible(visible) {
  LS.set('presenceOff', !visible);
  const doc = visible ? { hidden: false, online: true, lastSeen: Date.now(), memberId: state.me } : { hidden: true, memberId: state.me };
  state.presence = [...state.presence.filter((x) => x.id !== state.me), { ...doc, id: state.me }];
  store.set('presence', state.me, doc).catch(() => {});
  toast(visible ? '🟢 Andere sehen jetzt, wann du online bist' : '🙈 Dein Online-Status ist jetzt verborgen');
  render();
}
// Nur neu zeichnen, wenn sich eine sichtbare Anzeige ändert (nicht bei jedem Herzschlag)
let presenceSig = '';
function presenceChanged() {
  const sig = state.members.map((m) => `${m.id}:${presenceText(m.id)}`).join('|');
  if (sig === presenceSig) return false;
  presenceSig = sig;
  return true;
}
/** Anzeigename: dein eigener Spitzname für die Person (nur für dich sichtbar) oder ihr Name */
const nickOf = (id) => (id && id !== state.me ? String(me()?.nick?.[id] || '').trim() : '');
const dn = (id) => { const m = member(id); return m ? nickOf(id) || m.name : '?'; };
const nameOf = (id) => (id === state.me ? 'Du' : member(id) ? dn(id) : 'Jemand');

/** Neuigkeit für die Push-Mitteilungen hinterlegen (verschickt der Server alle 5 Min.).
 *  to: Empfänger-IDs oder null = alle außer mir; pref: Art (abschaltbar) */
async function emit(pref, { title, body, to = null, tab = 'home', tag } = {}) {
  if (store?.mode !== 'cloud' || !state.me) return;
  const id = newId();
  const ev = { id, pref, actor: state.me, at: Date.now(), to, title, body: String(body || '').slice(0, 180), tab, tag: tag || `${pref}-${id}` };
  // 1) Sofort-Push über den Cloudflare Worker
  if (PUSH_WORKER_URL && store.idToken) {
    try {
      const token = await store.idToken();
      const res = await fetch(`${PUSH_WORKER_URL.replace(/\/$/, '')}/notify`, {
        method: 'POST', keepalive: true,
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ hid: state.hid, event: ev }),
      });
      if (res.ok) return;
    } catch (e) { console.warn('Sofort-Push nicht erreichbar, nutze Ersatzweg', e); }
  }
  // 2) Ersatzweg: Neuigkeit ablegen, die GitHub Action verschickt sie (alle 5 Min.)
  store.add('events', ev).catch((e) => console.warn('Neuigkeit nicht gespeichert', e));
}
const myName = () => me()?.name || 'Jemand';

/* ─── Markieren (@Name) ──────────────────────────────────────────────────── */
/** IDs aller Mitglieder, die im Text mit @Name markiert sind */
/** @everyone markiert alle im Haus */
const EVERYONE_RE = /@everyone\b/i;
const mentionsEveryone = (text) => EVERYONE_RE.test(String(text || ''));
function mentionIds(text) {
  const t = String(text || '');
  if (mentionsEveryone(t)) return state.members.map((m) => m.id);
  return state.members.filter((m) => t.includes('@' + m.name)).map((m) => m.id);
}
/** Text sicher darstellen und @Namen hervorheben (längere Namen zuerst, keine Doppelungen) */
function richText(text) {
  let h = esc(text);
  const ms = [...state.members].sort((a, b) => b.name.length - a.name.length);
  const marks = [];
  ms.forEach((m) => {
    const needle = '@' + esc(m.name);
    if (!h.includes(needle)) return;
    marks.push(`<span class="mention${m.id === state.me ? ' me' : ''}">${needle}</span>`);
    h = h.split(needle).join(`\u0000${marks.length - 1}\u0000`);
  });
  h = h.replace(/@everyone\b/gi, () => { marks.push('<span class="mention all me" title="Alle im Haus">@everyone</span>'); return `\u0000${marks.length - 1}\u0000`; });
  return h.replace(/\u0000(\d+)\u0000/g, (_, i) => marks[+i]);
}
/** Vorschlagsliste an ein Eingabefeld hängen: „@“ tippen → Personen antippen */
function attachMentions(field, triggerBtn) {
  if (!field) return;
  const box = document.createElement('div');
  box.className = 'mention-box';
  box.hidden = true;
  field.insertAdjacentElement('afterend', box);
  const query = () => {
    const pos = field.selectionStart ?? field.value.length;
    const m = field.value.slice(0, pos).match(/@([^\s@]{0,20})$/);
    return m ? { start: pos - m[0].length, pos, q: m[1].toLowerCase() } : null;
  };
  const show = () => {
    const q = query();
    if (!q) { box.hidden = true; return; }
    const list = membersSorted().filter((m) => m.id !== state.me && m.name.toLowerCase().startsWith(q.q));
    const all = 'everyone'.startsWith(q.q) || 'alle'.startsWith(q.q);
    if (!list.length && !all) { box.hidden = true; return; }
    box.innerHTML = (all ? `<button type="button" data-mention="everyone"><span class="av everyone-av" style="--s:26px">📣</span><span><b>@everyone</b> <small class="muted">· alle im Haus</small></span></button>` : '')
      + list.map((m) => `<button type="button" data-mention="${m.id}">${avatar(m.id, 26)}<span>${esc(m.name)}</span></button>`).join('');
    box.hidden = false;
  };
  field.addEventListener('input', show);
  field.addEventListener('click', show);
  field.addEventListener('blur', () => setTimeout(() => { box.hidden = true; }, 250));
  box.addEventListener('pointerdown', (e) => e.preventDefault()); // Fokus im Feld lassen
  box.addEventListener('click', (e) => {
    const b = e.target.closest('[data-mention]');
    if (!b) return;
    const m = b.dataset.mention === 'everyone' ? { name: 'everyone' } : member(b.dataset.mention);
    const q = query() || { start: field.selectionStart, pos: field.selectionStart };
    const ins = `@${m.name} `;
    field.value = field.value.slice(0, q.start) + ins + field.value.slice(q.pos);
    const c = q.start + ins.length;
    field.focus();
    field.setSelectionRange(c, c);
    box.hidden = true;
    haptic(6);
    field.dispatchEvent(new Event('input'));
  });
  triggerBtn?.addEventListener('click', () => {
    const pos = field.selectionStart ?? field.value.length;
    const before = field.value.slice(0, pos);
    const ins = (before && !/\s$/.test(before) ? ' @' : '@');
    field.value = before + ins + field.value.slice(pos);
    field.focus();
    field.setSelectionRange(pos + ins.length, pos + ins.length);
    show();
  });
}
/** Markierte Personen benachrichtigen */
function emitMentions(text, { exclude = [], what = 'einem Beitrag' } = {}) {
  const ids = mentionIds(text).filter((id) => id !== state.me && !exclude.includes(id));
  const everyone = mentionsEveryone(text);
  if (ids.length) emit('mention', { title: everyone ? `📣 ${myName()} an alle (@everyone)` : `🏷️ ${myName()} hat dich markiert`, body: `In ${what}: ${snippet(text, 110)}`, to: ids, tab: 'board' });
  return ids;
}
const snippet = (t, n = 80) => { const s = String(t || '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; };

/* Optimistische Änderung: sofort lokal anzeigen, dann speichern */
function mutate(col, id, fn, { verify = false } = {}) {
  const i = state[col].findIndex((x) => x.id === id);
  if (i >= 0) { state[col][i] = { ...fn(structuredClone(state[col][i])), id }; render(); }
  const p = store.update(col, id, fn).catch((e) => { console.error(e); toast('⚠️ Konnte nicht speichern'); });
  // Nach dem Speichern den echten Stand vom Server holen, damit die Anzeige nie auf einem
  // lokalen Zwischenstand hängen bleibt (z. B. wenn der Zug auf dem Server nicht mehr passte)
  if (verify) p.then(() => resyncDoc(col, id));
}
/** Ein Dokument frisch vom Server holen und den lokalen Stand ersetzen, falls er abweicht.
    Antwortet der Server nicht, wird die Live-Verbindung neu aufgebaut. */
async function resyncDoc(col, id) {
  try {
    const d = await store.fresh(col, id);
    const i = state[col].findIndex((x) => x.id === id);
    if (!d) { if (i >= 0) { state[col].splice(i, 1); render(); } return; }
    const [s] = sanitize(col, [d]);
    if (s && i >= 0 && JSON.stringify(s) !== JSON.stringify(state[col][i])) { state[col][i] = s; render(); }
  } catch { if (navigator.onLine) store.reconnect?.(); }
}
function addDoc(col, obj) {
  const doc = { ...obj, id: obj.id || newId() };
  state[col] = [...state[col].filter((x) => x.id !== doc.id), doc];
  render();
  store.add(col, doc).catch((e) => { console.error(e); toast('⚠️ Konnte nicht speichern'); });
  return doc.id;
}
function setDoc(col, doc) {
  state[col] = state[col].map((x) => (x.id === doc.id ? doc : x));
  render();
  store.set(col, doc.id, doc).catch((e) => { console.error(e); toast('⚠️ Konnte nicht speichern'); });
}
function removeDoc(col, id) {
  state[col] = state[col].filter((x) => x.id !== id);
  render();
  store.remove(col, id).catch((e) => { console.error(e); toast('⚠️ Konnte nicht löschen'); });
}

/* ═══════════════════════════════════════════════════════════════════════════
   UI-Bausteine: Toast, Sheets, Bestätigung
   ═══════════════════════════════════════════════════════════════════════════ */
function toast(msg, ms = 2600) {
  const t = document.createElement('div');
  t.className = 'toast';
  t.textContent = msg;
  $('#toasts').appendChild(t);
  setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 350); }, ms);
}

/* ─── „Mehr anzeigen“ / „Weniger anzeigen“ ─────────────────────────────────
   Lange Listen zeigen erst einen Teil, lange Texte werden gekürzt. Gemerkt wird je Liste/Text,
   wie viel gerade aufgeklappt ist (nur für diese Sitzung). */
const SHOWN = new Map();      // Listen-Schlüssel → Anzahl
const OPEN_TEXT = new Set();  // aufgeklappte lange Texte
/** Teil einer Liste: von vorne (from='start') oder die letzten (from='end') */
function showPart(key, items, step, from = 'start') {
  const n = Math.max(step, SHOWN.get(key) || step);
  return from === 'end' ? items.slice(Math.max(0, items.length - n)) : items.slice(0, n);
}
function moreLess(key, total, step, { more = 'Mehr anzeigen', less = 'Weniger anzeigen', cls = '' } = {}) {
  const n = Math.max(step, SHOWN.get(key) || step);
  if (total <= step) return '';
  return `<div class="more-less ${cls}">${total > n ? `<button type="button" class="btn sm" data-act="show-more" data-k="${esc(key)}" data-s="${step}">${more} (${total - n})</button>` : ''}${n > step ? `<button type="button" class="btn sm ghost" data-act="show-less" data-k="${esc(key)}">${less}</button>` : ''}</div>`;
}
/** Langer Text: gekürzt mit „Mehr anzeigen“, aufgeklappt mit „Weniger anzeigen“ */
function longText(key, text, cls = 'post-text', limit = 320, bare = false) {
  const t = String(text || '');
  const long = t.length > limit || (t.match(/\n/g) || []).length > 7;
  if (!long) return bare ? richText(t) : `<div class="${cls}">${richText(t)}</div>`; // bare: ohne Hülle (normale Chatblase)
  const open = OPEN_TEXT.has(key);
  return `<div class="${cls} ${open ? '' : 'clamped'}">${richText(t)}</div><button type="button" class="link text-toggle" data-act="text-toggle" data-k="${esc(key)}">${open ? 'Weniger anzeigen' : 'Mehr anzeigen'}</button>`;
}

/* ─── Daten prüfen: Einträge aus der Datenbank können unvollständig sein (alte Versionen, abgebrochenes
   Speichern, gleichzeitiges Bearbeiten). Hier werden sie vervollständigt, damit nie eine Seite daran scheitert.
   Gespeichert wird dabei nichts – nur die Anzeige bekommt saubere Daten. */
const sStr = (v, d = '') => (typeof v === 'string' ? v : v == null ? d : String(v));
const sNum = (v, d = 0) => { const n = typeof v === 'number' ? v : typeof v === 'string' ? (Date.parse(v) || Number(v)) : NaN; return Number.isFinite(n) ? n : d; };
const sArr = (v) => (Array.isArray(v) ? v : []);
const sObjs = (v) => sArr(v).filter((x) => x && typeof x === 'object');
const sDay = (v) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) ? v : null);
const sMedia = (v) => sObjs(v).filter((m) => (m.kind === 'gif' ? typeof m.url === 'string' : (m.kind === 'image' || m.kind === 'video') && m.id && m.chunks));
const SANITIZE = {
  members: (x) => ({ ...x, name: sStr(x.name).trim() || 'Unbenannt', emoji: sStr(x.emoji) || '🙂', color: sStr(x.color) || '#8e8e93', createdAt: sNum(x.createdAt) }),
  tasks: (x) => ({ ...x, title: sStr(x.title) || 'Aufgabe', due: sDay(x.due), createdAt: sNum(x.createdAt) }),
  trash: (x) => ({ ...x, name: sStr(x.name) || 'Tonne', color: sStr(x.color) || '#8e8e93', dates: sArr(x.dates).filter(sDay),
    ...(x.mode === 'interval' || x.start != null ? { start: sDay(x.start) || today() } : {}) }),
  feed: (x) => {
    const type = ['post', 'poll', 'event', 'voice', 'draw'].includes(x.type) && (x.type !== 'voice' || (x.voice && typeof x.voice === 'object'))
      && (x.type !== 'draw' || (x.draw && typeof x.draw === 'object')) ? x.type : 'post';
    const y = { ...x, type, text: sStr(x.text), createdAt: sNum(x.createdAt), likes: sArr(x.likes), media: sMedia(x.media),
      comments: sObjs(x.comments).filter((c) => c.id).map((c) => {
        const z = { ...c, text: sStr(c.text), at: sNum(c.at ?? c.createdAt) };
        if (z.gif && !(z.gif.url || (z.gif.id && z.gif.chunks))) delete z.gif;
        if (z.sticker && typeof z.sticker.data !== 'string') delete z.sticker;
        return z;
      }) };
    if (type === 'poll') y.poll = { ...(x.poll || {}), question: sStr(x.poll?.question), options: sObjs(x.poll?.options).map((o) => ({ ...o, text: sStr(o.text), votes: sArr(o.votes) })) };
    if (type === 'event') y.event = { ...(x.event || {}), title: sStr(x.event?.title) || 'Ereignis', date: sDay(x.event?.date) || '' };
    if (type === 'draw') y.draw = { ...x.draw, word: sStr(x.draw.word) || '?', strokes: sObjs(x.draw.strokes), guesses: sObjs(x.draw.guesses).map((g) => ({ ...g, text: sStr(g.text) })) };
    return y;
  },
  messages: (x) => {
    const y = { ...x, members: sArr(x.members), text: sStr(x.text), createdAt: sNum(x.createdAt), media: sMedia(x.media) };
    if (y.sticker && typeof y.sticker.data !== 'string') delete y.sticker;
    return y;
  },
  shopping: (x) => (x.kind === 'list'
    ? { ...x, members: sArr(x.members), createdAt: sNum(x.createdAt) }
    : { ...x, text: sStr(x.text).trim() || 'Ohne Namen', done: !!x.done, createdAt: sNum(x.createdAt), doneAt: sNum(x.doneAt) }),
  appointments: (x) => ({ ...x, title: sStr(x.title).trim() || 'Termin', date: sDay(x.date) || '', time: sStr(x.time), endTime: sStr(x.endTime),
    location: sStr(x.location), notes: sStr(x.notes), shared: !!x.shared, members: sArr(x.members), createdAt: sNum(x.createdAt),
    rsvp: Object.fromEntries(Object.entries(x.rsvp && typeof x.rsvp === 'object' ? x.rsvp : {}).filter(([, v]) => ['yes', 'maybe', 'no'].includes(v))) }),
  defects: (x) => ({ ...x, title: sStr(x.title).trim() || 'Mangel', place: sStr(x.place), desc: sStr(x.desc), status: ['open', 'doing', 'done'].includes(x.status) ? x.status : 'open', photo: typeof x.photo === 'string' && x.photo.startsWith('data:image/') ? x.photo : '', createdAt: sNum(x.createdAt), statusAt: sNum(x.statusAt) }),
  parcels: (x) => ({ ...x, pickedUp: !!x.pickedUp, createdAt: sNum(x.createdAt), pickedAt: sNum(x.pickedAt) }),
  loans: (x) => ({ ...x, item: sStr(x.item).trim() || 'Etwas', returned: !!x.returned, createdAt: sNum(x.createdAt), returnedAt: sNum(x.returnedAt) }),
  feedback: (x) => ({ ...x, title: sStr(x.title) || 'Ohne Titel', text: sStr(x.text), kind: x.kind === 'bug' ? 'bug' : 'wish', votes: sArr(x.votes), createdAt: sNum(x.createdAt) }),
};
function sanitize(col, list) {
  const f = SANITIZE[col];
  if (!f || !Array.isArray(list)) return list || [];
  const out = [];
  for (const x of list) {
    if (!x || typeof x !== 'object' || !x.id) continue;
    try { out.push(f(x)); } catch (e) { console.warn('Eintrag übersprungen', col, x.id, e); }
  }
  return out;
}

/* ─── Android: App reicht bis unter die Navigationsleiste (Samsung u. a.) ─────────────────────
   Neuere Android-Versionen lassen Web-Apps bis an den Bildschirmrand zeichnen. Melden sie dabei
   keinen Abstand (safe-area = 0), lägen Navigationsleiste und Kopf unter den Leisten des Handys.
   Dann setzen wir selbst einen Abstand. Ist die App nicht randlos, passiert nichts. */
function androidInsets() {
  const root = document.documentElement;
  if (!/Android/i.test(navigator.userAgent)) return;
  const probe = document.createElement('div');
  probe.style.cssText = 'position:fixed;left:0;top:0;visibility:hidden;pointer-events:none;padding-top:env(safe-area-inset-top,0px);padding-bottom:env(safe-area-inset-bottom,0px)';
  document.body.appendChild(probe);
  const cs = getComputedStyle(probe), envT = parseFloat(cs.paddingTop) || 0, envB = parseFloat(cs.paddingBottom) || 0;
  probe.remove();
  const portrait = innerHeight >= innerWidth;
  // Wie viel vom Bildschirm fehlt dem Fenster? Normal: Statusleiste (≈ 24–32) + Navigationsleiste (≈ 48)
  // → deutlich mehr als 36. Fehlt weniger, reicht das Fenster unten hinter die Navigationsleiste
  // (z. B. Samsung Galaxy S21: nur die Statusleiste fehlt). Fehlt fast nichts, auch oben.
  const missing = screen.height > 0 ? screen.height - innerHeight : 99;
  const under = portrait && missing < 36;          // unten hinter der Navigationsleiste
  const underTop = portrait && missing <= 12;      // auch oben hinter der Statusleiste
  root.style.setProperty('--safe-b', under && envB < 1 ? '48px' : 'env(safe-area-inset-bottom, 0px)');
  root.style.setProperty('--safe-t', underTop && envT < 1 ? '28px' : 'env(safe-area-inset-top, 0px)');
  root.classList.toggle('android-edge', under && envB < 1);
}
addEventListener('resize', () => requestAnimationFrame(androidInsets));
addEventListener('orientationchange', () => setTimeout(androidInsets, 300));
androidInsets();

/* ─── Fehlerschutz: Fehler abfangen, merken (für die Fehlersuche) und die App weiterlaufen lassen ─── */
let lastErrToast = 0;
function reportError(e, where = '') {
  const msg = `${where ? where + ': ' : ''}${e?.message || e}`.slice(0, 200);
  console.error(where, e);
  try { const log = LS.get('errlog', []); log.unshift({ at: Date.now(), msg }); LS.set('errlog', log.slice(0, 20)); } catch { /* egal */ }
  // höchstens alle 30 s ein Hinweis, damit nichts nervt
  if (Date.now() - lastErrToast > 30000 && state.ready) { lastErrToast = Date.now(); toast('⚠️ Da ist etwas schiefgelaufen, die App läuft aber weiter', 3500); }
}
const harmless = (m) => /ResizeObserver loop|Script error\.?$|AbortError|NotAllowedError|The play\(\) request|Load failed|Failed to fetch|NetworkError|network|offline|unavailable|QuotaExceeded|cancel/i.test(String(m || ''));
addEventListener('error', (e) => { if (!harmless(e.message)) reportError(e.error || e.message, 'Fehler'); });
addEventListener('unhandledrejection', (e) => { const r = e.reason; if (!harmless(r?.message || r) && !harmless(r?.name)) reportError(r, 'Async'); e.preventDefault?.(); });

/** Toast mit Fortschritt (z. B. Video verkleinern), bleibt bis done() */
function progressToast(label) {
  let t = null;
  return {
    set(p) {
      if (!t) { t = document.createElement('div'); t.className = 'toast'; $('#toasts').appendChild(t); }
      t.textContent = `${label} ${Math.round(Math.max(0, Math.min(1, p)) * 100)} %`;
    },
    done() { if (t) { const x = t; x.classList.add('out'); setTimeout(() => x.remove(), 350); t = null; } },
  };
}
/** Datei vorbereiten; bei großen/langen Videos mit Fortschrittsanzeige */
async function prepareWithProgress(file) {
  const pt = progressToast('🎬 Video wird vorbereitet …');
  try {
    const item = await prepareFile(file, { onProgress: (p) => pt.set(p) });
    if (item.trimmed) toast('✂️ Das Video wurde auf 1 Minute gekürzt', 3500);
    return item;
  } finally { pt.done(); }
}

const sheets = [];
/* Hintergrund festhalten, solange ein Sheet offen ist.
   Ohne body{position:fixed} – das erzeugt auf iPhones (Home-Bildschirm-App) unten einen schwarzen Streifen.
   Stattdessen: overflow:hidden + Wisch-Gesten außerhalb der scrollbaren Sheet-Bereiche abfangen. */
let scrollLocked = false, lockY = 0;
function lockScroll() {
  if (scrollLocked) return;
  scrollLocked = true;
  lockY = window.scrollY;
  document.documentElement.classList.add('sheet-open');
}
function unlockScroll() {
  if (!scrollLocked) return;
  scrollLocked = false;
  document.documentElement.classList.remove('sheet-open');
  // Erst nach der Ausblend-Animation ausrichten – sonst ruckelt der Hintergrund beim Schließen
  if (Math.abs(window.scrollY - lockY) > 1) window.scrollTo(0, lockY);
  setTimeout(() => { if (!scrollLocked) settleViewport(); }, 320);
}

/* iPhone/iPad: Nach dem Schließen der Tastatur bleibt die Seite manchmal nach oben verschoben –
   unten erscheint dann ein schwarzer Balken, bis man die Seite antippt und zieht.
   Darum: sobald die Tastatur zu ist, Position zurücksetzen und neu ausrichten. */
const typing = () => !!document.activeElement?.matches?.('input:not([type=checkbox]):not([type=radio]):not([type=range]), textarea, [contenteditable="true"]');
// Tastatur sichtbar? (iPhone verkleinert das App-Fenster oder den sichtbaren Bereich)
let kbFullH = window.innerHeight;
function syncKbOpen() {
  if (!typing()) kbFullH = window.innerHeight;
  const vv = window.visualViewport;
  const open = typing() && matchMedia('(hover: none) and (pointer: coarse)').matches
    && (kbFullH - window.innerHeight > 120 || (vv && window.innerHeight - vv.height > 120));
  document.documentElement.classList.toggle('kb-open', !!open);
}
addEventListener('resize', syncKbOpen);
window.visualViewport?.addEventListener('resize', syncKbOpen);
document.addEventListener('focusin', () => setTimeout(syncKbOpen, 60));
document.addEventListener('focusout', () => setTimeout(syncKbOpen, 60));
/** Senden-Knopf: sendet mit EINEM Tipp (sonst klappt die Tastatur zuerst zu und der Tipp geht daneben) */
function keepKeyboardOnSend(btn, form) {
  if (!btn) return;
  btn.addEventListener('mousedown', (e) => e.preventDefault()); // Maus: Fokus im Eingabefeld lassen
  // nur ein echter Tipp sendet – wer auf dem Knopf aufsetzt und wegwischt (z. B. zum Scrollen), sendet nicht
  let t0 = null;
  btn.addEventListener('touchstart', (e) => { const t = e.touches[0]; t0 = t ? { x: t.clientX, y: t.clientY } : null; }, { passive: true });
  btn.addEventListener('touchend', (e) => {
    e.preventDefault();
    const t = e.changedTouches[0], r = btn.getBoundingClientRect();
    const tap = t0 && t && Math.hypot(t.clientX - t0.x, t.clientY - t0.y) < 12 && t.clientX >= r.left - 8 && t.clientX <= r.right + 8 && t.clientY >= r.top - 8 && t.clientY <= r.bottom + 8;
    t0 = null;
    if (tap && !btn.hidden && !btn.disabled) form.requestSubmit();
  }, { passive: false });
}
let settleTimer = 0;
function settleViewport() {
  clearTimeout(settleTimer);
  settleTimer = setTimeout(() => {
    if (typing()) return;
    const y = scrollLocked ? lockY : window.scrollY;
    // Kurz „anstupsen“, damit Safari die Höhe des sichtbaren Bereichs neu berechnet
    const st = document.documentElement.style;
    st.minHeight = 'calc(100% + 2px)';
    window.scrollTo(0, y + 1);
    requestAnimationFrame(() => { st.minHeight = ''; window.scrollTo(0, y); });
  }, 80);
}
/* Auf allen Geräten: Manche Browser (v. a. Safari auf iPhone/iPad, teils auch Android-Browser)
   lassen den Bereich der App nach dem Schließen der Tastatur verkleinert – Navigationsleiste und
   Fenster sitzen dann zu hoch, bis man zieht. Wir merken uns die Höhe vor dem Tippen und gleichen
   eine danach fehlende Höhe sofort aus (--ios-gap). Ohne Tastatur passiert nichts – so stören
   ein- und ausblendende Adressleisten im Browser nicht. */
const isTextField = (el) => !!el?.matches?.('input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=file]), textarea, [contenteditable="true"]');
let kbBaseH = null;      // Höhe vor dem Öffnen der Tastatur
let kbArmed = false;     // Tastatur war offen → auf zurückbleibende Lücke achten
let kbDisarm = 0, kbClosedAt = 0;
function setGap(px) { document.documentElement.style.setProperty('--ios-gap', px > 2 && px < 200 ? `${Math.round(px)}px` : '0px'); }
/** Wie weit ragt der sichtbare Bereich unten über den Layout-Bereich hinaus?
 *  (iOS lässt die Ansicht nach der Tastatur manchmal verschoben – dann sitzt alles Feste zu hoch.) */
function vvOverflow() {
  const vv = window.visualViewport;
  if (!vv) return 0;
  return Math.round(vv.offsetTop + vv.height - window.innerHeight);
}
let touching = false;
document.addEventListener('touchstart', () => { touching = true; }, { passive: true, capture: true });
document.addEventListener('touchend', () => { touching = false; }, { passive: true, capture: true });
document.addEventListener('touchcancel', () => { touching = false; }, { passive: true, capture: true });
function fixIosGap() {
  if (typing()) return;
  // Verschobene Ansicht nur direkt nach der Tastatur ausgleichen – NICHT beim normalen
  // Scrollen/Nachfedern am Seitenende (sonst rutscht die Navigationsleiste mit).
  const vvGap = kbArmed && !touching ? vvOverflow() : 0;
  if (vvGap > 2) { setGap(vvGap); return; }
  // Das App-Fenster selbst ist kleiner geworden (iPhone): dort kann die App nichts hinmalen –
  // also NICHT verschieben, sondern das iPhone dazu bringen, das Fenster wieder groß zu machen.
  setGap(0);
  if (!kbArmed || kbBaseH == null) return;
  const gap = kbBaseH - window.innerHeight;
  clearTimeout(kbDisarm);
  if (gap <= 2) {
    if (Date.now() - kbClosedAt > 400) kbArmed = false;
    else kbDisarm = setTimeout(fixIosGap, 450);
    return;
  }
  restoreWebview();
}
/* Ahmt das „Anziehen“ der Seite nach, das das iPhone zum Neuberechnen bringt:
   Scrollsperre kurz lösen, Seite minimal scrollbar machen, 1 px hin und zurück scrollen. */
let restoreTries = 0, restoreBusy = false;
function restoreWebview() {
  if (restoreBusy || typing() || restoreTries > 12) return;
  restoreBusy = true; restoreTries++;
  const html = document.documentElement, body = document.body;
  const locked = html.classList.contains('sheet-open');
  const y = window.scrollY;
  html.classList.remove('sheet-open');
  const prevMin = body.style.minHeight;
  body.style.minHeight = `calc(100vh + ${y + 4}px)`;
  window.scrollTo(0, y + 2);
  (document.scrollingElement || html).scrollTop = y + 2;
  requestAnimationFrame(() => requestAnimationFrame(() => {
    window.scrollTo(0, y);
    (document.scrollingElement || html).scrollTop = y;
    body.style.minHeight = prevMin;
    if (locked && scrollLocked) html.classList.add('sheet-open');
    restoreBusy = false;
  }));
}
function nudgeViewport() {
  // Viewport-Angabe kurz neu setzen: bringt Safari dazu, die Höhe neu zu berechnen
  const vp = document.querySelector('meta[name=viewport]');
  if (!vp) return;
  const c = vp.getAttribute('content');
  vp.setAttribute('content', c + ', maximum-scale=1');
  requestAnimationFrame(() => { vp.setAttribute('content', c); fixIosGap(); });
}
document.addEventListener('focusin', (e) => {
  if (!isTextField(e.target)) return;
  restoreTries = 0;
  if (!kbArmed) kbBaseH = window.innerHeight; // Höhe ohne Tastatur merken
  setGap(0);
});
window.addEventListener('resize', fixIosGap);
window.visualViewport?.addEventListener('resize', () => setTimeout(fixIosGap, 50));
window.visualViewport?.addEventListener('scroll', () => setTimeout(fixIosGap, 30));
let lastAngle = screen.orientation?.angle ?? window.orientation ?? 0;
window.addEventListener('orientationchange', () => {
  // Nur echtes Drehen des Geräts zählt (nicht das Verkleinern durch die Tastatur)
  const angle = screen.orientation?.angle ?? window.orientation ?? 0;
  if (angle === lastAngle || typing()) return;
  lastAngle = angle; kbArmed = false; kbBaseH = null; setGap(0);
});
document.addEventListener('visibilitychange', () => { if (!document.hidden) setTimeout(fixIosGap, 300); });
document.addEventListener('focusout', (e) => {
  settleViewport();
  if (!isTextField(e.target) || kbBaseH == null) return;
  kbArmed = true; kbClosedAt = Date.now();
  setTimeout(() => { if (!typing()) { nudgeViewport(); fixIosGap(); } }, 120);
  [300, 500, 800, 1200, 2000, 3000].forEach((t) => setTimeout(fixIosGap, t));
});

/* ─── Anzeige-Diagnose (Haus → Daten): zeigt live, was das Gerät über den Bildschirm meldet ─── */
let diagTimer = 0;
function toggleViewportDiag(on = !LS.get('vpdiag', false)) {
  LS.set('vpdiag', on);
  document.getElementById('vpdiag')?.remove();
  clearInterval(diagTimer);
  if (!on) return;
  const box = document.createElement('div');
  box.id = 'vpdiag';
  document.body.appendChild(box);
  const upd = () => {
    const vv = window.visualViewport;
    const dock = document.querySelector('.dock')?.getBoundingClientRect();
    const sw = document.querySelector('.sheet-wrap.open .sheet')?.getBoundingClientRect();
    box.textContent = [
      `iH ${innerHeight}  cH ${document.documentElement.clientHeight}  scr ${screen.width}×${screen.height}`,
      `vv ${vv ? `${Math.round(vv.width)}×${Math.round(vv.height)} top ${Math.round(vv.offsetTop)} scale ${vv.scale.toFixed(2)}` : '–'}`,
      `scrollY ${Math.round(scrollY)}  gap ${getComputedStyle(document.documentElement).getPropertyValue('--ios-gap').trim() || '0'}  over ${vvOverflow()}`,
      `kb ${kbArmed ? 'an' : 'aus'} base ${kbBaseH ?? '–'}  versuche ${restoreTries}  tippt ${typing() ? 'ja' : 'nein'}  app ${navigator.standalone === true || matchMedia('(display-mode: standalone)').matches ? 'ja' : 'nein'}`,
      `Leiste unten ${dock ? Math.round(innerHeight - dock.bottom) : '–'}  Fenster unten ${sw ? Math.round(innerHeight - sw.bottom) : '–'}`,
    ].join('\n');
  };
  upd();
  diagTimer = setInterval(upd, 250);
}
/** Diagnose nur für Nico (Haus-Admin) – andere sehen und nutzen sie nicht */
function syncViewportDiag() {
  const allowed = state.ready && state.me && houseAdmin() === state.me;
  const shown = !!document.getElementById('vpdiag');
  if (allowed && LS.get('vpdiag', false) && !shown) toggleViewportDiag(true);
  if (!allowed && shown) { document.getElementById('vpdiag').remove(); clearInterval(diagTimer); }
}
window.visualViewport?.addEventListener('resize', () => { if (!typing()) settleViewport(); });
/* Handy: Tippt man in einem Fenster (z. B. Kommentare), schiebt das iPhone sonst die ganze Ansicht
   nach oben und das Fenster landet ganz oben. Stattdessen: Fenster genau über der Tastatur halten –
   es rückt nur so weit hoch wie nötig. (Privatchat füllt ohnehin die ganze Höhe und bleibt, wie er ist.) */
/** Fenster weich an die neue Stelle gleiten lassen statt springen (FLIP: alte Lage merken, umstellen, hingleiten) */
// Handys und Tablets (iPad) mit Bildschirmtastatur – PCs mit Maus bleiben unberührt
const TOUCH_MQ = '(hover: none) and (pointer: coarse)';
function glideSheet(wrap, change) {
  const sh = wrap?.querySelector('.sheet');
  if (!sh) { change(); return; }
  // Startpunkt = wo das Fenster gerade SICHTBAR ist (auch mitten in einer laufenden Gleitbewegung)
  const before = sh.getBoundingClientRect().top;
  sh.getAnimations?.().forEach((a) => { if (a.id === 'glide') a.cancel(); });
  change();
  const dy = before - sh.getBoundingClientRect().top;
  if (Math.abs(dy) < 2 || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  // Weiche Kurve, etwa so lang wie die iPhone-Tastatur zum Hochfahren braucht
  sh.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { id: 'glide', duration: 340, easing: 'cubic-bezier(.25, .8, .25, 1)' });
}
function anchorSheetToKeyboard() {
  const vv = window.visualViewport;
  const wrap = document.activeElement?.closest?.('.sheet-wrap:not(.dm-sheet)');
  const pre = (w) => Date.now() - (+w.dataset.preAt || 0) < 900; // gerade beim Antippen vorbereitet
  document.querySelectorAll('.sheet-wrap.kb-anchored').forEach((w) => {
    if (w !== wrap && !pre(w)) glideSheet(w, () => { w.classList.remove('kb-anchored'); w.style.removeProperty('--kb-top'); w.style.removeProperty('--kb-h'); });
  });
  if (!vv || !wrap || !typing() || !matchMedia(TOUCH_MQ).matches) return;
  const open = window.innerHeight - vv.height > 120; // Tastatur sichtbar
  if (!open) { if (wrap.classList.contains('kb-anchored') && !pre(wrap)) glideSheet(wrap, () => wrap.classList.remove('kb-anchored')); return; }
  LS.set('kbH', Math.round(window.innerHeight - vv.height)); // Tastaturhöhe merken – nächstes Mal passt die Vorab-Position genau
  const top = `${Math.round(vv.offsetTop)}px`, h = `${Math.round(vv.height)}px`;
  // Nur umstellen, wenn sich wirklich etwas geändert hat (sonst unnötiges Neuzeichnen = Ruckeln)
  if (wrap.classList.contains('kb-anchored') && wrap.style.getPropertyValue('--kb-top') === top && wrap.style.getPropertyValue('--kb-h') === h) return;
  // Hat das iPhone nur die Ansicht verschoben (gleiche Höhe)? Dann sofort und unsichtbar ausgleichen –
  // das Fenster bleibt so auf dem Bildschirm ruhig stehen, statt mitzuhüpfen.
  if (wrap.classList.contains('kb-anchored') && wrap.style.getPropertyValue('--kb-h') === h) { wrap.style.setProperty('--kb-top', top); return; }
  // Während die Tastatur noch hochfährt, darf das Fenster nur nach oben wandern – nie kurz zurück nach unten
  const curH = parseFloat(wrap.style.getPropertyValue('--kb-h')) || Infinity;
  if (wrap.classList.contains('kb-anchored') && pre(wrap) && Math.round(vv.height) > curH) { wrap.style.setProperty('--kb-top', top); return; }
  glideSheet(wrap, () => {
    wrap.style.setProperty('--kb-top', top);
    wrap.style.setProperty('--kb-h', h);
    wrap.classList.add('kb-anchored');
  });
}
/* Schon beim Antippen (bevor die Tastatur kommt) das Fenster dorthin setzen, wo es über der Tastatur
   sitzen wird. Dann muss das iPhone die Ansicht nicht hochschieben – kein Springen, kein Gegeneinander. */
let lastTapEl = null, lastTapAt = 0;
document.addEventListener('touchend', (e) => { lastTapEl = e.target; lastTapAt = Date.now(); }, { passive: true, capture: true });
function preAnchorSheet(el) {
  if (!isTextField(el)) return;
  if (lastTapEl !== el || Date.now() - lastTapAt > 1000) return; // nur nach echtem Antippen
  const wrap = el.closest?.('.sheet-wrap:not(.dm-sheet)');
  if (!wrap || wrap.classList.contains('kb-anchored') || !matchMedia(TOUCH_MQ).matches) return;
  const kbH = LS.get('kbH', 0) > 120 ? LS.get('kbH') : Math.round(window.innerHeight * 0.46);
  wrap.dataset.preAt = Date.now();
  setTimeout(anchorFrame, 1000); // Tastatur steht: einmal exakt nachjustieren (oder ohne Tastatur wieder normal hinsetzen)
  glideSheet(wrap, () => {
    wrap.style.setProperty('--kb-top', `${Math.round(window.visualViewport?.offsetTop || 0)}px`);
    wrap.style.setProperty('--kb-h', `${Math.max(240, window.innerHeight - kbH)}px`);
    wrap.classList.add('kb-anchored');
  });
}
let anchorRaf = 0, anchorStable = 0, vvSig = '';
const anchorFrame = () => { cancelAnimationFrame(anchorRaf); anchorRaf = requestAnimationFrame(anchorSheetToKeyboard); };
/* Während die Tastatur hoch- oder runterfährt, meldet das iPhone ständig neue Größen. Das Fenster
   wird erst neu gesetzt, wenn sich nichts mehr bewegt (kein Hin- und Herspringen dazwischen). */
const anchorWhenStill = () => {
  clearTimeout(anchorStable);
  const vv = window.visualViewport;
  const sig = vv ? `${Math.round(vv.height)}|${Math.round(vv.offsetTop)}` : '';
  anchorStable = setTimeout(() => {
    const now = vv ? `${Math.round(vv.height)}|${Math.round(vv.offsetTop)}` : '';
    if (now !== sig) return anchorWhenStill(); // bewegt sich noch
    vvSig = now; anchorFrame();
  }, 90);
};
const anchorSoon = () => { anchorWhenStill(); setTimeout(anchorWhenStill, 450); };
window.visualViewport?.addEventListener('resize', anchorWhenStill);
// Verschieben der Ansicht durch das iPhone: im selben Bild ausgleichen (kein Warten)
window.visualViewport?.addEventListener('scroll', () => { panFix(); anchorWhenStill(); });
function panFix() {
  const vv = window.visualViewport;
  const w = document.querySelector('.sheet-wrap.kb-anchored');
  if (vv && w) w.style.setProperty('--kb-top', `${Math.round(vv.offsetTop)}px`);
}
// Beim Tippen in einem Fenster: Milchglas sofort abschalten – das iPhone muss es sonst während
// der Tastatur-Animation ständig neu berechnen (Ruckeln). Sieht fast gleich aus.
document.addEventListener('focusin', (e) => {
  if (isTextField(e.target) && e.target.closest?.('.sheet-wrap')) document.documentElement.classList.add('typing-sheet');
  preAnchorSheet(e.target); // gleich beim Aktivieren, noch bevor die Tastatur hochfährt
  anchorSoon();
});
document.addEventListener('focusout', () => setTimeout(() => {
  if (!typing()) {
    document.documentElement.classList.remove('typing-sheet');
    document.querySelectorAll('.sheet-wrap[data-pre-at]').forEach((w) => delete w.dataset.preAt);
  }
  anchorFrame();
}, 60));
// Während ein Fenster offen ist, darf die Seite dahinter nicht wegrutschen (iOS verschiebt sie beim Tippen)
window.addEventListener('scroll', () => {
  if (!scrollLocked || Math.abs(window.scrollY - lockY) <= 1) return;
  // Tippen in einem Fenster: iPhone schiebt sonst die Seite dahinter weg – und beim Schließen der
  // Tastatur springt sie sichtbar zurück (Ruckeln). Seite sofort festhalten; das Fenster selbst
  // sitzt dank anchorSheetToKeyboard ohnehin über der Tastatur.
  // Beim Tippen nicht gegen das iPhone ansteuern (das ließ das Fenster springen) – nach dem Tippen wird zurückgesetzt
  if (typing() && document.activeElement?.closest?.('.sheet-wrap')) return;
  if (!typing()) settleViewport();
}, { passive: true });
// Tastatur geht zu → Seite dahinter ohne Verzögerung an ihren Platz (kein Nachruckeln)
document.addEventListener('focusout', (e) => {
  if (!scrollLocked || !e.target?.closest?.('.sheet-wrap')) return;
  if (Math.abs(window.scrollY - lockY) > 1) window.scrollTo(0, lockY);
});
document.addEventListener('touchmove', (e) => {
  if (!scrollLocked) return;
  // Schieberegler (z. B. Zoom beim Sticker) und Flächen mit eigener Gestensteuerung nicht blockieren
  if (e.target?.closest?.('input[type=range]')) return;
  // Nächsten Bereich suchen, der wirklich scrollen kann – egal wo der Finger aufsetzt
  // (z. B. auf der Emoji-Auswahl oder den Farbpunkten im Profil). Nur wenn es keinen gibt: blockieren.
  for (let el = e.target; el && el !== document.body; el = el.parentElement) {
    if (el.classList?.contains('sheet-wrap')) break;
    const cs = getComputedStyle(el);
    const canY = /(auto|scroll)/.test(cs.overflowY) && el.scrollHeight > el.clientHeight + 1;
    const canX = /(auto|scroll)/.test(cs.overflowX) && el.scrollWidth > el.clientWidth + 1;
    if (canY || canX || (el.tagName === 'TEXTAREA' && el.scrollHeight > el.clientHeight)) return;
  }
  e.preventDefault();
}, { passive: false });

function openSheet({ title, html, onMount, refresh, onClose }) {
  const wrap = document.createElement('div');
  wrap.className = 'sheet-wrap';
  wrap.innerHTML = `
    <div class="sheet-backdrop"></div>
    <section class="sheet" role="dialog" aria-modal="true" aria-label="${esc(title)}">
      <div class="grabber"></div>
      <header class="sheet-head"><h2>${esc(title)}</h2>
        <button class="icon-btn" data-close aria-label="Schließen">${I.close}</button></header>
      <div class="sheet-body">${html}</div>
    </section>`;
  // Touch-Geräte: kein automatisches Aktivieren von Eingabefeldern (iPhone schiebt sonst das Fenster)
  if (!matchMedia('(hover: hover)').matches) wrap.querySelectorAll('[autofocus]').forEach((x) => x.removeAttribute('autofocus'));
  document.body.appendChild(wrap);
  const panel = $('.sheet', wrap);
  const api = { el: wrap, body: $('.sheet-body', wrap), close, refresh: refresh || null, closed: false };
  function close(fromBack = false) {
    if (api.closed) return;
    api.closed = true;
    // Eigenen Verlaufseintrag wieder entfernen (außer die Zurück-Taste hat ihn schon entfernt)
    if (fromBack !== true && history.state?.vtSheet) { skipPop++; history.back(); }
    try { onClose?.(api); } catch (e) { console.error(e); }
    panel.style.transform = '';
    wrap.classList.remove('open');
    wrap.classList.add('closing');
    setTimeout(() => wrap.remove(), 380);
    sheets.splice(sheets.indexOf(api), 1);
    setTimeout(fixIosGap, 50);
    if (!sheets.length) setTimeout(() => { if (!sheets.length) unlockScroll(); }, 0);
  }
  // Nur schließen, wenn der Finger auch AUF dem Hintergrund angesetzt hat (nicht, wenn das Fenster
  // währenddessen weggerückt ist, z. B. beim Antippen des Eingabefelds über der Tastatur)
  let downOnBackdrop = false;
  wrap.addEventListener('pointerdown', (e) => { downOnBackdrop = e.target.classList.contains('sheet-backdrop'); }, true);
  wrap.addEventListener('click', (e) => {
    if ((e.target.classList.contains('sheet-backdrop') && downOnBackdrop) || e.target.closest('[data-close]')) close();
  });
  // Nach unten wischen zum Schließen
  let y0 = null, dy = 0;
  const head = $('.sheet-head', wrap), grab = $('.grabber', wrap);
  const start = (e) => { y0 = e.clientY; dy = 0; panel.style.transition = 'none'; e.target.setPointerCapture?.(e.pointerId); };
  const move = (e) => { if (y0 == null) return; dy = Math.max(0, e.clientY - y0); panel.style.transform = `translateY(${dy}px)`; };
  const end = () => {
    if (y0 == null) return;
    y0 = null; panel.style.transition = '';
    if (dy > 110) close(); else panel.style.transform = '';
  };
  [head, grab].forEach((el) => {
    el.addEventListener('pointerdown', (e) => { if (!e.target.closest('button')) start(e); });
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
  });
  sheets.push(api);
  // Zurück-Taste/-Geste (Android, Browser) schließt das Fenster statt die ganze App
  try { history.pushState({ ...(history.state || {}), vtSheet: Date.now() }, ''); } catch { /* egal */ }
  lockScroll();
  requestAnimationFrame(() => requestAnimationFrame(() => wrap.classList.add('open')));
  onMount?.(api);
  settleSegs(wrap);
  const first = $('[autofocus]', wrap);
  if (first && matchMedia('(hover: hover)').matches) setTimeout(() => first.focus(), 350);
  return api;
}
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && sheets.length) sheets[sheets.length - 1].close(); });
let skipPop = 0;
window.addEventListener('popstate', (e) => {
  if (skipPop > 0) { skipPop--; return; }
  if (sheets.length) sheets[sheets.length - 1].close(true);
  // Übrig gebliebener Fenster-Eintrag ohne offenes Fenster → einfach weiter zurück
  else if (e.state?.vtSheet) history.back();
});

function confirmSheet(text, ok = 'Löschen', danger = true) {
  return new Promise((resolve) => {
    let done = false;
    const s = openSheet({
      title: 'Sicher?',
      html: `<p class="muted" style="margin:0 0 18px">${esc(text)}</p>
        <div class="sheet-actions"><button class="btn" data-close>Abbrechen</button>
        <button class="btn primary" ${danger ? 'style="background:var(--danger);box-shadow:none"' : ''} id="ok">${esc(ok)}</button></div>`,
      onMount: (api) => { $('#ok', api.el).onclick = () => { done = true; resolve(true); api.close(); }; },
    });
    const orig = s.close;
    s.close = () => { if (!done) resolve(false); orig(); };
    s.el.addEventListener('click', (e) => {
      if (!done && (e.target.classList.contains('sheet-backdrop') || e.target.closest('[data-close]'))) { done = true; resolve(false); }
    }, true);
  });
}

// Merkt sich die letzte Position je Umschalter, damit die Linse nach dem Neuzeichnen
// von der alten zur neuen Position gleitet statt zu springen.
const segPos = {};
function segmented(items, current, act) {
  const i = Math.max(0, items.findIndex(([v]) => v === current));
  const key = act !== 'noop' ? act : null;
  const from = key && segPos[key] != null && segPos[key] < items.length ? segPos[key] : i;
  if (key) segPos[key] = i;
  return `<div class="seg" style="--n:${items.length};--i:${from}" data-i="${i}" role="tablist"><span class="thumb"><span class="thumb-glass"></span></span>${items
    .map(([v, l]) => `<button role="tab" aria-selected="${v === current}" class="${v === current ? 'on' : ''}" data-act="${act}" data-v="${esc(v)}">${l}</button>`)
    .join('')}</div>`;
}
/** Nach dem Neuzeichnen: Linsen von der alten zur neuen Position gleiten lassen */
function settleSegs(root = document) {
  const segs = $$('.seg[data-i]', root).filter((x) => x.style.getPropertyValue('--i').trim() !== x.dataset.i);
  if (!segs.length) return;
  requestAnimationFrame(() => requestAnimationFrame(() => segs.forEach((x) => x.style.setProperty('--i', x.dataset.i))));
}

/** Ziehen der Linse in jedem Umschalter – wie in der Navigationsleiste */
(function segDrag() {
  let d = null;
  const geom = (seg) => {
    const n = +getComputedStyle(seg).getPropertyValue('--n') || $$('button', seg).length;
    const w = (seg.clientWidth - 8) / n;
    return { n, w };
  };
  document.addEventListener('pointerdown', (e) => {
    const seg = e.target.closest('.seg');
    if (!seg || e.button > 0) return;
    const { w } = geom(seg);
    const i = +getComputedStyle(seg).getPropertyValue('--i') || 0;
    d = { seg, id: e.pointerId, x0: e.clientX, start: i * w, w, dragging: false, x: i * w };
    seg.classList.add('pressed');
  });
  document.addEventListener('pointermove', (e) => {
    if (!d || e.pointerId !== d.id) return;
    const dx = e.clientX - d.x0;
    if (!d.dragging) {
      if (Math.abs(dx) < 8) return;
      d.dragging = true;
      d.seg.classList.add('dragging');
      try { d.seg.setPointerCapture(e.pointerId); } catch { /* egal */ }
      // Linse dort anfassen, wo der Finger ist
      const r = d.seg.getBoundingClientRect();
      const fingerX = e.clientX - r.left - 4;
      if (fingerX < d.start || fingerX > d.start + d.w) d.start = Math.max(0, Math.min(fingerX - d.w / 2, (geom(d.seg).n - 1) * d.w));
      d.x0 = e.clientX;
      haptic(5);
    }
    const { n, w } = geom(d.seg);
    d.x = Math.max(0, Math.min((n - 1) * w, d.start + (e.clientX - d.x0)));
    $('.thumb', d.seg).style.transform = `translateX(${d.x}px)`;
    const hi = Math.round(d.x / w);
    $$('button', d.seg).forEach((b, k) => b.classList.toggle('hover', k === hi));
  });
  const end = (e, cancel) => {
    if (!d || e.pointerId !== d.id) return;
    const { seg, dragging, x } = d;
    d = null;
    seg.classList.remove('pressed');
    if (!dragging) return; // normales Tippen → der Klick übernimmt
    const { w } = geom(seg);
    const btns = $$('button', seg);
    const idx = Math.max(0, Math.min(btns.length - 1, Math.round(x / w)));
    btns.forEach((b) => b.classList.remove('hover'));
    seg.classList.remove('dragging');
    $('.thumb', seg).style.transform = '';
    seg.style.setProperty('--i', idx);
    const swallow = (ev) => { ev.stopPropagation(); ev.preventDefault(); };
    seg.addEventListener('click', swallow, { capture: true, once: true }); // Geister-Klick nach dem Ziehen verhindern
    setTimeout(() => seg.removeEventListener('click', swallow, { capture: true }), 400);
    if (!cancel && !btns[idx].classList.contains('on')) {
      const act = btns[idx].dataset.act;
      if (act && act !== 'noop') segPos[act] = idx;
      seg.removeEventListener('click', swallow, { capture: true });
      btns[idx].click();
    }
  };
  document.addEventListener('pointerup', (e) => end(e, false));
  document.addEventListener('pointercancel', (e) => end(e, true));
  // Auswahl ohne eigene Aktion (z. B. in Formularen): beim Antippen die Linse zum Knopf bewegen
  document.addEventListener('click', (e) => {
    const b = e.target.closest('.seg button[data-act="noop"]');
    if (!b) return;
    e.preventDefault(); // im Formular nicht abschicken
    const seg = b.parentElement, btns = $$('button', seg), i = btns.indexOf(b);
    seg.style.setProperty('--i', i);
    seg.dataset.i = i;
    btns.forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-selected', x === b); });
  }, true);
})();

const toggle = (id, label, checked) => `<label class="toggle-row" for="${id}"><span>${label}</span><span class="switch"><input type="checkbox" id="${id}" ${checked ? 'checked' : ''}><span></span></span></label>`;

/* ═══════════════════════════════════════════════════════════════════════════
   Tab-Leiste mit verschiebbarer Liquid-Glass-Linse
   ═══════════════════════════════════════════════════════════════════════════ */
function buildTabbar() {
  const bar = $('#tabbar');
  bar.insertAdjacentHTML('beforeend', TABS.map((t) =>
    `<button class="tab" data-tab="${t.id}" aria-label="${t.label}" title="${t.label}">${t.icon}</button>`).join(''));

  // Die Linse: äußeres Element verschiebt (translateX), inneres Glas skaliert.
  // Getrennt, damit Ziehen (direkt, ohne Verzögerung) und Größe (federnd) sich nicht stören.
  const lens = $('#lens');
  const tabs = () => $$('.tab', bar);
  const activeIdx = () => Math.max(0, TABS.findIndex((t) => t.id === state.tab));
  // Senkrecht (iPad/Tablet/PC: Leiste rechts) oder waagerecht (Handy: Leiste unten)
  const VERT = matchMedia(DOCK_VERTICAL_MQ);
  const vert = () => VERT.matches && !document.documentElement.classList.contains('phone-ua');
  const along = (e) => (vert() ? e.clientY : e.clientX);
  const start = (r) => (vert() ? r.top : r.left);
  let barLen = 0; // gemerkte Größe – neu gemessen nur, wenn sich die Leiste wirklich ändert
  const len = () => barLen || (barLen = vert() ? bar.clientHeight : bar.clientWidth);
  let lensX = 0;
  const setX = (x) => { lensX = x; lens.style.transform = vert() ? `translate3d(0,${x}px,0)` : `translate3d(${x}px,0,0)`; };
  const geom = () => {
    const n = tabs().length;
    const pad = 4;
    return { pad, n, w: (len() - pad * 2) / n };
  };
  let lensKey = '';
  const placeLens = (idx, animate = true) => {
    const { pad, w } = geom();
    lensKey = `${idx}|${barLen}|${vert()}`;
    if (vert()) { lens.style.height = `${w}px`; lens.style.width = ''; } else { lens.style.width = `${w}px`; lens.style.height = ''; }
    if (!animate) lens.classList.add('no-anim');
    setX(pad + idx * w);
    if (!animate) { void lens.offsetWidth; lens.classList.remove('no-anim'); }
  };

  let down = null, dragging = false, hoverIdx = -1, raf = 0, pendingX = null;
  const idxAt = (pos) => {
    const r = bar.getBoundingClientRect();
    const { pad, w, n } = geom();
    return Math.max(0, Math.min(n - 1, Math.floor((pos - start(r) - pad) / w)));
  };
  new ResizeObserver(() => { if (!dragging) placeLens(activeIdx(), false); }).observe(bar);
  VERT.addEventListener?.('change', () => placeLens(activeIdx(), false));

  const setHover = (hi) => {
    if (hi === hoverIdx) return;
    hoverIdx = hi;
    tabs().forEach((t, i) => t.classList.toggle('hover', i === hi));
    if (dragging && hi >= 0) haptic(4);
  };
  bar.addEventListener('pointerdown', (e) => {
    if (e.button > 0) return;
    down = { x: along(e), idx: idxAt(along(e)), id: e.pointerId, offset: 0 };
    dragging = false;
    bar.classList.add('pressed');
    try { bar.setPointerCapture(e.pointerId); } catch { /* egal */ }
  });
  bar.addEventListener('pointermove', (e) => {
    if (!down || e.pointerId !== down.id) return;
    const r = bar.getBoundingClientRect();
    const { pad, w } = geom();
    if (!dragging) {
      if (Math.abs(along(e) - down.x) < 8) return;
      dragging = true;
      // Linse dort „anfassen“, wo der Finger sie gerade hält – kein Springen
      down.offset = (down.x - start(r)) - lensX;
      if (down.offset < 0 || down.offset > w) down.offset = w / 2;
      bar.classList.add('dragging');
      haptic(5);
    }
    pendingX = Math.max(pad, Math.min(len() - pad - w, along(e) - start(r) - down.offset));
    if (!raf) raf = requestAnimationFrame(() => { raf = 0; if (pendingX != null && dragging) setX(pendingX); });
    setHover(idxAt(start(r) + pendingX + w / 2));
  });
  const finish = (e, cancel) => {
    if (!down || (e && e.pointerId !== down.id)) return;
    const { w } = geom();
    const r = bar.getBoundingClientRect();
    const x = pendingX != null ? pendingX : lensX;
    const idx = cancel ? activeIdx() : dragging ? idxAt(start(r) + x + w / 2) : down.idx;
    cancelAnimationFrame(raf); raf = 0; pendingX = null;
    const dragged = dragging;
    if (dragged) setX(x);
    down = null; dragging = false;
    setHover(-1);
    bar.classList.remove('dragging', 'pressed');
    // Nach dem Ziehen immer sauber auf den Ziel-Reiter einrasten – auch wenn es derselbe Reiter bleibt
    if (dragged) { lensKey = ''; requestAnimationFrame(() => placeLens(idx, true)); }
    switchTab(TABS[idx].id);
  };
  bar.addEventListener('pointerup', (e) => finish(e, false));
  bar.addEventListener('pointercancel', (e) => finish(e, true));
  bar.addEventListener('lostpointercapture', (e) => { if (down) finish(e, !dragging); });
  bar.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') { const t = e.target.closest('.tab'); if (t) { e.preventDefault(); switchTab(t.dataset.tab); } }
  });

  // Lichtbrechung per SVG-Filter (gab es nur in Chrome) ist abgeschaltet: Chrome rechnet sie beim Ziehen der Leiste
  // in jedem Bild ohne Grafikchip – das ließ die Leiste ruckeln. Die Linse nutzt jetzt überall den normalen Weichzeichner.

  let placed = false;
  // Leiste ändert ihre Größe (Drehen, Fenster, Wechsel unten/rechts) → neu messen und Regler setzen
  tabbarResized = () => { barLen = 0; lensKey = ''; if (!dragging) placeLens(activeIdx(), false); };
  try { new ResizeObserver(() => tabbarResized()).observe(bar); } catch { addEventListener('resize', () => tabbarResized()); }
  syncTabbar = () => {
    const ai = activeIdx();
    tabs().forEach((t, i) => { t.classList.toggle('active', i === ai); t.setAttribute('aria-current', i === ai ? 'page' : 'false'); });
    // Regler nur bewegen, wenn sich Tab oder Leistengröße geändert haben (sonst kein Layout-Zwang)
    if (!dragging && (!placed || lensKey !== `${ai}|${len()}|${vert()}`)) placeLens(ai, placed);
    placed = true;
    const open = myOpenTasks().filter((t) => t.due && t.due <= today()).length;
    const tb = tabs()[1];
    let b = $('.badge', tb);
    if (open) { if (!b) { b = document.createElement('i'); b.className = 'badge'; tb.appendChild(b); } b.textContent = open; } else b?.remove();
  };
}
let syncTabbar = () => {};
let tabbarResized = () => {};
/** Ab Tablet-Größe (breit UND hoch genug – also nicht Handy quer): Navigationsleiste senkrecht rechts */
const DOCK_VERTICAL_MQ = '(min-width: 700px) and (min-height: 500px)';

let tabRender = 0;
function switchTab(id) {
  if (state.tab !== id) {
    haptic(6);
    state.tab = id;
    LS.set('tab', id);
    // Erst die Linse losgleiten lassen, dann (zwei Frames später) den neuen Inhalt aufbauen –
    // so ruckelt die Animation nicht, während die Seite neu gezeichnet wird.
    syncTabbar();
    cancelAnimationFrame(tabRender);
    tabRender = requestAnimationFrame(() => {
      tabRender = requestAnimationFrame(() => { window.scrollTo({ top: 0 }); renderNow(true); });
    });
  } else {
    window.scrollTo({ top: 0, behavior: 'smooth' });
    syncTabbar();
  }
}

function onFab() {
  haptic(8);
  if (state.tab === 'tasks') return taskSheet();
  if (state.tab === 'trash') return binSheet();
  if (state.tab === 'board') return composeSheet('post');
  openSheet({
    title: 'Neu erstellen',
    html: `<div class="menu-list">
      <button data-new="task">${I.tasks}<span>Aufgabe<span class="desc">Was muss erledigt werden?</span></span></button>
      <button data-new="post">${I.board}<span>Beitrag<span class="desc">Etwas im Social Hub posten</span></span></button>
      <button data-new="photo">${I.photo}<span>Foto / Video<span class="desc">Bilder und Clips mit allen teilen</span></span></button>
      <button data-new="voice">${I.mic}<span>Sprachnachricht<span class="desc">Einfach draufsprechen</span></span></button>
      <button data-new="poll">${I.chart}<span>Umfrage<span class="desc">Alle abstimmen lassen</span></span></button>
      <button data-new="draw"><span class="mi-emo" aria-hidden="true">🎨</span><span>Montagsmaler<span class="desc">Etwas malen, alle anderen raten</span></span></button>
      <button data-new="defect"><span class="mi-emo" aria-hidden="true">🔧</span><span>Mangel melden<span class="desc">Etwas ist kaputt? Mit Foto melden</span></span></button>
      <button data-new="appt">${I.cal}<span>Termin<span class="desc">Gemeinsam oder persönlich, auch Feiern mit Zu- und Absagen</span></span></button>
    </div>`,
    onMount: (api) => api.body.addEventListener('click', (e) => {
      const b = e.target.closest('[data-new]');
      if (!b) return;
      api.close();
      const t = b.dataset.new;
      // Foto-Auswahl direkt im Tipp öffnen (iOS erlaubt den Dateidialog nur dort)
      if (t === 'photo') composeSheet('photo');
      else setTimeout(() => (t === 'task' ? taskSheet() : t === 'appt' ? apptSheet() : t === 'defect' ? defectSheet() : t === 'draw' ? mmDrawSheet() : composeSheet(t)), 120);
    }),
  });
}

/* ═══════════════════════════════════════════════════════════════════════════
   Rendering
   ═══════════════════════════════════════════════════════════════════════════ */
let queued = false, lastViewHtml = '';
function render() {
  if (queued) return;
  queued = true;
  requestAnimationFrame(() => { queued = false; renderNow(false); });
}
function renderNow(animate) {
  if (!state.ready) return;
  ensureDmSub();
  refilterTasks();
  syncViewportDiag();
  markChatTasksPrivate();
  const v = $('#view');
  let html;
  try { html = VIEWS[state.tab](); } catch (e) {
    // Ein Fehler in einer Ansicht darf nie die ganze App lahmlegen
    reportError(e, `Ansicht ${state.tab}`);
    html = `<div class="card empty" style="margin-top:24px"><div class="big">😕</div>Diese Seite konnte gerade nicht angezeigt werden.<br><button class="btn primary" style="margin-top:12px" onclick="location.reload()">Neu laden</button></div>`;
  }
  // Unveränderter Inhalt → Seite stehen lassen (spart das komplette Neu-Aufbauen samt Glas-Effekten)
  if (!animate && html === lastViewHtml && v.firstChild) { syncTabbar(); syncSnow(); refreshSheets(); return; }
  lastViewHtml = html;
  v.innerHTML = html;
  const ns = $('.news-scroll', v);
  if (ns && newsScrollTop) { ns.scrollTop = newsScrollTop; ns.classList.toggle('more', ns.scrollTop + ns.clientHeight < ns.scrollHeight - 4); }
  syncTabbar();
  syncSnow();
  updateVoiceUI();
  hydrateMedia();
  hydrateFx(v);
  nyeTick();
  settleSegs(v);
  refreshSheets();
}
/** Offene Fenster aktualisieren – ein Fehler in einem Fenster stört die anderen nicht */
function refreshSheets() {
  for (const s of [...sheets]) { try { s.refresh?.(s); } catch (e) { reportError(e, 'Fenster'); } }
}

const ADD_LABEL = { home: 'Neu erstellen', tasks: 'Neue Aufgabe', trash: 'Neue Tonne', board: 'Neuer Beitrag' };
const header = (eyebrow, title) => `
  <header class="top">
    <div class="top-text"><p class="eyebrow">${eyebrow}</p><h1>${title}</h1></div>
    <div class="top-actions">
      ${ADD_LABEL[state.tab] ? `<button class="add-btn" data-act="add" aria-label="${ADD_LABEL[state.tab]}">${I.plus}</button>` : ''}
      <button class="add-btn dm-btn" data-act="dms" aria-label="Nachrichten${dmUnread() ? ` (${dmUnread()} ungelesen)` : ''}">${I.dm}${dmUnread() ? `<b class="badge">${dmUnread()}</b>` : ''}</button>
      <button class="me-btn" data-act="profile" aria-label="Mein Profil">${avatar(state.me, 42)}</button>
    </div>
  </header>`;


function localBanner() {
  if (store?.mode !== 'local') return '';
  return `<div class="banner">${I.cloud}<span class="banner-txt">Lokaler Modus – die Daten sind nur auf diesem Gerät.</span><button data-act="cloud">Synchronisieren</button></div>`;
}

/* ─── Aufgaben-Logik ─────────────────────────────────────────────────────── */
/** Private Aufgaben (im Privatchat zugeteilt) sehen nur die beiden Beteiligten */
const taskVisible = (t) => !t.private || t.createdBy === state.me || t.assignee === state.me;
let tasksRaw = null, tasksFor = null;
function refilterTasks(force = false) {
  if (!tasksRaw || (!force && tasksFor === state.me)) return;
  tasksFor = state.me;
  state.tasks = tasksRaw.filter(taskVisible);
}
/** Empfänger:innen einer Mitteilung zu einer Aufgabe: bei privaten nur die andere beteiligte Person */
const taskAudience = (t) => (t?.private ? [t.createdBy, t.assignee].filter((x) => x && x !== state.me) : null);
const openTasks = () => state.tasks.filter((t) => !t.done);
const myOpenTasks = () => openTasks().filter((t) => t.assignee === state.me || (!t.assignee && !(isPartTask(t) && partsOf(t).includes(state.me))));
/* ─── Aufgaben „für alle“: erst erledigt, wenn jede:r im Haus ihren/seinen Teil abgehakt hat ─── */
const isPartTask = (t) => !!t && !t.assignee && !t.private && t.everyone !== false && state.members.length > 1;
const partsOf = (t) => (Array.isArray(t.parts) ? t.parts : []);
/** Wer muss noch mitmachen? Alle im Haus – außer wer am Fälligkeitstag abwesend ist */
const partNeeded = (t) => { const ids = memberIds(); const here = ids.filter((id) => !awayOn(id, t.due || today())); return here.length ? here : ids; };
const partMissing = (t) => partNeeded(t).filter((id) => !partsOf(t).includes(id));
/** Übersicht im Aufgabenfenster: Fortschritt + jede Person mit Status */
function partPanel(t) {
  const need = partNeeded(t), done = need.filter((x) => partsOf(t).includes(x));
  const order = [...done, ...need.filter((x) => !done.includes(x))];
  return `<div class="part-panel">
    <div class="pp-head"><b>👥 Für alle</b><span class="pp-count">${done.length} von ${need.length} fertig</span></div>
    <div class="pp-bar"><i style="width:${need.length ? (done.length / need.length) * 100 : 0}%"></i></div>
    <div class="pp-list">${order.map((id) => { const ok = done.includes(id); return `<div class="pp-person ${ok ? 'ok' : ''}">${avatar(id, 26)}<span class="pp-name">${nameHtml(id, id === state.me ? 'Du' : dn(id))}</span><span class="pp-state">${ok ? '✓ Erledigt' : 'Offen'}</span></div>`; }).join('')}</div>
    <p class="small muted pp-hint">Die Aufgabe ist erledigt, sobald alle ihren Teil abgehakt haben.</p>
  </div>`;
}
function partInfo(t) {
  if (!isPartTask(t) || t.done) return '';
  const need = partNeeded(t), done = need.filter((id) => partsOf(t).includes(id)).length;
  return `<span class="pill parts ${partsOf(t).includes(state.me) ? 'mine' : ''}" title="Jede:r hakt den eigenen Teil ab">👥 ${done}/${need.length}${partsOf(t).includes(state.me) ? ' · dein Teil ✓' : ''}</span>`;
}
const sortTasks = (a, b) => (a.due || '9999') .localeCompare(b.due || '9999') || (b.important ? 1 : 0) - (a.important ? 1 : 0) || (a.createdAt || 0) - (b.createdAt || 0);
function nextDue(due, rep, monthDay) {
  const d = parseISO(due || today());
  if (rep === 'daily') d.setDate(d.getDate() + 1);
  else if (rep === 'weekly') d.setDate(d.getDate() + 7);
  else if (rep === 'biweekly') d.setDate(d.getDate() + 14);
  else if (rep === 'monthly') {
    // Monatlich: gleicher Tag im nächsten Monat – gibt es den nicht (31. → Februar), den letzten Tag nehmen.
    // monthDay merkt sich den ursprünglichen Tag, damit es nach Februar wieder der 31. wird.
    const want = monthDay || d.getDate();
    const y = d.getFullYear(), m = d.getMonth() + 1;
    const last = new Date(y, m + 1, 0).getDate();
    return iso(new Date(y, m, Math.min(want, last)));
  }
  return iso(d);
}
function toggleTask(id) {
  const t = state.tasks.find((x) => x.id === id);
  if (!t) return;
  haptic(12);
  if (isPartTask(t)) return togglePart(t);
  if (!t.done && t.repeat && t.repeat !== 'none') {
    const ids = membersSorted().map((m) => m.id);
    const md = t.repeat === 'monthly' ? (t.monthDay || parseISO(t.due || today()).getDate()) : undefined;
    let nd = nextDue(t.due, t.repeat, md);
    while (nd <= today()) nd = nextDue(nd, t.repeat, md);
    mutate('tasks', id, (cur) => {
      const cmd = cur.repeat === 'monthly' ? (cur.monthDay || parseISO(cur.due || today()).getDate()) : undefined;
      let due = nextDue(cur.due, cur.repeat, cmd);
      while (due <= today()) due = nextDue(due, cur.repeat, cmd);
      let assignee = cur.assignee;
      if (cur.rotate && assignee && ids.length) {
        // reihum weitergeben – wer zum Fälligkeitstag abwesend ist, wird übersprungen
        let k = ids.indexOf(assignee);
        for (let n = 0; n < ids.length; n++) { k = (k + 1) % ids.length; if (!awayOn(ids[k], due)) break; }
        assignee = ids[k];
      }
      const history = [{ by: state.me, at: Date.now() }, ...(cur.history || [])].slice(0, 30);
      return { ...cur, due, assignee, history, lastDoneBy: state.me, lastDoneAt: Date.now(), ...(cmd ? { monthDay: cmd } : {}) };
    });
    toast(`✓ Erledigt – nächstes Mal ${fmtDay(nd)}`);
    if (!t.private || taskAudience(t).length) emit('task_done', { title: `✅ ${myName()} hat eine Aufgabe erledigt`, body: t.title, tab: 'tasks', to: taskAudience(t) });
  } else {
    mutate('tasks', id, (cur) => ({ ...cur, done: !cur.done, doneBy: cur.done ? null : state.me, doneAt: cur.done ? null : Date.now() }));
    if (!t.done) {
      toast('✓ Erledigt – super!');
      if (!t.private || taskAudience(t).length) emit('task_done', { title: `✅ ${myName()} hat eine Aufgabe erledigt`, body: t.title, tab: 'tasks', to: taskAudience(t) });
    }
  }
}

/** Eigenen Teil einer Aufgabe „für alle“ abhaken bzw. zurücknehmen */
function togglePart(t) {
  const mineDone = partsOf(t).includes(state.me);
  // Bereits ganz erledigt (einmalige Aufgabe) → wieder öffnen, mein Teil wird zurückgenommen
  if (t.done || mineDone) {
    mutate('tasks', t.id, (cur) => {
      const i = (cur.history || []).findIndex((h) => h.part && h.by === state.me);
      return { ...cur, done: false, doneBy: null, doneAt: null, doneByAll: false, parts: partsOf(cur).filter((x) => x !== state.me), history: (cur.history || []).filter((_, k) => k !== i) };
    });
    return toast('↩️ Dein Teil ist wieder offen');
  }
  const willFinish = partMissing(t).filter((x) => x !== state.me).length === 0;
  const isRepeat = t.repeat && t.repeat !== 'none';
  let nd = null;
  mutate('tasks', t.id, (cur) => {
    const history = [{ by: state.me, at: Date.now(), part: true }, ...(cur.history || [])].slice(0, 60);
    const parts = [...new Set([...partsOf(cur), state.me])];
    if (!partNeeded(cur).every((x) => parts.includes(x))) return { ...cur, parts, history };
    // Alle fertig → Aufgabe erledigt (wiederkehrend: nächster Termin, Teile zurücksetzen)
    if (cur.repeat && cur.repeat !== 'none') {
      const cmd = cur.repeat === 'monthly' ? (cur.monthDay || parseISO(cur.due || today()).getDate()) : undefined;
      let due = nextDue(cur.due, cur.repeat, cmd);
      while (due <= today()) due = nextDue(due, cur.repeat, cmd);
      nd = due;
      return { ...cur, due, parts: [], history, lastDoneBy: state.me, lastDoneAt: Date.now(), ...(cmd ? { monthDay: cmd } : {}) };
    }
    return { ...cur, parts, history, done: true, doneBy: state.me, doneAt: Date.now(), doneByAll: true };
  });
  if (willFinish) {
    toast(isRepeat && nd ? `🎉 Alle haben ihren Teil erledigt – nächstes Mal ${fmtDay(nd)}` : '🎉 Alle haben ihren Teil erledigt – Aufgabe erledigt!');
    emit('task_done', { title: `🎉 Alle haben „${t.title}“ erledigt`, body: `${myName()} hat als Letzte:r den eigenen Teil abgehakt`, tab: 'tasks' });
  } else {
    const left = partMissing(t).filter((x) => x !== state.me);
    toast(`✓ Dein Teil ist erledigt – noch offen: ${left.map((x) => dn(x)).join(', ')}`, 3500);
    emit('task_done', { title: `✅ ${myName()} hat den eigenen Teil erledigt`, body: `${t.title} · noch offen: ${left.length}`, tab: 'tasks', to: left });
  }
}

function dueInfo(t) {
  if (!t.due) return '';
  const n = daysBetween(today(), t.due);
  const cls = t.done ? '' : n < 0 ? 'red' : n === 0 ? 'orange' : n <= 2 ? 'blue' : '';
  const label = n < 0 && !t.done ? `${fmtDay(t.due)} · überfällig` : fmtDay(t.due);
  return `<span class="pill ${cls}">${I.cal}${esc(label)}</span>`;
}

/* ─── An überfällige Aufgaben erinnern ──────────────────────────────────────
   Bei überfälligen Aufgaben anderer gibt es einen 🔔-Knopf. Erinnert werden die Zuständigen
   (bei „Alle ihren Teil“: alle, die ihren Teil noch nicht abgehakt haben). Höchstens alle 6 Stunden je Aufgabe. */
const NUDGE_GAP = 6 * 3600e3;
const isOverdue = (t) => !!t && !t.done && !!t.due && t.due < today();
function nudgeTargets(t) {
  if (!isOverdue(t)) return [];
  if (t.assignee) return t.assignee !== state.me && member(t.assignee) ? [t.assignee] : [];
  if (isPartTask(t)) return partNeeded(t).filter((id) => id !== state.me && !partsOf(t).includes(id));
  return [];
}
const nudgeNames = (ids) => (ids.length > 2 ? `${ids.length} Personen` : ids.map((id) => dn(id)).join(' und '));
function nudgeTask(id) {
  const t = state.tasks.find((x) => x.id === id);
  const to = nudgeTargets(t);
  if (!to.length) return toast('Hier gibt es niemanden zu erinnern');
  const last = t.nudge?.at || 0;
  if (Date.now() - last < NUDGE_GAP) return toast(`⏳ ${t.nudge.by === state.me ? 'Du hast' : `${dn(t.nudge.by)} hat`} ${relTime(last)} schon erinnert`);
  haptic([10, 40, 10]);
  const at = Date.now();
  mutate('tasks', id, (x) => ({ ...x, nudge: { by: state.me, at } }));
  emit('task_nudge', { title: `🔔 ${myName()} erinnert dich an eine Aufgabe`, body: `„${snippet(t.title, 90)}“ war am ${fmt(t.due, { day: 'numeric', month: 'long' })} fällig.`, to, tab: 'tasks', tag: `nudge-${id}` });
  toast(`🔔 ${nudgeNames(to)} ${to.length === 1 ? 'wurde' : 'wurden'} erinnert`);
}

/** Aufgabenzeile. home: auf der Startseite ohne Abhak-Knopf (wurde zu oft aus Versehen getroffen) */
function taskRow(t, { home = false } = {}) {
  const part = isPartTask(t) && !t.done, myPart = part && partsOf(t).includes(state.me);
  return `<div class="list-item task ${t.done ? 'done' : ''} ${home ? 'home-task' : ''} ${myPart ? 'my-part' : ''}">
    ${home ? `<span class="task-dot ${t.important ? 'imp' : ''}" aria-hidden="true"></span>` : `<button class="check ${t.done || myPart ? 'on' : ''} ${myPart ? 'part' : ''}" data-act="task-toggle" data-id="${t.id}" aria-label="${t.done ? 'Wieder öffnen' : myPart ? 'Meinen Teil wieder öffnen' : part ? 'Meinen Teil erledigen' : 'Erledigen'}">${I.check}</button>`}
    <button class="main" data-act="task-edit" data-id="${t.id}" style="text-align:left">
      <div class="title">${t.important ? `<span class="star">★</span> ` : ''}${esc(t.title)}${t.private ? ' <span class="pill priv" title="Nur ihr beide seht diese Aufgabe">🔒 Privat</span>' : ''}</div>
      <div class="sub">${t.done
        ? `<span>✓ ${t.doneByAll ? 'Alle' : esc(nameOf(t.doneBy))} · ${relTime(t.doneAt || Date.now())}</span>`
        : `${partInfo(t)}${dueInfo(t)}${t.repeat && t.repeat !== 'none' ? `<span class="pill">${I.repeat}${REPEAT[t.repeat]}${t.rotate ? ' · reihum' : ''}</span>` : ''}${t.notes ? `<span>${esc(t.notes.slice(0, 60))}${t.notes.length > 60 ? '…' : ''}</span>` : ''}`}
      </div>
    </button>
    ${!home && nudgeTargets(t).length ? `<button class="icon-btn nudge-btn" data-act="task-nudge" data-id="${t.id}" aria-label="An die Aufgabe erinnern" title="Erinnern">🔔</button>` : ''}
    ${avatar(t.assignee || 'all', 30)}
  </div>`;
}

/* ─── Müll-Logik ─────────────────────────────────────────────────────────── */
const memberIds = () => membersSorted().map((m) => m.id);
/** Früher automatisch angelegte Beispiel-Tonnen ohne echte Termine still entfernen */
let exampleCleanupDone = false;
function removeExampleBins() {
  if (exampleCleanupDone) return;
  const ex = exampleBins();
  if (!ex.length) return;
  exampleCleanupDone = true;
  ex.forEach((b) => removeDoc('trash', b.id));
}
/** Die früher per „Standard-Tonnen anlegen“ erzeugten, nie angepassten Beispiel-Tonnen */
function exampleBins() {
  const names = DEFAULT_BINS.map((b) => b.name);
  const ex = state.trash.filter((b) => names.includes(b.name) && b.mode === 'interval' && +b.interval === 2
    && !(b.dates || []).length && !b.importedBy && !(b.members || []).length && b.createdAt);
  if (ex.length !== DEFAULT_BINS.length || new Set(ex.map((b) => b.name)).size !== ex.length) return [];
  const t = ex.map((b) => b.createdAt);
  return Math.max(...t) - Math.min(...t) < 5000 ? ex : [];
}
const awayOn = (id, date) => isAway(member(id), date);
const binWho = (bin, p) => binWhoRaw(bin, p, memberIds(), awayOn);
/** scope: 'mine' = nur Tonnen, die für mich gelten; 'all' = alle */
function pickups(from, to, scope = 'all') {
  const out = [];
  for (const bin of state.trash) {
    if (scope === 'mine' && !binAppliesTo(bin, state.me)) continue;
    for (const p of binDates(bin, from, to)) out.push({ bin, date: p.date, who: binWho(bin, p), done: doneInfo(bin, p.date) });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.bin.name.localeCompare(b.bin.name));
}
function binFor(bin) {
  const ms = (bin.members || []).filter(member);
  if (!ms.length) return 'ganzes Haus';
  return ms.map((id) => (id === state.me ? 'dich' : dn(id))).join(', ');
}
/** Das Bestätigungsfeld: für alle sichtbar, wer die Tonne wann rausgestellt hat */
function confirmBox(p) {
  const d = p.done;
  return `<button class="confirm ${d ? 'on' : ''}" data-act="bin-done" data-id="${p.bin.id}" data-date="${p.date}" aria-pressed="${!!d}">
    <span class="box">${I.check}</span>
    <span class="ctext">${d
      ? `<b>Rausgestellt</b> von ${d.by === state.me ? 'dir' : esc(nameOf(d.by))}${d.at ? ` · ${daysBetween(iso(new Date(d.at)), today()) ? fmtDay(iso(new Date(d.at))) + ', ' : ''}${clock(d.at)} Uhr` : ''}`
      : 'Tippen, wenn die Tonne draußen steht'}</span>
    ${d ? avatar(d.by, 24) : ''}
  </button>`;
}
function binSchedule(bin) {
  if (bin.mode === 'dates') {
    const n = (bin.dates || []).filter((d) => d >= today()).length;
    return n ? `${plural(n, 'Termin', 'Termine')} geplant` : 'Keine kommenden Termine';
  }
  if (!bin.start) return 'Noch kein Rhythmus';
  const i = +bin.interval || 1;
  return `${i === 1 ? 'Jede Woche' : `Alle ${i} Wochen`} ${fmt(bin.start, { weekday: 'long' })}s`;
}
async function toggleBinDone(id, date) {
  const bin = state.trash.find((b) => b.id === id);
  const d = bin && doneInfo(bin, date);
  if (d && d.by !== state.me && !(await confirmSheet(`${nameOf(d.by)} hat das bestätigt. Bestätigung wirklich zurücknehmen?`, 'Zurücknehmen'))) return;
  haptic(d ? 8 : 18);
  if (!d) {
    toast(`✓ ${bin?.name || 'Tonne'} ist draußen – danke! 🙌`);
    if (bin) emit('bin_done', { title: `🗑️ ${bin.name} ist draußen`, body: `${myName()} hat die Tonne rausgestellt ✓`, to: (bin.members || []).length ? bin.members : null, tab: 'trash', tag: `bin-${bin.id}-${date}` });
  }
  mutate('trash', id, (b) => {
    const done = { ...(b.done || {}) };
    if (done[date]) delete done[date]; else done[date] = { by: state.me, at: Date.now() };
    const cutoff = addDays(today(), -400);
    Object.keys(done).forEach((d) => { if (d < cutoff) delete done[d]; });
    return { ...b, done };
  });
}
/** Reiter „Erledigt“: alle bereits rausgestellten Tonnen – neueste zuerst, nach Monaten gruppiert */
function binDoneHistory(scope) {
  const items = [];
  for (const bin of state.trash) {
    if (scope === 'mine' && !binAppliesTo(bin, state.me)) continue;
    for (const date of Object.keys(bin.done || {})) { const d = doneInfo(bin, date); if (d) items.push({ bin, date, d }); }
  }
  items.sort((a, b) => b.date.localeCompare(a.date) || (b.d.at || 0) - (a.d.at || 0) || a.bin.name.localeCompare(b.bin.name));
  if (!items.length) return '<div class="card empty"><div class="big">✅</div><h3>Noch nichts erledigt</h3><p class="muted">Sobald jemand eine Tonne als „Rausgestellt“ bestätigt, erscheint sie hier.</p></div>';
  // Wer hat wie oft rausgestellt?
  const tally = {};
  items.forEach((x) => { tally[x.d.by] = (tally[x.d.by] || 0) + 1; });
  const top = Object.entries(tally).sort((a, b) => b[1] - a[1]);
  const stats = `<div class="card bin-stats">
      <div class="bin-stats-head"><b>${plural(items.length, 'Tonne', 'Tonnen')} rausgestellt</b><span class="small muted">Wer hat's gemacht?</span></div>
      <div class="bin-tally">${top.map(([id, n]) => `<span class="bin-tally-item">${avatar(id, 28)}<span>${esc(id === state.me ? 'Du' : nameOf(id))}</span><b>${n}×</b></span>`).join('')}</div>
    </div>`;
  const months = {};
  showPart(`bdone-${scope}`, items, 20).forEach((x) => (months[x.date.slice(0, 7)] ||= []).push(x));
  const monthName = (ym) => dtf({ month: 'long', year: 'numeric' }).format(parseISO(ym + '-01'));
  return stats + Object.entries(months).map(([ym, xs]) => `
    <div class="group-label">${esc(monthName(ym))}</div>
    <div class="list card tight">${xs.map(({ bin, date, d }) => `
      <div class="list-item bin-done-item">
        ${binIcon(bin)}
        <div class="main"><div class="title">${esc(bin.name)}</div>
          <div class="sub">Abholung ${esc(fmt(date, { weekday: 'short', day: 'numeric', month: 'short' }))}</div>
          <div class="sub bin-done-by">✓ Rausgestellt von <b>${d.by === state.me ? 'dir' : esc(nameOf(d.by))}</b>${d.at ? ` · ${esc(fmt(iso(new Date(d.at)), { weekday: 'short', day: 'numeric', month: 'short' }))}, ${clock(d.at)} Uhr` : ''}</div></div>
        ${avatar(d.by, 32)}
      </div>`).join('')}</div>`).join('')
    + moreLess(`bdone-${scope}`, items.length, 20)
    + '<p class="small muted center" style="margin:14px 8px 0">Bestätigungen werden etwa ein Jahr lang aufbewahrt.</p>';
}
const binIcon = (bin, lg) => `<span class="bin-icon ${lg ? 'lg' : ''}" style="--c:${esc(binColorFor(bin))}">${I.trash}</span>`;
/** „Wer ist zuständig?“ – feste Person oder alle, für die die Tonne gilt */
function binWhoHtml(p, { size = 18, short = false } = {}) {
  if (p.who) return `${avatar(p.who, size)} ${p.who === state.me ? '<b>Du bist dran</b>' : `${nameHtml(p.who, dn(p.who))} ist dran`}`;
  const ids = (p.bin.members || []).filter(member);
  const all = ids.length ? ids : membersSorted().map((m) => m.id);
  const label = ids.length ? `Für ${esc(binFor(p.bin))}` : 'Für alle';
  return `<span class="av-stack">${all.slice(0, 5).map((id) => avatar(id, size)).join('')}</span> ${short ? '' : label}`;
}

/* ─── Social Hub-Logik ─────────────────────────────────────────────────────── */
const feedSorted = () => [...state.feed].sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || (b.createdAt || 0) - (a.createdAt || 0));
const openPollsForMe = () => state.feed.filter((p) => p.type === 'poll' && !p.poll?.closed && !(p.poll?.options || []).some((o) => (o.votes || []).includes(state.me)));

function postLabel(p) {
  if (p.type === 'poll') return `deine Umfrage „${snippet(p.poll?.question, 50)}“`;
  if (p.type === 'event') return `deinen Termin „${snippet(p.event?.title, 50)}“`;
  if (p.type === 'voice') return 'deine Sprachnachricht';
  if (p.type === 'draw') return 'dein Montagsmaler-Bild';
  return p.text ? `deinen Beitrag „${snippet(p.text, 50)}“` : 'deinen Beitrag';
}
function toggleLike(id) {
  haptic(10);
  const post = state.feed.find((x) => x.id === id);
  if (post && post.author !== state.me && !(post.likes || []).includes(state.me)) {
    emit('social', { title: `❤️ ${myName()} gefällt das`, body: `${myName()} gefällt ${postLabel(post)}`, to: [post.author], tab: 'board', tag: `like-${id}` });
  }
  mutate('feed', id, (p) => {
    const s = new Set(p.likes || []);
    s.has(state.me) ? s.delete(state.me) : s.add(state.me);
    return { ...p, likes: [...s] };
  });
}
function react(id, emoji) {
  haptic(10);
  const post = state.feed.find((x) => x.id === id);
  if (post && post.author !== state.me && !(post.reactions?.[emoji] || []).includes(state.me)) {
    emit('social', { title: `${emoji} ${myName()} hat reagiert`, body: `${myName()} hat mit ${emoji} auf ${postLabel(post)} reagiert`, to: [post.author], tab: 'board', tag: `react-${id}` });
  }
  mutate('feed', id, (p) => {
    const r = { ...(p.reactions || {}) };
    const s = new Set(r[emoji] || []);
    s.has(state.me) ? s.delete(state.me) : s.add(state.me);
    if (s.size) r[emoji] = [...s]; else delete r[emoji];
    return { ...p, reactions: r };
  });
}
function vote(id, optId) {
  haptic(10);
  mutate('feed', id, (p) => {
    if (p.poll.closed) return p;
    const options = p.poll.options.map((o) => {
      const v = new Set(o.votes || []);
      if (o.id === optId) { v.has(state.me) ? v.delete(state.me) : v.add(state.me); }
      else if (!p.poll.multi) v.delete(state.me);
      return { ...o, votes: [...v] };
    });
    return { ...p, poll: { ...p.poll, options } };
  });
}
function rsvp(id, v) {
  haptic(10);
  mutate('feed', id, (p) => {
    const r = { ...(p.event.rsvp || {}) };
    if (r[state.me] === v) delete r[state.me]; else r[state.me] = v;
    return { ...p, event: { ...p.event, rsvp: r } };
  });
}

const postTag = (p) => (p.type === 'poll' ? '<span class="type-tag poll">Umfrage</span>' : p.type === 'event' ? '<span class="type-tag event">Termin</span>'
  : p.type === 'voice' ? '<span class="type-tag voice">Sprachnachricht</span>' : p.type === 'draw' ? '<span class="type-tag draw">🎨 Montagsmaler</span>' : '');

/* ─── Montagsmaler (Gemeinschaftsspiel im Social Hub) ─────────────────────────
   Jemand malt einen Begriff, alle anderen raten direkt am Beitrag. Wer es zuerst errät, gewinnt die Runde.
   draw: { word, strokes: [{ c: Farbe, w: Stärke, p: "x,y x,y …" }] (Fläche 600×600), guesses: [{ id, by, text, at, ok }], solvedBy, solvedAt, revealed } */
const MM_SIZE = 600;
const MM_COLORS = ['#1c1c1e', '#e5484d', '#ff8b1f', '#f5c400', '#30a46c', '#0090ff', '#8e4ec6', '#8d5a3b'];
const MM_WORDS = ['Mülltonne', 'Briefkasten', 'Treppenhaus', 'Schneemann', 'Weihnachtsbaum', 'Geschenk', 'Kerze', 'Lebkuchen', 'Rentier', 'Schlitten',
  'Fahrrad', 'Regenschirm', 'Schlüssel', 'Waschmaschine', 'Staubsauger', 'Kühlschrank', 'Badewanne', 'Zahnbürste', 'Sofa', 'Fernseher',
  'Pizza', 'Kaffee', 'Bratwurst', 'Brezel', 'Eis', 'Banane', 'Erdbeere', 'Kuchen', 'Spiegelei', 'Popcorn',
  'Katze', 'Hund', 'Pinguin', 'Giraffe', 'Schnecke', 'Elefant', 'Igel', 'Fisch', 'Eule', 'Spinne',
  'Sonne', 'Regenbogen', 'Gewitter', 'Schneeflocke', 'Mond', 'Vulkan', 'Insel', 'Leuchtturm', 'Berg', 'Baum',
  'Auto', 'Flugzeug', 'Rakete', 'Schiff', 'Zug', 'Ampel', 'Paket', 'Brille', 'Krone', 'Gitarre',
  'Fußball', 'Zelt', 'Lagerfeuer', 'Burg', 'Drache', 'Roboter', 'Gespenst', 'Pirat', 'Zauberer', 'Meerjungfrau',
  'Handy', 'Wecker', 'Glühbirne', 'Hammer', 'Leiter', 'Blumentopf', 'Gießkanne', 'Kaktus', 'Sonnenbrille', 'Socke'];
const mmColor = (c) => (/^#[0-9a-f]{6}$/i.test(c) ? c : '#1c1c1e');
const mmPath = (pts) => {
  const xy = String(pts || '').split(' ').map((q) => q.split(',').map(Number)).filter(([x, y]) => Number.isFinite(x) && Number.isFinite(y));
  if (!xy.length) return '';
  return xy.length === 1 ? `M${xy[0][0]} ${xy[0][1]}l0.1 0` : `M${xy.map(([x, y]) => `${x} ${y}`).join('L')}`;
};
const drawSvg = (d, cls = '') => `<svg class="mm-pic ${cls}" viewBox="0 0 ${MM_SIZE} ${MM_SIZE}" role="img" aria-label="Montagsmaler-Bild">${(d.strokes || []).map((st) =>
  `<path d="${mmPath(st.p)}" stroke="${mmColor(st.c)}" stroke-width="${Math.max(2, Math.min(48, +st.w || 8))}"/>`).join('')}</svg>`;
const mmOpen = (d) => !d.solvedBy && !d.revealed;
function mmGuessList(d, n = 8) {
  const wrong = (d.guesses || []).filter((g) => !g.ok);
  if (!wrong.length) return '';
  return `<div class="mm-guesses">${wrong.slice(-n).map((g) => `<span>❌ ${esc(g.text)} <small>${esc(dn(g.by))}</small></span>`).join('')}${wrong.length > n ? `<span class="muted">+${wrong.length - n}</span>` : ''}</div>`;
}
function drawBody(p) {
  const d = p.draw, mine = p.author === state.me, n = (d.guesses || []).length;
  let st;
  if (d.solvedBy) st = `<div class="mm-st won">🏆 ${d.solvedBy === state.me ? 'Du hast' : `<b>${esc(dn(d.solvedBy))}</b> hat`} „${esc(d.word)}“ erraten!</div>`;
  else if (d.revealed) st = `<div class="mm-st">Aufgelöst: <b>„${esc(d.word)}“</b>${n ? ` · ${plural(n, 'Tipp', 'Tipps')}, niemand kam drauf` : ''}</div>`;
  else if (mine) st = `<div class="mm-st">Dein Begriff: <b>„${esc(d.word)}“</b> · ${n ? plural(n, 'Tipp', 'Tipps') : 'noch keine Tipps'}</div>
    <div class="mm-acts"><button class="btn sm ghost" data-act="mm-reveal" data-id="${p.id}">Auflösen</button></div>`;
  else st = `<div class="mm-st">Was ist das? ${n ? `· ${plural(n, 'Tipp', 'Tipps')} bisher` : 'Sei die erste Person, die es errät!'}</div>
    <div class="mm-acts"><button class="btn sm primary" data-act="mm-guess" data-id="${p.id}">🎨 Raten</button></div>`;
  return `<button class="mm-frame" data-act="${mmOpen(d) && !mine ? 'mm-guess' : 'mm-view'}" data-id="${p.id}" aria-label="Bild ansehen">${drawSvg(d)}</button>${st}${mmGuessList(d)}`;
}
function mmGuessSheet(id) {
  const p0 = state.feed.find((x) => x.id === id);
  if (!p0) return;
  const canGuess = () => { const p = state.feed.find((x) => x.id === id); return p && p.author !== state.me && mmOpen(p.draw); };
  let lastKey = '';
  const paint = (api) => {
    const p = state.feed.find((x) => x.id === id);
    if (!p) return api.close();
    const key = JSON.stringify(p.draw.guesses) + p.draw.solvedBy + p.draw.revealed;
    if (key === lastKey) return;
    lastKey = key;
    $('#mm-info', api.el).innerHTML = (p.draw.solvedBy || p.draw.revealed ? drawBody(p).replace(/^<button[\s\S]*?<\/button>/, '') : mmGuessList(p.draw, 30));
    $('#mm-gf', api.el).hidden = !canGuess();
  };
  openSheet({
    title: '🎨 Montagsmaler',
    html: `<p class="small muted" style="margin:0 0 10px">Gemalt von ${nameHtml(p0.author, dn(p0.author))}${p0.author === state.me || !mmOpen(p0.draw) ? '' : '. Wer es zuerst errät, gewinnt die Runde!'}</p>
      <div class="mm-frame big">${drawSvg(p0.draw)}</div>
      <form class="emo-form" id="mm-gf" ${canGuess() ? '' : 'hidden'}><input id="mm-in" maxlength="30" placeholder="Was ist das?" autocomplete="off" required><button class="btn primary" type="submit">Raten</button></form>
      <div id="mm-info"></div>`,
    refresh: paint,
    onMount: (api) => {
      paint(api);
      $('#mm-gf', api.el).addEventListener('submit', (e) => {
        e.preventDefault();
        const inp = $('#mm-in', api.el), text = inp.value.trim().slice(0, 30);
        const p = state.feed.find((x) => x.id === id);
        if (!text || !p || !canGuess()) return;
        const ok = emojiMatch(text, p.draw.word), at = Date.now();
        mutate('feed', id, (x) => {
          if (!x.draw || x.draw.solvedBy || x.draw.revealed) return x;
          const g = { id: newId(), by: state.me, text, at, ok };
          return { ...x, draw: { ...x.draw, guesses: [...(x.draw.guesses || []), g], ...(ok ? { solvedBy: state.me, solvedAt: at } : {}) } };
        }, { verify: true });
        inp.value = '';
        if (ok) {
          haptic([10, 30, 10]); gameConfetti(); toast(`🎉 Richtig, es ist „${p.draw.word}“!`, 3500);
          emit('game', { title: `🎨 ${myName()} hat es erraten!`, body: `„${p.draw.word}“ · gemalt von ${p.author === state.me ? myName() : dn(p.author)}`, to: null, tab: 'board', tag: `mm-${id}` });
          setTimeout(() => api.close(), 900);
        } else { haptic([10, 40, 10]); toast('❌ Leider nicht. Versuch\'s nochmal!'); paint(api); }
      });
    },
  });
}
function mmReveal(id) {
  const p = state.feed.find((x) => x.id === id);
  if (!p || p.author !== state.me || !mmOpen(p.draw)) return;
  mutate('feed', id, (x) => (x.draw && mmOpen(x.draw) ? { ...x, draw: { ...x.draw, revealed: true } } : x));
  toast(`Aufgelöst: „${p.draw.word}“`);
}
const mmPick = (n = 3) => { const a = [...MM_WORDS]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a.slice(0, n); };
function mmDrawSheet() {
  let word = '', words = mmPick(), color = MM_COLORS[0], size = 8, erase = false;
  const strokes = [];
  let cur = null, pts = 0;
  const chips = () => words.map((w) => `<button type="button" class="chip chip-glass no-av ${w === word ? 'on' : ''}" data-mm-w="${esc(w)}">${esc(w)}</button>`).join('');
  openSheet({
    title: '🎨 Montagsmaler',
    html: `<p class="small muted" style="margin:0 0 10px">Such dir einen Begriff aus und mal ihn. Alle anderen raten im Social Hub, wer es zuerst errät, gewinnt. Buchstaben und Zahlen malen gilt nicht! 😉</p>
      <div class="mm-words" id="mm-ws">${chips()}<button type="button" class="chip chip-glass no-av" data-mm-more aria-label="Andere Vorschläge">🔀</button></div>
      <div class="field" style="margin:10px 0 12px"><input id="mm-own" maxlength="30" placeholder="… oder eigener Begriff" autocomplete="off"></div>
      <div class="mm-canvas"><canvas id="mm-cv" width="${MM_SIZE}" height="${MM_SIZE}" aria-label="Malfläche"></canvas></div>
      <div class="mm-tools">
        ${MM_COLORS.map((c, i) => `<button type="button" class="mm-col ${i ? '' : 'on'}" data-mm-c="${c}" style="--c:${c}" aria-label="Farbe"></button>`).join('')}
        <button type="button" class="mm-tool" data-mm-erase aria-label="Radierer" title="Radierer">🧽</button>
      </div>
      <div class="mm-tools">
        <button type="button" class="mm-tool on" data-mm-s="8">Dünn</button><button type="button" class="mm-tool" data-mm-s="20">Dick</button>
        <span class="spacer"></span>
        <button type="button" class="mm-tool" data-mm-undo>↩️ Zurück</button><button type="button" class="mm-tool" data-mm-clear>🗑️ Neu</button>
      </div>
      <div class="sheet-actions"><button class="btn primary block" type="button" id="mm-post">Posten</button></div>`,
    onMount: (api) => {
      const cv = $('#mm-cv', api.el), cx = cv.getContext('2d'), own = $('#mm-own', api.el);
      const paintStroke = (st) => {
        const xy = st.pts; cx.strokeStyle = st.c; cx.lineWidth = st.w; cx.lineCap = 'round'; cx.lineJoin = 'round';
        cx.beginPath(); cx.moveTo(xy[0][0], xy[0][1]);
        if (xy.length === 1) cx.lineTo(xy[0][0] + 0.1, xy[0][1]); else for (let i = 1; i < xy.length; i++) cx.lineTo(xy[i][0], xy[i][1]);
        cx.stroke();
      };
      const redraw = () => { cx.fillStyle = '#fff'; cx.fillRect(0, 0, MM_SIZE, MM_SIZE); strokes.forEach(paintStroke); };
      redraw();
      const at = (e) => { const r = cv.getBoundingClientRect(); return [Math.round(((e.clientX - r.left) / r.width) * MM_SIZE), Math.round(((e.clientY - r.top) / r.height) * MM_SIZE)]; };
      cv.addEventListener('pointerdown', (e) => {
        if (pts > 8000) return toast('Das Bild ist voll 😅');
        e.preventDefault(); cv.setPointerCapture?.(e.pointerId);
        cur = { c: erase ? '#ffffff' : color, w: erase ? 34 : size, pts: [at(e)] };
        strokes.push(cur); paintStroke(cur);
      });
      cv.addEventListener('pointermove', (e) => {
        if (!cur) return;
        const [x, y] = at(e), [lx, ly] = cur.pts[cur.pts.length - 1];
        if (Math.abs(x - lx) + Math.abs(y - ly) < 3) return;
        cur.pts.push([x, y]); pts++;
        cx.strokeStyle = cur.c; cx.lineWidth = cur.w; cx.lineCap = 'round'; cx.beginPath(); cx.moveTo(lx, ly); cx.lineTo(x, y); cx.stroke();
      });
      const up = () => { cur = null; };
      cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
      const ws = $('#mm-ws', api.el);
      const setWord = (w) => { word = w; ws.innerHTML = `${chips()}<button type="button" class="chip chip-glass no-av" data-mm-more aria-label="Andere Vorschläge">🔀</button>`; };
      own.addEventListener('input', () => { if (own.value.trim()) setWord(''); });
      api.body.addEventListener('click', (e) => {
        const t = (q) => e.target.closest(q);
        let b;
        if ((b = t('[data-mm-w]'))) { own.value = ''; setWord(b.dataset.mmW); haptic(6); }
        else if (t('[data-mm-more]')) { words = mmPick(); setWord(words.includes(word) ? word : ''); }
        else if ((b = t('[data-mm-c]'))) { color = b.dataset.mmC; erase = false; $$('[data-mm-c],[data-mm-erase]', api.el).forEach((x) => x.classList.toggle('on', x === b)); }
        else if ((b = t('[data-mm-erase]'))) { erase = true; $$('[data-mm-c],[data-mm-erase]', api.el).forEach((x) => x.classList.toggle('on', x === b)); }
        else if ((b = t('[data-mm-s]'))) { size = +b.dataset.mmS; $$('[data-mm-s]', api.el).forEach((x) => x.classList.toggle('on', x === b)); }
        else if (t('[data-mm-undo]')) { strokes.pop(); redraw(); }
        else if (t('[data-mm-clear]')) { if (strokes.length) { strokes.length = 0; pts = 0; redraw(); } }
        else if (t('#mm-post')) {
          const w = (own.value.trim() || word).slice(0, 30);
          if (!w) return toast('Such dir zuerst einen Begriff aus');
          const ink = strokes.filter((x) => x.c !== '#ffffff');
          if (!ink.length) return toast('Mal zuerst etwas 🎨');
          const draw = { word: w, strokes: strokes.map((x) => ({ c: x.c, w: x.w, p: x.pts.map(([a, b2]) => `${a},${b2}`).join(' ') })), guesses: [] };
          addDoc('feed', { type: 'draw', author: state.me, createdAt: Date.now(), likes: [], reactions: {}, comments: [], text: '', draw });
          emit('game', { title: `🎨 ${myName()} hat etwas gemalt`, body: 'Montagsmaler: Errätst du, was es ist?', to: null, tab: 'board' });
          haptic(12); api.close(); toast('🎨 Gepostet! Mal sehen, wer es errät.');
          if (state.tab !== 'board') { state.feedFilter = 'all'; switchTab('board'); }
        }
      });
    },
  });
}

function postCard(p, compact = false) {
  const likes = p.likes || [];
  const liked = likes.includes(state.me);
  const comments = p.comments || [];
  const reactions = Object.entries(p.reactions || {}).filter(([, v]) => v.length).sort((a, b) => b[1].length - a[1].length);
  const tag = postTag(p);
  const past = p.type === 'event' && p.event?.date < today();
  let body = '';
  if (p.type === 'draw') body = drawBody(p);
  else if (p.type === 'poll') body = pollBody(p);
  else if (p.type === 'event') body = eventBody(p);
  else if (p.type === 'voice') body = voiceBody(p);
  else body = `${p.text ? longText(`p-${p.id}`, p.text) : ''}${mediaGrid(p)}`;
  const last = comments[comments.length - 1];
  return `<article class="card ${past ? 'past' : ''}" data-post="${p.id}">
    <div class="post-head">
      ${avatar(p.author, 40)}
      <div style="flex:1;min-width:0">
        <div class="who">${member(p.author) ? nameHtml(p.author, dn(p.author)) : 'Ehemaliges Mitglied'}</div>
        <div class="meta">${p.pinned ? `<span class="pin-tag">${I.pinned}</span>` : ''}${tag}<span>${relTime(p.createdAt)}</span>${p.editedAt ? '<span>· bearbeitet</span>' : ''}</div>
      </div>
      <button class="icon-btn" data-act="post-menu" data-id="${p.id}" aria-label="Optionen">${I.more}</button>
    </div>
    ${body}
    ${reactions.length ? `<div class="reactions">${reactions.map(([e, v]) =>
      `<button class="reaction ${v.includes(state.me) ? 'mine' : ''}" data-act="react" data-id="${p.id}" data-e="${esc(e)}" title="${esc(v.map(nameOf).join(', '))}"><span class="e">${esc(e)}</span>${v.length}</button>`).join('')}</div>` : ''}
    <div class="post-actions">
      <button class="act ${liked ? 'liked' : ''}" data-act="like" data-id="${p.id}" aria-label="Gefällt mir" title="${esc(likes.map(nameOf).join(', '))}">${liked ? I.heartFill : I.heart}${likes.length || ''}</button>
      <button class="act" data-act="comments" data-id="${p.id}" aria-label="Kommentare">${I.comment}${comments.length || ''}</button>
      <button class="act" data-act="react-pick" data-id="${p.id}" aria-label="Reagieren">${I.smile}</button>
      ${likes.length ? `<span class="spacer"></span><span class="av-stack">${likes.slice(0, 4).map((id) => avatar(id, 24)).join('')}</span>` : ''}
    </div>
    ${!compact && last ? `<button class="last-comment" data-act="comments" data-id="${p.id}">${avatar(last.author, 22)}<span><b>${nameHtml(last.author, dn(last.author))}</b>${last.sticker ? `<img class="lc-sticker" alt="Sticker" src="${esc(last.sticker.data)}">` : last.gif ? ' 🎞️ GIF' : richText((last.text || '').slice(0, 120))}${comments.length > 1 ? ` <span class="muted">· alle ${comments.length} ansehen</span>` : ''}</span></button>` : ''}
  </article>`;
}

/* ─── Fotos & Videos ──────────────────────────────────────────────────── */
const ratio = (m) => Math.max(0.75, Math.min(1.9, (m.w || 4) / (m.h || 3))).toFixed(3);
// Fotos & Videos werden nach 4 Wochen automatisch gelöscht (spart Speicher)
const MEDIA_MAX_AGE = 28 * 864e5;
const mediaExpired = (p) => (p.createdAt || Date.now()) < Date.now() - MEDIA_MAX_AGE;
function expiredNote(p) {
  const e = p.mediaExpired || {}, m = p.media || [];
  const v = e.videos ?? m.filter((x) => x.kind === 'video').length, f = e.photos ?? m.length - v;
  const what = f && v ? 'Fotos und Videos' : v ? (v > 1 ? 'Videos' : 'Video') : f > 1 ? 'Fotos' : 'Foto';
  return `<div class="media-expired">${I.photo}<span>${what} nach 4 Wochen automatisch gelöscht</span></div>`;
}
function mediaGrid(p) {
  const m = p.media || [];
  if (p.mediaExpired && !m.length) return expiredNote(p);
  if (!m.length) return '';
  if (mediaExpired(p)) return expiredNote(p);
  const n = m.length;
  return `<div class="mgrid n${Math.min(n, 4)}" ${p.text ? '' : 'style="margin-top:0"'}>${m.slice(0, 4).map((x, i) => {
    if (x.kind === 'gif') {
      return `<button class="mtile image" data-act="media-open" data-id="${p.id}" data-i="${i}" ${n === 1 ? `style="aspect-ratio:${ratio(x)}"` : ''} aria-label="GIF öffnen"><img alt="" loading="lazy" src="${esc(x.url)}"><span class="gif-badge">GIF</span></button>`;
    }
    const url = x.kind === 'image' ? cachedURL(x.id) : null;
    return `<button class="mtile ${x.kind}" data-act="media-open" data-id="${p.id}" data-i="${i}" ${n === 1 ? `style="aspect-ratio:${ratio(x)}"` : ''} aria-label="${x.kind === 'video' ? 'Video' : 'Foto'} öffnen">
      ${x.kind === 'image'
        ? `<img alt="" data-media="${x.id}" class="${url ? '' : 'blur'}" src="${esc(url || x.thumb || '')}">`
        : `${x.poster ? `<img alt="" src="${esc(x.poster)}">` : '<span class="vph"></span>'}<span class="vplay">${I.play}</span>${x.dur ? `<span class="vdur">${fmtDur(x.dur)}</span>` : ''}`}
      ${x.gif ? '<span class="gif-badge">GIF</span>' : ''}${i === 3 && n > 4 ? `<span class="more">+${n - 4}</span>` : ''}
    </button>`;
  }).join('')}</div>`;
}
function findMedia(id) {
  for (const p of [...state.feed, ...state.messages]) for (const m of p.media || []) if (m.id === id) return m;
  for (const p of state.feed) for (const c of p.comments || []) if (c.gif?.id === id) return c.gif;
  return null;
}
function hydrateOne(img) {
  const meta = findMedia(img.dataset.media);
  if (!meta) return;
  loadMediaURL(store, meta).then((u) => { img.src = u; img.classList.remove('blur'); }).catch(() => {});
}
const mediaObserver = 'IntersectionObserver' in window
  ? new IntersectionObserver((entries) => entries.forEach((e) => {
    if (e.isIntersecting) { mediaObserver.unobserve(e.target); hydrateOne(e.target); }
  }), { rootMargin: '400px' })
  : null;
/** Liste aktualisieren, ohne alles neu aufzubauen: unveränderte Einträge (gleicher Schlüssel,
    gleiches HTML) bleiben stehen. So laden Bilder, Videos & Sticker nicht neu und nichts flackert. */
function patchChildren(el, html) {
  const tpl = document.createElement('template');
  tpl.innerHTML = html;
  const keyOf = (n) => (n.dataset.mid ? 'm:' + n.dataset.mid : n.className + ':' + n.textContent);
  const old = new Map();
  for (const n of el.children) { const k = keyOf(n); if (!old.has(k)) old.set(k, n); }
  const next = [...tpl.content.children].map((n) => {
    const h = n.outerHTML, o = old.get(keyOf(n));
    if (o && o._h === h) { old.delete(keyOf(n)); return o; }
    n._h = h;
    return n;
  });
  [...el.childNodes].forEach((n) => { if (n.nodeType !== 1) n.remove(); });
  next.forEach((n, i) => { if (el.children[i] !== n) el.insertBefore(n, el.children[i] || null); });
  while (el.children.length > next.length) el.lastElementChild.remove();
}
function hydrateMedia() {
  $$('img[data-media].blur').forEach((img) => (mediaObserver ? mediaObserver.observe(img) : hydrateOne(img)));
}

/** Vollbild-Ansicht für Fotos & Videos (wischen, Pfeiltasten, speichern) */
function openViewer(postId, start = 0) {
  const p = state.feed.find((x) => x.id === postId) || state.messages.find((x) => x.id === postId);
  const items = p?.media || [];
  if (!items.length) return;
  let i = Math.min(start, items.length - 1);
  const wrap = document.createElement('div');
  wrap.className = 'viewer';
  wrap.setAttribute('role', 'dialog');
  wrap.setAttribute('aria-modal', 'true');
  wrap.innerHTML = `
    <div class="vbar">
      <button class="vbtn" data-v="close" aria-label="Schließen">${I.close}</button>
      <span class="vcount"></span>
      <a class="vbtn" data-v="save" aria-label="Speichern">${I.download}</a>
    </div>
    <div class="vstage"></div>
    ${items.length > 1 ? `<button class="vbtn vnav prev" data-v="prev" aria-label="Zurück">${I.left}</button><button class="vbtn vnav next" data-v="next" aria-label="Weiter">${I.chev}</button>` : ''}`;
  document.body.appendChild(wrap);
  requestAnimationFrame(() => wrap.classList.add('open'));
  const stage = $('.vstage', wrap);
  const save = $('[data-v=save]', wrap);
  const show = async () => {
    const m = items[i];
    $('.vcount', wrap).textContent = items.length > 1 ? `${i + 1} / ${items.length}` : '';
    save.removeAttribute('href');
    if (m.kind === 'gif') {
      stage.innerHTML = `<img alt="" src="${esc(m.url)}">`;
      save.href = m.url; save.download = 'vermietertagebuch.gif'; save.target = '_blank'; save.rel = 'noopener';
      return;
    }
    stage.innerHTML = m.kind === 'image'
      ? `<img alt="" class="${cachedURL(m.id) ? '' : 'blur'}" src="${esc(cachedURL(m.id) || m.thumb || '')}">`
      : `<div class="vload">${m.poster ? `<img alt="" src="${esc(m.poster)}">` : ''}<div class="spinner"></div></div>`;
    try {
      const u = await loadMediaURL(store, m);
      if (items[i] !== m || !wrap.isConnected) return;
      if (m.kind === 'image') { const img = $('img', stage); img.src = u; img.classList.remove('blur'); }
      else stage.innerHTML = `<video src="${u}" controls playsinline autoplay></video>`;
      const ext = m.gif ? 'gif' : m.kind === 'image' ? 'jpg' : ((m.mime || '').split('/')[1] || 'mp4').replace('quicktime', 'mov');
      save.href = u;
      save.download = `vermietertagebuch-${m.id}.${ext}`;
    } catch (e) {
      console.error(e);
      if (items[i] === m) stage.innerHTML = '<p class="muted center">Die Datei konnte nicht geladen werden 😕</p>';
    }
  };
  const close = () => {
    $('video', wrap)?.pause();
    wrap.classList.remove('open');
    setTimeout(() => wrap.remove(), 260);
    document.removeEventListener('keydown', key, true);
  };
  const go = (d) => { if (items.length < 2) return; $('video', wrap)?.pause(); i = (i + d + items.length) % items.length; show(); };
  const key = (e) => {
    if (e.key === 'Escape') { e.stopPropagation(); close(); }
    if (e.key === 'ArrowRight') go(1);
    if (e.key === 'ArrowLeft') go(-1);
  };
  document.addEventListener('keydown', key, true);
  wrap.addEventListener('click', (e) => {
    const b = e.target.closest('[data-v]');
    if (!b) { if (e.target === wrap || e.target === stage) close(); return; }
    if (b.dataset.v === 'close') close();
    if (b.dataset.v === 'prev') go(-1);
    if (b.dataset.v === 'next') go(1);
    if (b.dataset.v === 'save' && !b.href) e.preventDefault();
  });
  let x0 = null, y0 = null;
  stage.addEventListener('touchstart', (e) => { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; }, { passive: true });
  stage.addEventListener('touchend', (e) => {
    if (x0 == null) return;
    const dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) go(dx < 0 ? 1 : -1);
    else if (dy > 90 && Math.abs(dy) > Math.abs(dx)) close();
    x0 = null;
  });
  show();
}

/* ─── Sprachnachrichten ─────────────────────────────────────────────────── */
const fmtDur = (sec) => { const x = Math.max(0, Math.round(sec || 0)); return `${Math.floor(x / 60)}:${pad(x % 60)}`; };
const audioCache = new Map();
const player = { audio: null, id: null };

function voiceBody(p) {
  const v = p.voice || {};
  const peaks = v.peaks?.length ? v.peaks : Array(40).fill(0.3);
  const heard = (v.heard || []).filter((id) => id !== p.author);
  return `${p.text ? `<div class="post-text" style="margin-bottom:10px">${richText(p.text)}</div>` : ''}
    <div class="voice" data-voice="${p.id}">
      <button class="play" data-act="voice-play" data-id="${p.id}" aria-label="Abspielen/Pause">${I.play}</button>
      <div class="wave" data-id="${p.id}" role="slider" aria-label="Spulen" tabindex="0">${peaks.map((h) => `<i style="--h:${Math.max(0.12, h).toFixed(2)}"></i>`).join('')}</div>
      <span class="dur">${fmtDur(v.duration)}</span>
    </div>
    ${heard.length ? `<div class="small muted" style="margin-top:6px">🎧 Gehört von ${heard.map((id) => (id === state.me ? 'dir' : esc(nameOf(id)))).join(', ')}</div>` : ''}`;
}

function updateVoiceUI() {
  $$('[data-voice]').forEach((el) => {
    const id = el.dataset.voice;
    if (scrub && el.contains(scrub.el)) return;
    const p = state.feed.find((x) => x.id === id) || state.messages.find((x) => x.id === id);
    const a = player.id === id ? player.audio : null;
    const playing = !!a && !a.paused;
    el.classList.toggle('playing', playing);
    const btn = $('.play', el);
    const want = playing ? 'pause' : 'play';
    if (btn.dataset.icon !== want) { btn.innerHTML = I[want]; btn.dataset.icon = want; }
    const total = (a && isFinite(a.duration) && a.duration > 0 ? a.duration : p?.voice?.duration) || 1;
    const t = a ? a.currentTime : 0;
    const bars = $$('.wave i', el);
    const n = Math.round((t / total) * bars.length);
    bars.forEach((b, i) => b.classList.toggle('on', i < n));
    $('.dur', el).textContent = a ? fmtDur(t) : fmtDur(p?.voice?.duration);
  });
}

function stopVoice() {
  if (player.audio) { player.audio.pause(); player.audio.src = ''; }
  player.audio = null; player.id = null;
  updateVoiceUI();
}

async function playVoice(id, frac = null) {
  const col = state.feed.some((x) => x.id === id) ? 'feed' : 'messages';
  const p = state[col].find((x) => x.id === id);
  if (!p?.voice) return;
  if (player.id === id && player.audio) {
    const a = player.audio;
    if (frac != null) { a.currentTime = frac * (isFinite(a.duration) ? a.duration : p.voice.duration); if (a.paused) a.play(); }
    else if (a.paused) a.play(); else a.pause();
    return;
  }
  stopVoice();
  const el = $(`[data-voice="${id}"]`);
  el?.classList.add('loading');
  let src = audioCache.get(p.voice.audioId);
  if (!src) {
    const doc = await store.get('audio', p.voice.audioId).catch(() => null);
    el?.classList.remove('loading');
    if (!doc) return toast('Sprachnachricht nicht gefunden 🤔');
    src = doc.data;
    audioCache.set(p.voice.audioId, src);
  }
  const a = new Audio(src);
  player.audio = a; player.id = id;
  a.ontimeupdate = a.onplay = a.onpause = updateVoiceUI;
  a.onended = () => { player.audio = null; player.id = null; updateVoiceUI(); };
  a.onerror = () => { if (player.audio === a) { toast('⚠️ Dieses Audioformat kann dein Gerät leider nicht abspielen', 4000); stopVoice(); } };
  if (frac != null) a.addEventListener('loadedmetadata', () => { a.currentTime = frac * (isFinite(a.duration) ? a.duration : p.voice.duration); }, { once: true });
  try { await a.play(); } catch (e) { console.error(e); }
  if (p.author !== state.me && !(p.voice.heard || []).includes(state.me)) {
    mutate(col, id, (x) => ({ ...x, voice: { ...x.voice, heard: [...new Set([...(x.voice.heard || []), state.me])] } }));
  }
}

/* Spulen: auf der Wellenform tippen oder ziehen (Finger/Maus), Pfeiltasten ±5 s */
let scrub = null;
const waveFrac = (el, x) => { const r = el.getBoundingClientRect(); return Math.max(0, Math.min(1, (x - r.left) / r.width)); };
function voiceTotal(id) {
  const p = state.feed.find((x) => x.id === id) || state.messages.find((x) => x.id === id);
  const a = player.id === id ? player.audio : null;
  return (a && isFinite(a.duration) && a.duration > 0 ? a.duration : p?.voice?.duration) || 1;
}
function showScrub(el, frac) {
  const bars = $$('i', el);
  const n = Math.round(frac * bars.length);
  bars.forEach((b, i) => b.classList.toggle('on', i < n));
  const dur = $('.dur', el.closest('.voice'));
  if (dur) dur.textContent = fmtDur(frac * voiceTotal(el.dataset.id));
}
document.addEventListener('pointerdown', (e) => {
  const w = e.target.closest('.wave[data-id]');
  if (!w || (e.pointerType === 'mouse' && e.button !== 0)) return;
  scrub = { el: w, id: e.pointerId, frac: waveFrac(w, e.clientX) };
  try { w.setPointerCapture(e.pointerId); } catch { /* egal */ }
  w.classList.add('scrubbing');
  showScrub(w, scrub.frac);
});
document.addEventListener('pointermove', (e) => {
  if (!scrub || e.pointerId !== scrub.id) return;
  scrub.frac = waveFrac(scrub.el, e.clientX);
  showScrub(scrub.el, scrub.frac);
});
const endScrub = (e) => {
  if (!scrub || e.pointerId !== scrub.id) return;
  const { el, frac } = scrub;
  scrub = null;
  el.classList.remove('scrubbing');
  if (e.type === 'pointerup') playVoice(el.dataset.id, frac);
};
document.addEventListener('pointerup', endScrub);
document.addEventListener('pointercancel', endScrub);
document.addEventListener('keydown', (e) => {
  const w = e.target.closest?.('.wave[data-id]');
  if (!w || !['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
  e.preventDefault();
  const id = w.dataset.id, total = voiceTotal(id);
  const cur = player.id === id && player.audio ? player.audio.currentTime : 0;
  playVoice(id, Math.max(0, Math.min(1, (cur + (e.key === 'ArrowRight' ? 5 : -5)) / total)));
});

const blobToDataURL = (blob) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(blob); });

/** Aufnahme-Steuerung im Erstellen-Sheet */
/* ─── Gemeinsames Mikrofon ──────────────────────────────────────────────────────────────────────
   iOS fragt bei Web-Apps bei JEDER neuen Mikrofon-Anfrage erneut nach der Erlaubnis. Deshalb wird das
   Mikrofon nur einmal angefordert und danach wiederverwendet; zwischen Aufnahmen ist es stummgeschaltet.
   Nach 10 Minuten ohne Aufnahme (oder beim Verlassen der Seite) wird es ganz freigegeben. */
const MIC = { stream: null, ctx: null, src: null, an: null, idle: 0, pending: null };
// „live“ reicht nicht: Nach einem Anruf, Siri oder dem Wechsel in eine andere App liefert iOS die Spur
// manchmal nur noch stumm (muted) → dann käme eine leere Aufnahme heraus. Lieber neu anfordern.
const micLive = () => !!MIC.stream && !MIC.bad && MIC.stream.getAudioTracks().some((t) => t.readyState === 'live');
async function getMic() {
  clearTimeout(MIC.idle); clearTimeout(MIC.off);
  if (MIC.stream && !micLive()) releaseMic();
  if (micLive()) {
    const ts = MIC.stream.getAudioTracks();
    ts.forEach((t) => { t.enabled = true; });
    MIC.ctx?.resume?.().catch(() => {});
    if (!ts.every((t) => t.muted)) return MIC.stream;
    // iOS schaltet ein pausiertes Mikrofon stumm. Nach dem Einschalten kurz warten, bis es wieder Ton liefert,
    // statt es (langsam, evtl. mit erneuter Nachfrage) komplett neu anzufordern.
    await new Promise((res) => { const tm = setTimeout(res, 700); ts[0].addEventListener('unmute', () => { clearTimeout(tm); res(); }, { once: true }); });
    if (!ts.every((t) => t.muted)) return MIC.stream;
    releaseMic();
  }
  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) throw Object.assign(new Error('Dein Browser unterstützt leider keine Sprachaufnahmen'), { code: 'unsupported' });
  // gleichzeitige Anfragen bündeln (z. B. Vorwärmen beim Antippen + eigentliche Aufnahme)
  MIC.pending ||= navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } })
    .finally(() => { MIC.pending = null; });
  let stream;
  try { stream = await MIC.pending; } catch (e) { throw Object.assign(new Error('🎤 Kein Mikrofon-Zugriff – bitte in den Einstellungen erlauben'), { code: 'denied', cause: e }); }
  if (MIC.stream !== stream) {
    MIC.stream = stream; MIC.bad = false;
    stream.getAudioTracks().forEach((t) => t.addEventListener('ended', () => { if (MIC.stream === stream) MIC.bad = true; }));
    try {
      MIC.ctx ||= new (window.AudioContext || window.webkitAudioContext)();
      MIC.src?.disconnect();
      MIC.src = MIC.ctx.createMediaStreamSource(stream);
      MIC.an = MIC.ctx.createAnalyser(); MIC.an.fftSize = 1024;
      MIC.src.connect(MIC.an);
      MIC.ctx.resume?.().catch(() => {});
    } catch (e) { console.error(e); MIC.an = null; }
  }
  return stream;
}
/** Nach einer Aufnahme: stummschalten statt freigeben (sonst fragt iOS beim nächsten Mal wieder) */
function pauseMic() {
  // Noch 30 Sekunden bereit lassen → die nächste Aufnahme startet sofort; danach stummschalten
  clearTimeout(MIC.idle); clearTimeout(MIC.off);
  MIC.off = setTimeout(() => MIC.stream?.getAudioTracks().forEach((t) => { t.enabled = false; }), 30000);
  MIC.idle = setTimeout(releaseMic, 10 * 60 * 1000);
}
function releaseMic() {
  clearTimeout(MIC.idle); clearTimeout(MIC.off);
  MIC.stream?.getTracks().forEach((t) => t.stop());
  MIC.src?.disconnect();
  MIC.stream = null; MIC.src = null; MIC.an = null; MIC.bad = false;
}
/** Nach dem Aufwachen läuft der Audio-Kontext (für die Pegelanzeige) oft nicht mehr */
document.addEventListener('visibilitychange', () => { if (!document.hidden && MIC.ctx?.state === 'suspended' && micLive()) MIC.ctx.resume().catch(() => {}); });
addEventListener('pagehide', releaseMic);

function setupRecorder(root) {
  const btn = $('#r-btn', root), time = $('#rt', root), hint = $('#r-hint', root);
  const playBtn = $('#r-play', root), discard = $('#r-del', root), bars = $$('#rw i', root);
  const MAX_BYTES = 650_000, MAX_SEC = 180;
  const mime = ['audio/mp4;codecs=mp4a.40.2', 'audio/mp4', 'audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus']
    .find((m) => window.MediaRecorder?.isTypeSupported?.(m)) || '';
  let mr = null, stream = null, ctx = null, raf = 0, t0 = 0, levels = [], chunks = [], size = 0, result = null, preview = null, starting = false, stopT = 0, failed = false;

  const draw = (arr) => {
    const last = arr.slice(-bars.length);
    const off = bars.length - last.length;
    bars.forEach((b, i) => b.style.setProperty('--h', (i >= off ? Math.max(0.1, Math.min(1, last[i - off])) : 0.1).toFixed(2)));
  };
  const setPreviewIcon = (playing) => { playBtn.innerHTML = playing ? I.pause : I.play; };

  async function start() {
    if (starting) return;
    starting = true; failed = false;
    hint.textContent = 'Mikro startet …';
    root.classList.add('mic-wait');
    try { stream = await getMic(); } catch (e) { starting = false; root.classList.remove('mic-wait'); hint.textContent = 'Tippe auf den Knopf, um aufzunehmen'; return toast(e.message, 4500); }
    starting = false; root.classList.remove('mic-wait');
    if (!root.isConnected) { pauseMic(); return; }
    preview?.pause();
    chunks = []; size = 0; levels = []; result = null;
    root.classList.remove('has');
    playBtn.hidden = discard.hidden = true;
    const opts = { audioBitsPerSecond: 32000 };
    if (mime) opts.mimeType = mime;
    try { mr = new MediaRecorder(stream, opts); } catch {
      try { mr = new MediaRecorder(stream); } catch (e) { console.error(e); releaseMic(); hint.textContent = 'Tippe auf den Knopf, um aufzunehmen'; return toast('⚠️ Aufnahme konnte nicht starten, bitte nochmal versuchen'); }
    }
    mr.ondataavailable = (e) => {
      if (!e.data?.size) return;
      chunks.push(e.data); size += e.data.size;
      if (size > MAX_BYTES && mr.state === 'recording') { stop(); toast('Maximale Länge erreicht'); }
    };
    mr.onerror = (e) => { console.error('MediaRecorder', e.error || e); failed = true; MIC.bad = true; stop(); };
    let fired = false;
    const once = () => { if (fired) return; fired = true; clearTimeout(stopT); finish(); };
    mr.onstop = once;
    mr._once = once;
    try { mr.start(400); } catch (e) { console.error(e); releaseMic(); hint.textContent = 'Tippe auf den Knopf, um aufzunehmen'; return toast('⚠️ Aufnahme konnte nicht starten, bitte nochmal versuchen'); }
    try {
      const an = MIC.an;
      if (!an) throw new Error('kein Analyser');
      const buf = new Uint8Array(an.fftSize);
      let lastPush = 0;
      const loop = (ts) => {
        an.getByteTimeDomainData(buf);
        let sum = 0;
        for (const x of buf) { const d = (x - 128) / 128; sum += d * d; }
        if (ts - lastPush > 90) { levels.push(Math.min(1, Math.sqrt(sum / buf.length) * 5)); lastPush = ts; draw(levels); }
        const sec = (performance.now() - t0) / 1000;
        time.textContent = fmtDur(sec);
        if (sec >= MAX_SEC) { stop(); return; }
        raf = requestAnimationFrame(loop);
      };
      raf = requestAnimationFrame(loop);
    } catch (e) { console.error(e); }
    t0 = performance.now();
    root.classList.add('recording');
    btn.setAttribute('aria-label', 'Aufnahme beenden');
    hint.textContent = 'Aufnahme läuft … tippen zum Beenden';
    haptic(15);
  }
  function stop() {
    if (mr && mr.state !== 'inactive') {
      try { mr.requestData?.(); } catch { /* egal */ }
      try { mr.stop(); } catch { /* egal */ }
      // Meldet das Gerät das Ende nie, trotzdem abschließen (sonst hängt das Fenster)
      const m0 = mr; clearTimeout(stopT); stopT = setTimeout(() => m0._once?.(), 2500);
    }
    cancelAnimationFrame(raf);
    pauseMic();
    ctx = null; stream = null;
    root.classList.remove('recording');
    btn.setAttribute('aria-label', 'Neu aufnehmen');
    haptic(10);
  }
  function finish() {
    const duration = (performance.now() - t0) / 1000;
    if (failed || (duration >= 0.8 && !chunks.length)) { MIC.bad = true; hint.textContent = 'Das hat nicht geklappt, bitte nochmal aufnehmen'; time.textContent = '0:00'; draw([]); return; }
    if (duration < 0.8 || !chunks.length) { hint.textContent = 'Zu kurz – halte die Aufnahme etwas länger 🙂'; time.textContent = '0:00'; draw([]); return; }
    if (MIC.an && MIC.ctx?.state === 'running' && levels.length > 8 && Math.max(...levels) < 0.002) MIC.bad = true; // nur Stille → Mikro beim nächsten Mal frisch holen
    const blob = new Blob(chunks, { type: mr.mimeType || mime || 'audio/webm' });
    const n = 40, peaks = [];
    for (let i = 0; i < n; i++) {
      const sl = levels.slice(Math.floor((i * levels.length) / n), Math.floor(((i + 1) * levels.length) / n));
      peaks.push(sl.length ? Math.max(...sl) : 0);
    }
    const mx = Math.max(0.05, ...peaks);
    const norm = peaks.map((v) => +(v / mx).toFixed(2));
    result = { blob, duration: Math.round(duration * 10) / 10, peaks: norm, mime: blob.type };
    bars.forEach((b, i) => b.style.setProperty('--h', Math.max(0.12, norm[i]).toFixed(2)));
    time.textContent = fmtDur(duration);
    hint.textContent = 'Fertig! Anhören, neu aufnehmen oder veröffentlichen.';
    playBtn.hidden = discard.hidden = false;
    setPreviewIcon(false);
    root.classList.add('has');
  }
  playBtn.onclick = () => {
    if (!result) return;
    if (!preview) {
      preview = new Audio(URL.createObjectURL(result.blob));
      preview.onended = preview.onpause = () => setPreviewIcon(false);
      preview.onplay = () => setPreviewIcon(true);
    }
    if (preview.paused) preview.play().catch(() => {}); else preview.pause();
  };
  discard.onclick = () => {
    preview?.pause(); preview = null; result = null;
    draw([]); time.textContent = '0:00';
    playBtn.hidden = discard.hidden = true;
    root.classList.remove('has');
    hint.textContent = 'Tippe auf den Knopf, um aufzunehmen';
  };
  // Neue Aufnahme → alte Vorschau verwerfen
  const origStart = start;
  btn.onclick = () => { if (mr?.state === 'recording') stop(); else if (!starting) { preview?.pause(); preview = null; origStart(); } };
  // App in den Hintergrund (Anruf, App-Wechsel) → Aufnahme beenden, das bisher Aufgenommene bleibt erhalten
  const onHide = () => { if (document.hidden && mr?.state === 'recording') stop(); };
  document.addEventListener('visibilitychange', onHide);
  return { get: () => result, cleanup: () => { document.removeEventListener('visibilitychange', onHide); stop(); preview?.pause(); } };
}

function pollBody(p) {
  const opts = p.poll.options || [];
  const total = new Set(opts.flatMap((o) => o.votes || [])).size;
  const max = Math.max(1, ...opts.map((o) => (o.votes || []).length));
  return `<div class="poll-q">${esc(p.poll.question)}</div>
    ${opts.map((o) => {
      const v = o.votes || [];
      const pct = total ? Math.round((v.length / total) * 100) : 0;
      const mine = v.includes(state.me);
      return `<button class="poll-opt ${mine ? 'mine' : ''} ${p.poll.closed ? 'closed' : ''}" data-act="vote" data-id="${p.id}" data-opt="${o.id}" style="--p:${total ? (v.length / max) * 100 : 0}%">
        <span class="fill"></span><span class="tick">${mine ? I.check : ''}</span>
        <span class="txt">${esc(o.text)}</span>
        ${v.length ? `<span class="av-stack">${v.slice(0, 3).map((id) => avatar(id, 22)).join('')}</span>` : ''}
        <span class="pct">${pct}%</span></button>`;
    }).join('')}
    <div class="small muted">${plural(total, 'Stimme', 'Stimmen')}${p.poll.multi ? ' · Mehrfachauswahl' : ''}${p.poll.closed ? ' · <b>Beendet</b>' : ''}</div>`;
}

function eventBody(p) {
  const e = p.event;
  const r = e.rsvp || {};
  const who = (v) => Object.keys(r).filter((k) => r[k] === v);
  const btn = (v, label, emoji) => {
    const list = who(v);
    return `<button class="${v} ${r[state.me] === v ? 'on' : ''}" data-act="rsvp" data-id="${p.id}" data-v="${v}"><span>${emoji} ${label}</span>${list.length ? `<span class="av-stack">${list.slice(0, 4).map((id) => avatar(id, 20)).join('')}</span>` : '<span class="small muted">–</span>'}</button>`;
  };
  return `<div class="event">
      <div class="date-block"><div class="m">${fmt(e.date, { month: 'short' }).replace('.', '')}</div><div class="d">${parseISO(e.date).getDate()}</div><div class="w">${fmt(e.date, { weekday: 'short' }).replace('.', '')}</div></div>
      <div style="flex:1;min-width:0">
        <div class="event-title">${esc(e.title)}</div>
        <div class="event-meta">
          <span>${I.cal}${esc(fmtDay(e.date))}${e.time ? `, ${esc(e.time)}${e.endTime ? `–${esc(e.endTime)}` : ''} Uhr` : ''}</span>
          ${e.location ? `<span>${I.pin}${esc(e.location)}</span>` : ''}
        </div>
      </div>
    </div>
    ${e.desc ? `<div class="post-text" style="margin-top:10px">${esc(e.desc)}</div>` : ''}
    <div class="rsvp">${btn('yes', 'Dabei', '✅')}${btn('maybe', 'Vielleicht', '🤔')}${btn('no', 'Nicht dabei', '❌')}</div>`;
}

/* ═══════════════════════════════════════════════════════════════════════════
   Ansichten
   ═══════════════════════════════════════════════════════════════════════════ */

/* ─── „Neues“: Ankündigungen stehen in js/news.js (auch für die Push-Mitteilungen) ─── */
/** Kachel „Neues“: neueste Meldung oben, ältere darunter – in der Kachel scrollbar */
function newsCard() {
  if (!NEWS.length) return '';
  const entry = (n, i) => `<div class="news-entry">
      <div class="news-meta"><span class="news-badge ${i ? 'old' : ''} ${/wichtig/i.test(n.label || '') ? 'important' : ''}">${esc(n.label || '✨ Neue Funktionen')}</span><span class="small muted">${esc(fmt(n.date, { day: 'numeric', month: 'long' }))}</span></div>
      <div class="news-list">${n.items.map((it) => `<div class="news-item"><span class="news-ico">${it.icon}</span>
        <div class="main"><div class="title">${esc(it.title)}</div><div class="small muted">${esc(it.text)}</div>
        ${it.act ? `<button class="link news-btn" data-act="${it.act}" ${it.v ? `data-v="${it.v}"` : ''}>${esc(it.btn)} ›</button>` : ''}</div></div>`).join('')}</div>
    </div>`;
  return `<section class="card news-card">
    <div class="news-head"><h2>Neues</h2>${NEWS.length > 1 ? `<span class="small muted">${NEWS.length} Updates · scrollen für ältere</span>` : ''}</div>
    <div class="news-scroll ${NEWS.length > 1 ? 'more' : ''}" tabindex="0" aria-label="Neuigkeiten">${NEWS.map(entry).join('')}</div>
  </section>`;
}
// Schatten unten ausblenden, sobald man ganz unten angekommen ist
document.addEventListener('scroll', (e) => {
  const el = e.target;
  if (el?.classList?.contains('news-scroll')) { newsScrollTop = el.scrollTop; el.classList.toggle('more', el.scrollTop + el.clientHeight < el.scrollHeight - 4); }
}, true);
let newsScrollTop = 0;

const VIEWS = {
  termine: () => termineView(),
  home() {
    const m = me();
    const mine = myOpenTasks().sort(sortTasks);
    const overdue = openTasks().filter((t) => t.due && t.due < today());
    const todayCount = openTasks().filter((t) => t.due === today()).length;
    const next = pickups(today(), addDays(today(), 60), 'mine');
    const nextDate = next.find((p) => !p.done)?.date;
    const nextGroup = nextDate ? next.filter((p) => p.date === nextDate) : [];
    const soon = nextDate && daysBetween(today(), nextDate) <= 1;
    const people = membersSorted();
    const maxLoad = Math.max(1, ...people.map((p) => openTasks().filter((t) => t.assignee === p.id).length));

    return `${header(fmtLong(today()), `${greeting()}, ${esc(m?.name || '')} ${esc(m?.emoji || '👋')}`)}
      ${localBanner()}
      ${samsungChromeCard() || pushSetupCard()}
      ${birthdayCard()}
      ${nyeCard()}
      ${newsCard()}
      ${weatherCard()}
      <div class="kpis">
        <button class="kpi card" data-act="goto-tasks" data-v="mine"><div class="n">${mine.length}</div><div class="l">Für dich offen</div></button>
        <button class="kpi card" data-act="goto-tasks" data-v="all"><div class="n">${todayCount}</div><div class="l">Heute fällig</div></button>
        <button class="kpi card ${overdue.length ? 'red' : ''}" data-act="goto-tasks" data-v="all"><div class="n">${overdue.length}</div><div class="l">Überfällig</div></button>
      </div>
      <div class="home-grid"><div>
      <h2 class="section-title"><span class="st-main">Nächste Abholung${nextDate ? `<span class="st-when ${soon ? 'soon' : ''}">${esc(fmtDay(nextDate))}</span>` : ''}</span> <button class="link" data-act="tab" data-v="trash">Plan</button></h2>
      ${nextGroup.length ? `<div class="card hero-trash ${soon ? 'soon' : ''}">
        ${nextGroup.map((p, i) => `<div class="next-pickup" ${i ? 'style="margin-top:16px"' : ''}>
          ${binIcon(p.bin, true)}
          <div style="flex:1;min-width:0">
            <div style="font-weight:700">${esc(p.bin.name)}</div>
            <div class="small muted bin-who">${binWhoHtml(p)}${soon && !p.done ? ' · am Vorabend rausstellen' : ''}</div>
            ${p.done ? `<div class="small home-bin-done">✓ Rausgestellt von ${p.done.by === state.me ? 'dir' : esc(nameOf(p.done.by))}</div>` : ''}
          </div>
        </div>`).join('')}
      </div>` : `<div class="card empty"><div class="big">🗑️</div>Noch kein Abholplan. <br><button class="btn sm primary" style="margin-top:12px" data-act="tab" data-v="trash">Müllplan einrichten</button></div>`}

      <h2 class="section-title">Deine Aufgaben <button class="link" data-act="goto-tasks" data-v="mine">Alle</button></h2>
      ${mine.length ? `<div class="list card tight">${mine.slice(0, 5).map((t) => taskRow(t, { home: true })).join('')}</div>`
        : `<div class="card empty"><div class="big">🎉</div>Alles erledigt – gönn dir was!</div>`}

      ${apptHomeCard()}

      ${parcelsCard()}

      ${shoppingCard()}
      ${loansCard()}

      <h2 class="section-title">Wer hat was zu tun?</h2>
      <div class="people">${people.map((p) => {
        const n = openTasks().filter((t) => t.assignee === p.id).length;
        const od = openTasks().filter((t) => t.assignee === p.id && t.due && t.due < today()).length;
        return `<button class="person card" data-act="goto-person" data-id="${p.id}">
          <div class="row">${avatar(p.id, 34)}<div class="name">${nameHtml(p.id, dn(p.id))}</div></div>
          <div class="stat load">${plural(n, 'offene Aufgabe', 'offene Aufgaben')}${od ? ` · <span style="color:var(--danger)">${od} überfällig</span>` : ''}</div>
          <div class="stat">${p.id === state.me ? '<span class="presence">Das bist du</span>' : presenceText(p.id) || '<span class="presence">–</span>'}</div>
          <div class="meter"><i style="width:${(n / maxLoad) * 100}%"></i></div></button>`;
      }).join('')}</div>
      </div><div>

      ${weekReviewCard()}

      ${championCard()}

      ${birthdayList()}

      ${defectsCard()}

      ${fbTile()}
      </div></div>`;
  },

  tasks() {
    const people = membersSorted();
    let list = state.taskView === 'open' ? openTasks() : state.tasks.filter((t) => t.done);
    const fp = state.taskPerson;
    if (fp === 'mine') list = list.filter((t) => t.assignee === state.me || !t.assignee);
    else if (fp === 'none') list = list.filter((t) => !t.assignee);
    else if (fp !== 'all') list = list.filter((t) => t.assignee === fp);
    const chip = (v, label, count, av) => `<button class="chip chip-glass ${av ? '' : 'no-av'} ${fp === v ? 'on' : ''}" data-act="task-person" data-v="${v}">${av || ''}${label}${count != null ? `<span class="count">${count}</span>` : ''}</button>`;
    const cnt = (f) => openTasks().filter(f).length;

    let content = '';
    if (state.taskView === 'open') {
      const t0 = today(), w = addDays(t0, 7);
      const groups = [
        ['Überfällig', list.filter((t) => t.due && t.due < t0), 'danger'],
        ['Heute', list.filter((t) => t.due === t0)],
        ['Nächste 7 Tage', list.filter((t) => t.due > t0 && t.due <= w)],
        ['Später', list.filter((t) => t.due > w)],
        ['Ohne Datum', list.filter((t) => !t.due)],
      ];
      content = groups.filter(([, l]) => l.length).map(([label, l, cls]) => {
        const k = `tg-${label}`;
        return `<div class="group-label ${cls || ''}">${label} · ${l.length}</div><div class="list card tight">${showPart(k, l.sort(sortTasks), 10).map(taskRow).join('')}</div>${moreLess(k, l.length, 10)}`;
      }).join('');
      if (!list.length) content = `<div class="card empty"><div class="big">✨</div>Keine offenen Aufgaben${fp !== 'all' ? ' in diesem Filter' : ''}.<br><button class="btn sm primary" style="margin-top:12px" data-act="task-new">${I.plus}Aufgabe anlegen</button></div>`;
    } else {
      list.sort((a, b) => (b.doneAt || 0) - (a.doneAt || 0));
      content = list.length ? `<div class="list card tight">${showPart('tdone', list, 20).map(taskRow).join('')}</div>${moreLess('tdone', list.length, 20)}
        <div class="center" style="margin-top:14px"><button class="btn sm danger" data-act="tasks-clear">Erledigte aufräumen</button></div>`
        : `<div class="card empty"><div class="big">📭</div>Noch nichts erledigt.</div>`;
    }

    return `${header(`${openTasks().length} offen`, 'Aufgaben')}
      ${segmented([['open', 'Offen'], ['done', 'Erledigt']], state.taskView, 'task-view')}
      <div class="chips">
        ${chip('all', 'Alle', state.taskView === 'open' ? openTasks().length : null)}
        ${chip('mine', 'Meine', state.taskView === 'open' ? myOpenTasks().length : null)}
        ${people.filter((p) => p.id !== state.me).map((p) => chip(p.id, esc(dn(p.id)), state.taskView === 'open' ? cnt((t) => t.assignee === p.id) : null, avatar(p.id, 24))).join('')}
        ${chip('none', '👥 Für alle', state.taskView === 'open' ? cnt((t) => !t.assignee) : null)}
      </div>
      ${content}`;
  },

  trash() {
    const from = today();
    const scope = state.binScope;
    const list = pickups(from, addDays(from, 42), scope);
    const byDate = {};
    list.forEach((p) => (byDate[p.date] ||= []).push(p));

    // Monatskalender
    const cm = state.calMonth || from.slice(0, 7);
    const first = parseISO(cm + '-01');
    const startOffset = (first.getDay() + 6) % 7;
    const gridStart = addDays(iso(first), -startOffset);
    const monthEnd = iso(new Date(first.getFullYear(), first.getMonth() + 1, 0));
    const gridDays = Math.ceil((startOffset + parseISO(monthEnd).getDate()) / 7) * 7;
    const calPick = pickups(gridStart, addDays(gridStart, gridDays), scope);
    const calEv = state.feed.filter((p) => p.type === 'event');
    const cells = [];
    for (let i = 0; i < gridDays; i++) {
      const d = addDays(gridStart, i);
      const ps = calPick.filter((p) => p.date === d);
      const ev = calEv.filter((p) => p.event?.date === d);
      const dots = [...ps.map((p) => binColorFor(p.bin)), ...ev.map(() => '#ff3b30')].slice(0, 4);
      cells.push(`<div class="cal-day ${d.slice(0, 7) !== cm ? 'out' : ''} ${d === from ? 'today' : ''} ${dots.length ? 'has' : ''}" data-act="cal-day" data-v="${d}" role="button" aria-label="${esc(fmtLong(d))}">
        <span>${parseISO(d).getDate()}</span><span class="dots">${dots.map((c) => `<i style="--c:${esc(c)}"></i>`).join('')}</span></div>`);
    }
    const monthName = dtf({ month: 'long', year: 'numeric' }).format(first);

    if (state.trash.length && state.binView === 'done') {
      return `${header('Abholplan', 'Müllabfuhr')}
        ${segmented([['next', 'Anstehend'], ['done', 'Erledigt']], 'done', 'bin-view')}
        ${segmented([['mine', 'Für mich'], ['all', 'Ganzes Haus']], scope, 'bin-scope')}
        ${binDoneHistory(scope)}`;
    }
    return `${header('Abholplan', 'Müllabfuhr')}
      ${state.trash.length ? segmented([['next', 'Anstehend'], ['done', 'Erledigt']], 'next', 'bin-view') : ''}
      ${state.trash.length ? segmented([['mine', 'Für mich'], ['all', 'Ganzes Haus']], scope, 'bin-scope') : ''}
      ${notifyCard()}
      ${state.trash.length ? '' : `<div class="card empty"><div class="big">🗑️</div><h3>Noch keine Tonnen</h3><p class="muted" style="margin-bottom:14px">Lade den Abfallkalender eurer Stadt hoch (.ics) oder lege eure Tonnen von Hand an.</p>
        <div class="row wrap" style="justify-content:center"><button class="btn sm primary" data-act="ics-import">${I.upload}Abfallkalender hochladen</button><button class="btn sm" data-act="bin-new">${I.plus}Tonne anlegen</button></div></div>`}

      ${state.trash.length ? `<h2 class="section-title">Die nächsten 6 Wochen</h2>
      ${Object.keys(byDate).length ? Object.entries(byDate).map(([d, ps]) => `
        <div class="group-label">${esc(fmtDay(d))}${daysBetween(from, d) > 1 && daysBetween(from, d) < 7 ? ` · ${fmt(d, { day: 'numeric', month: 'long' })}` : ''}</div>
        <div class="list card tight">${ps.map((p) => `
          <div class="list-item">
            ${binIcon(p.bin)}
            <div class="main"><div class="title">${esc(p.bin.name)}</div>
              <div class="sub bin-who">${binWhoHtml(p)}${p.who && (p.bin.members || []).length ? ` · für ${esc(binFor(p.bin))}` : ''}</div></div>
          </div>
          <div class="confirm-row">${confirmBox(p)}</div>`).join('')}</div>`).join('') : `<div class="card empty">Keine Termine in den nächsten 6 Wochen.</div>`}` : ''}

      <h2 class="section-title">Kalender <span class="small muted" style="font-weight:500">Tag antippen zum Anlegen</span></h2>
      <div class="card cal">
        <div class="cal-head">
          <button class="icon-btn" data-act="cal-move" data-v="-1" aria-label="Vorheriger Monat">${I.left}</button>
          <strong>${esc(monthName)}</strong>
          <button class="icon-btn" data-act="cal-move" data-v="1" aria-label="Nächster Monat">${I.chev}</button>
        </div>
        <div class="cal-grid">${['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'].map((w) => `<div class="wd">${w}</div>`).join('')}${cells.join('')}</div>
      </div>

      ${state.trash.length ? `<h2 class="section-title">Tonnen <button class="link" data-act="bin-new">Hinzufügen</button></h2>
      ${`<div class="list card tight">${[...state.trash].filter((b) => scope === 'all' || binAppliesTo(b, state.me)).sort((a, b) => a.name.localeCompare(b.name)).map((b) => `
        <button class="list-item" data-act="bin-edit" data-id="${b.id}">
          ${binIcon(b)}
          <div class="main"><div class="title">${esc(b.name)}</div><div class="sub">${esc(binSchedule(b))} · für ${esc(binFor(b))}${b.rotationSet && (b.rotation || []).filter(member).length ? ` · reihum: ${b.rotation.filter(member).map((id) => esc(dn(id))).join(' → ')}` : ''}${b.importedBy ? ` · Kalender von ${esc(nameOf(b.importedBy))}` : ''}</div></div>
          <span class="chev">${I.chev}</span>
        </button>`).join('')}</div>`}

      <div class="row wrap" style="margin-top:14px;justify-content:center">
        <button class="btn sm chip-glass" data-act="ics-import">${I.upload}Abfallkalender hochladen (.ics)</button>
        <button class="btn sm chip-glass" data-act="ics-export">${I.cal}In meinen Kalender exportieren</button>
      </div>` : ''}`;
  },

  board() {
    if (state.feedFilter === 'event') state.feedFilter = 'all';
    let list = feedSorted().filter((p) => p.type !== 'event'); // Ereignisse leben jetzt unter „Termine“
    if (state.feedFilter !== 'all') list = list.filter((p) => p.type === state.feedFilter || (state.feedFilter === 'post' && p.type === 'voice'));
    return `${header(state.house?.name || 'Hausgemeinschaft', 'Social Hub')}
      ${segmented([['all', 'Alle'], ['post', 'Beiträge'], ['poll', 'Umfragen'], ['draw', 'Malen']], state.feedFilter, 'feed-filter')}
      <div class="card compose-prompt" style="margin-bottom:12px">
        ${avatar(state.me, 36)}
        <button class="fake-input" data-act="compose" data-v="${state.feedFilter === 'all' ? 'post' : state.feedFilter}">${state.feedFilter === 'poll' ? 'Neue Umfrage starten …' : state.feedFilter === 'draw' ? 'Etwas malen, alle raten …' : 'Was gibt\'s Neues im Haus?'}</button>
        <button class="mic-btn" data-act="compose" data-v="photo" aria-label="Foto oder Video posten">${I.photo}</button>
        <button class="mic-btn" data-act="compose" data-v="voice" aria-label="Sprachnachricht aufnehmen">${I.mic}</button>
      </div>
      <div class="stack">${list.length ? showPart(`feed-${state.feedFilter}`, list, 25).map((p) => postCard(p)).join('') : state.feedFilter === 'draw' ? `<div class="card empty"><div class="big">🎨</div>Montagsmaler: Mal etwas, und alle anderen raten, was es ist. Wer es zuerst errät, gewinnt die Runde!<div style="margin-top:12px"><button class="btn primary" data-act="compose" data-v="draw">Jetzt malen</button></div></div>` : `<div class="card empty"><div class="big">📌</div>Hier ist noch nichts. Mach den Anfang!</div>`}</div>
      ${moreLess(`feed-${state.feedFilter}`, list.length, 25, { more: 'Ältere Beiträge anzeigen' })}`;
  },

  house() {
    const people = membersSorted();
    const mode = store?.mode === 'cloud' ? 'Cloud – alle sehen dasselbe' : 'Lokal – nur dieses Gerät';
    const theme = LS.get('theme', 'auto');
    return `${header('Einstellungen', esc(state.house?.name || 'Unser Haus'))}
      ${localBanner()}
      <h2 class="section-title" style="margin-top:6px">Mitbewohner:innen <button class="link" data-act="member-new">Hinzufügen</button></h2>
      ${byFloor(people).map(([label, list]) => `<div class="group-label floor-label">${esc(label)} · ${list.length}</div>
      <div class="list card tight">${list.map((p) => {
        const open = openTasks().filter((t) => t.assignee === p.id).length;
        const done = state.tasks.filter((t) => t.doneBy === p.id).length + state.tasks.reduce((n, t) => n + (t.history || []).filter((h) => h.by === p.id).length, 0);
        return `<div class="list-item member-row">
          <button class="main" data-act="member-edit" data-id="${p.id}">
            ${avatar(p.id, 40)}
            <span class="txt"><div class="title name-row"><span>${nameHtml(p.id, dn(p.id))}</span>${founderBadge(p.id)}${nickOf(p.id) ? `<span class="floor-tag">${esc(p.name)}</span>` : ''}${p.id === state.me ? '<span class="pill blue you-pill">Du</span>' : ''}</div>
            ${presenceText(p.id) ? `<div class="sub">${presenceText(p.id)}</div>` : ''}<div class="sub">${plural(open, 'offene Aufgabe', 'offene Aufgaben')} · ${done} erledigt</div></span>
          </button>
          ${p.id !== state.me ? `<button class="icon-btn poke-btn" data-act="poke" data-id="${p.id}" aria-label="${esc(dn(p.id))} anstupsen" title="Anstupsen">👋</button>` : ''}
          ${p.id !== state.me ? `<button class="icon-btn" data-act="dm-open" data-id="${p.id}" aria-label="Nachricht an ${esc(dn(p.id))}">${I.dm}${dmUnread(p.id) ? `<b class="badge">${dmUnread(p.id)}</b>` : ''}</button>` : ''}
        </div>`;
      }).join('')}</div>`).join('')}

      <h2 class="section-title">Einladen</h2>
      <div class="card">
        <p class="muted small" style="margin-bottom:10px">${store?.mode === 'cloud'
          ? 'Schick den Link an deine Mitbewohner:innen. Sie öffnen ihn und wählen ihr Profil – fertig.'
          : 'Zum Einladen muss zuerst die Synchronisierung eingerichtet werden. Danach funktioniert der Link auf allen Geräten.'}</p>
        <div class="code">${esc(state.hid)}</div>
        <div class="row" style="margin-top:12px">
          <button class="btn block" data-act="copy-invite">${I.copy}Link kopieren</button>
          ${navigator.share ? `<button class="btn block primary" data-act="share-invite">${I.share}Teilen</button>` : ''}
        </div>
      </div>

      <h2 class="section-title">Darstellung</h2>
      ${segmented([['auto', 'Automatisch'], ['light', 'Hell'], ['dark', 'Dunkel']], theme, 'theme')}
      <div class="label" style="margin:14px 6px 8px">Farbschema</div>
      ${paletteHtml()}

      ${fbOwnerSettings()}
      <h2 class="section-title">Privatsphäre</h2>
      ${toggle('pres-on', '🟢 Online-Status anzeigen', !presenceHidden())}
      <p class="small muted" style="margin:-4px 6px 0">Wenn aus, sehen die anderen nicht, ob du gerade online bist oder wann du zuletzt da warst. Gilt für alle deine Geräte.</p>
      <p class="small muted" style="margin:8px 6px 0">🔒 Dein Profil kannst du unter „Profil wechseln & PIN“ mit einer PIN schützen. 🗂️ Fotos und Videos werden nach 4 Wochen automatisch gelöscht.</p>

      <h2 class="section-title">Gemeinsam</h2>
      <div class="menu-list">
        <button data-act="shopping"><span class="mi-emo" aria-hidden="true">🛒</span><span>Einkaufsliste fürs Haus<span class="desc">${shopOpen().length ? `${plural(shopOpen().length, 'Sache', 'Sachen')} zu besorgen` : 'Nichts zu besorgen'}${privLists().length ? ` · ${plural(privLists().length, 'private Liste', 'private Listen')}` : ''}</span></span></button>
        <button data-act="shop-private-new"><span class="mi-emo" aria-hidden="true">🔒</span><span>Private Einkaufsliste anlegen<span class="desc">Nur für dich oder mit ausgewählten Personen</span></span></button>
        <button data-act="parcel"><span class="mi-emo" aria-hidden="true">📦</span><span>Paket angenommen<span class="desc">${parcelsOpen().length ? `${plural(parcelsTotal(parcelsOpen()), 'Paket liegt', 'Pakete liegen')} gerade im Haus` : 'Jemandem Bescheid geben, dass ein Paket im Haus liegt'}</span></span></button>
        <button data-act="defects"><span class="mi-emo" aria-hidden="true">🔧</span><span>Mängelmelder<span class="desc">${defectsOpen().length ? `${plural(defectsOpen().length, 'offener Mangel', 'offene Mängel')}` : 'Alles in Ordnung'} · Kaputtes mit Foto melden</span></span></button>
        <button data-act="loans"><span class="mi-emo" aria-hidden="true">🔁</span><span>Verleih-Liste<span class="desc">${loansOpen().length ? `${plural(loansOpen().length, 'Sache', 'Sachen')} verliehen` : 'Nichts verliehen'} · Erinnerung nach einer Woche</span></span></button>
      </div>

      <h2 class="section-title">Über mich</h2>
      <div class="menu-list">
        <button data-act="bday-set"><span class="mi-emo" aria-hidden="true">🎂</span><span>Mein Geburtstag<span class="desc">${bdayOf(me()) ? `${esc(bdayLabel(bdayOf(me())))}${bdayYear(me()) ? ` ${bdayYear(me())}` : ''} · noch ${daysToBday(me()) === 0 ? 'heute 🎉' : plural(daysToBday(me()), 'Tag', 'Tage')}` : 'Nicht eingetragen · alle werden erinnert, Jahr freiwillig'}</span></span></button>
        <button data-act="away-set"><span class="mi-emo" aria-hidden="true">🏝️</span><span>Abwesenheit / Urlaub<span class="desc">${esc(awayDesc())}</span></span></button>
      </div>

      <h2 class="section-title">Über die App</h2>
      <div class="menu-list">
        <button data-act="about">${I.sparkle}<span>Wofür ist die App hilfreich?<span class="desc">Alle Funktionen und Vorteile im Überblick</span></span></button>
        <button data-act="tab" data-v="home"><span class="mi-emo" aria-hidden="true">📰</span><span>Neues in der App<span class="desc">${NEWS.length} Updates · auf der Startseite ganz oben</span></span></button>
      </div>

      <h2 class="section-title">Konto & Daten</h2>
      <div class="menu-list">
        <button data-act="notify">${I.bell}<span>Mitteilungen<span class="desc">${esc(notifyDesc())}</span></span></button>
        <button data-act="switch-user">${I.user}<span>Profil wechseln & PIN<span class="desc">Angemeldet als ${esc(me()?.name || '–')} · ${hasPin(state.me) ? '🔒 PIN aktiv' : 'ohne PIN'}</span></span></button>
        <button data-act="cloud">${I.cloud}<span>Synchronisierung<span class="desc">${esc(mode)}</span></span></button>
        <button data-act="house-rename">${I.pen}<span>Haus umbenennen<span class="desc">Aktuell: ${esc(state.house?.name || 'Unser Haus')}</span></span></button>
        <button data-act="export">${I.download}<span>Backup herunterladen<span class="desc">Aufgaben, Beiträge, Müllplan, Listen & mehr als Datei (ohne Fotos/Videos)</span></span></button>
        ${houseAdmin() === state.me ? `<button data-act="vpdiag">${I.cal}<span>Anzeige-Diagnose<span class="desc">${LS.get('vpdiag', false) ? 'An – Messwerte oben links' : 'Aus – nur zur Fehlersuche'}</span></span></button>` : ''}
        <button data-act="import">${I.upload}<span>Backup wiederherstellen<span class="desc">Aus einer zuvor heruntergeladenen Datei</span></span></button>
        <button class="danger" data-act="leave">${I.door}<span>Haus auf diesem Gerät verlassen<span class="desc">Die Daten bleiben für alle anderen erhalten</span></span></button>
      </div>
      <p class="center small muted" style="margin-top:22px">Vermietertagebuch · mit 💜 für eure Hausgemeinschaft</p>`;
  },
};


/* ═══════════════════════════════════════════════════════════════════════════
   Stockwerke
   ═══════════════════════════════════════════════════════════════════════════ */
const FLOORS = [['dg', 'Dachgeschoss'], ['og2', '2. Obergeschoss'], ['og1', '1. Obergeschoss'], ['eg', 'Erdgeschoss'], ['keller', 'Keller']];
const floorName = (f) => FLOORS.find(([k]) => k === f)?.[1] || '';
// Erstbelegung: wer wo wohnt (nur solange bei einer Person noch nie ein Stockwerk gespeichert war)
const FLOOR_SEED = { julia: 'keller', robert: 'keller', susanne: 'eg', nico: 'og1', flo: 'og1', florian: 'og1' };
function seedFloors() {
  if (!state.synced.has('members')) return;
  state.members.forEach((m) => {
    if (m.floor !== undefined) return;
    const f = FLOOR_SEED[String(m.name || '').trim().split(/\s+/)[0].toLowerCase()];
    if (f) mutate('members', m.id, (x) => (x.floor === undefined ? { ...x, floor: f } : x));
  });
}
/** Mitglieder nach Stockwerk (von oben nach unten) gruppiert */
function byFloor(people) {
  return [...FLOORS, [null, 'Ohne Stockwerk']]
    .map(([k, label]) => [label, people.filter((p) => (k ? p.floor === k : !FLOORS.some(([f]) => f === p.floor)))])
    .filter(([, l]) => l.length);
}

/* ═══════════════════════════════════════════════════════════════════════════
   Privatnachrichten
   Jede Nachricht: { members: [a, b], author, to, text, voice?, taskId?, createdAt, read }
   Geladen werden nur Nachrichten, an denen man selbst beteiligt ist.
   ═══════════════════════════════════════════════════════════════════════════ */
let dmUnsub = null, dmSubFor = null;
function ensureDmSub() {
  if (!store || !state.me || dmSubFor === state.me) return;
  dmUnsub?.();
  dmSubFor = state.me;
  state.messages = [];
  dmUnsub = store.subscribe('messages', (list) => { state.messages = sanitize('messages', list); render(); }, { field: 'members', contains: state.me });
  remUnsub?.();
  state.reminders = [];
  remUnsub = store.subscribe('reminders', (list) => { state.reminders = list; render(); checkDueReminders(); }, { field: 'members', contains: state.me });
}
/* ─── „Später erinnern“ an eine Privatnachricht ───────────────────────────────
   reminders: { members: [ich], msgId, peer, text, at, sent }. Die Push-Mitteilung verschickt
   scripts/send-reminders.mjs (alle 5 Minuten); ist die App gerade offen, erinnert sie selbst. */
let remUnsub = null;
const myReminder = (mid) => (state.reminders || []).find((r) => r.msgId === mid && !r.sent && r.members?.includes(state.me));
function checkDueReminders() {
  for (const r of state.reminders || []) {
    if (r.sent || !r.members?.includes(state.me) || r.at > Date.now()) continue;
    mutate('reminders', r.id, (x) => ({ ...x, sent: true, sentBy: 'app' }));
    toast(`⏰ Erinnerung: ${snippet(r.text, 80)}`, 6000);
    haptic([20, 60, 20]);
  }
}
setInterval(() => { if (!document.hidden && state.ready) checkDueReminders(); }, 30000);
function remindSheet(m, peer) {
  const at = (h, addDay = 0) => { const d = new Date(); d.setDate(d.getDate() + addDay); d.setHours(h, 0, 0, 0); return d.getTime(); };
  const now = Date.now(), evening = at(19), opts = [
    ['1h', 'In 1 Stunde', now + 3600e3],
    ...(evening - now > 30 * 60e3 ? [['ev', 'Heute Abend um 19 Uhr', evening]] : []),
    ['mo', 'Morgen früh um 8 Uhr', at(8, 1)],
    ['me', 'Morgen Abend um 19 Uhr', at(19, 1)],
  ];
  const cur = myReminder(m.id);
  const pad = (n) => String(n).padStart(2, '0'), d0 = new Date(now + 2 * 3600e3);
  const local = `${d0.getFullYear()}-${pad(d0.getMonth() + 1)}-${pad(d0.getDate())}T${pad(d0.getHours())}:00`;
  openSheet({
    title: '⏰ Später erinnern',
    html: `<p class="small muted" style="margin:0 0 12px">„${esc(snippet(dmPreview({ ...m, author: '' }), 90))}“</p>
      ${cur ? `<div class="rem-cur">⏰ Erinnerung am ${esc(fmt(iso(new Date(cur.at)), { weekday: 'short', day: 'numeric', month: 'short' }))} um ${hhmm(cur.at)} <button class="link" data-rem-del>Löschen</button></div>` : ''}
      <div class="menu-list">${opts.map(([k, l, t]) => `<button data-rem="${t}"><span class="mi-emo" aria-hidden="true">⏰</span><span>${l}<span class="desc">${esc(fmt(iso(new Date(t)), { weekday: 'long' }))}, ${hhmm(t)} Uhr</span></span></button>`).join('')}</div>
      <form id="remf" class="row" style="gap:8px;margin-top:12px"><input id="rem-at" type="datetime-local" value="${local}" style="flex:1"><button class="btn primary" type="submit">Merken</button></form>`,
    onMount: (api) => {
      const save = (t) => {
        if (!(t > Date.now() + 60e3)) return toast('Bitte eine Zeit in der Zukunft wählen');
        if (cur) removeDoc('reminders', cur.id);
        addDoc('reminders', { members: [state.me], msgId: m.id, peer, text: snippet(dmPreview({ ...m, author: '' }), 140), at: t, sent: false, createdAt: Date.now() });
        haptic(8); toast(`⏰ Ich erinnere dich ${fmt(iso(new Date(t)), { weekday: 'short' })} um ${hhmm(t)} Uhr`);
        api.close();
      };
      api.body.addEventListener('click', (e) => {
        const b = e.target.closest('[data-rem]');
        if (b) save(+b.dataset.rem);
        if (e.target.closest('[data-rem-del]')) { removeDoc('reminders', cur.id); toast('Erinnerung gelöscht'); api.close(); }
      });
      $('#remf', api.el).onsubmit = (e) => { e.preventDefault(); save(new Date($('#rem-at', api.el).value).getTime()); };
    },
  });
}
/** Nachricht im Chat anheften (für beide sichtbar oben im Chat) */
function dmPin(m) {
  const on = !m.pinned;
  mutate('messages', m.id, (x) => ({ ...x, pinned: on, pinnedAt: on ? Date.now() : null, pinnedBy: on ? state.me : null }));
  haptic(8); toast(on ? '📌 Angeheftet' : 'Nicht mehr angeheftet');
}
const dmWith = (id) => state.messages
  .filter((m) => id !== state.me && m.members?.includes(id) && m.members?.includes(state.me))
  .sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
const dmUnread = (id = null) => state.messages.filter((m) => m.to === state.me && !m.read && (!id || m.author === id)).length;
function dmMarkRead(id) {
  state.messages.filter((m) => m.author === id && m.to === state.me && !m.read)
    .forEach((m) => mutate('messages', m.id, (x) => ({ ...x, read: true, readAt: Date.now() })));
}
const hhmm = (ts) => { const d = new Date(ts); return Number.isNaN(+d) ? '' : dtf({ hour: '2-digit', minute: '2-digit' }).format(d); };
function shortTime(ts) {
  const d = iso(new Date(ts));
  if (d === today()) return hhmm(ts);
  if (d === addDays(today(), -1)) return 'Gestern';
  return safeFmt({ day: '2-digit', month: '2-digit' }, ts);
}
function dmPreview(m) {
  const who = m.author === state.me ? 'Du: ' : '';
  if (m.sticker) return `${who}🌟 Sticker`;
  if (m.voice) return `${who}🎤 Sprachnachricht (${fmtDur(m.voice.duration)})`;
  if (m.media?.length && m.media.every((x) => x.kind === 'gif' || x.gif)) return `${who}🎞️ GIF${m.text ? ` · ${snippet(m.text, 40)}` : ''}`;
  if (m.media?.length) return `${who}${m.media.every((x) => x.kind === 'video') ? '🎬 Video' : '📷 Foto'}${m.media.length > 1 ? ` (${m.media.length})` : ''}${m.text ? ` · ${snippet(m.text, 40)}` : ''}`;
  if (m.game) return `${who}🎮 ${GAMES[m.game.kind]?.name || 'Minispiel'}`;
  if (m.taskId) return `${who}📋 ${state.tasks.find((t) => t.id === m.taskId)?.title || 'Aufgabe'}`;
  if (m.feedbackId) { const f = state.feedback.find((x) => x.id === m.feedbackId); return `${who}${f?.kind === 'bug' ? '🐞 Bug' : '💡 Wunsch'}: ${f?.title || 'gelöscht'}`; }
  return who + snippet(m.text, 60);
}
function sendDm(to, data, { push = true, pushBody = null } = {}) {
  addDoc('messages', { members: [state.me, to].sort(), author: state.me, to, createdAt: Date.now(), read: false, text: '', ...data });
  haptic(8);
  if (push) {
    const body = pushBody || (data.voice ? `🎤 Sprachnachricht (${fmtDur(data.voice.duration)})` : snippet(data.text, 160));
    emit('dm', { title: `💬 ${myName()}`, body, to: [to], tab: `dm:${state.me}`, tag: `dm-${state.me}` });
  }
}

function dmTaskCard(m) {
  const t = state.tasks.find((x) => x.id === m.taskId);
  if (!t) return '<div class="small muted">📋 Aufgabe wurde gelöscht</div>';
  const status = t.done ? `✓ erledigt von ${t.doneByAll ? 'allen' : esc(nameOf(t.doneBy))}` : `${t.assignee ? `Für ${t.assignee === state.me ? 'dich' : esc(nameOf(t.assignee))}` : isPartTask(t) ? `Für alle · ${partNeeded(t).length - partMissing(t).length}/${partNeeded(t).length} fertig` : 'Für alle'}${t.due ? ` · fällig ${esc(fmtDay(t.due))}` : ''}`;
  return `<div class="dm-task ${t.done ? 'done' : ''}">
    <button class="check ${t.done || (isPartTask(t) && partsOf(t).includes(state.me)) ? 'on' : ''}" data-act="task-toggle" data-id="${t.id}" aria-label="${t.done ? 'Wieder öffnen' : 'Erledigen'}">${I.check}</button>
    <button class="main" data-act="task-edit" data-id="${t.id}"><div class="eyebrow-s">📋 Aufgabe</div><div class="title">${esc(t.title)}</div><div class="sub">${status}</div></button>
  </div>`;
}
function dmFeedbackCard(m) {
  const f = state.feedback.find((x) => x.id === m.feedbackId);
  if (!f) return '<div class="small muted">💬 Meldung wurde gelöscht</div>';
  const [ico, label] = FB_KIND[f.kind] || FB_KIND.wish;
  const [stTxt, stCls] = FB_STATUS[f.status] || FB_STATUS.open;
  return `<button class="dm-fb" data-act="fb-open" data-id="${f.id}">
    <div class="eyebrow-s">${ico} ${f.kind === 'bug' ? 'Bug-Meldung' : 'Neuer Wunsch'}</div>
    <div class="title">${esc(f.title)}</div>
    ${f.text ? `<div class="fb-text">${esc(f.text)}</div>` : ''}
    <div class="sub"><span class="pill ${stCls}">${stTxt}</span>${(f.votes || []).length > 1 ? `<span>👍 ${(f.votes || []).length}</span>` : ''}<span class="dm-fb-go">Öffnen ›</span></div>
  </button>`;
}

/* ═══════════════════════════════════════════════════════════════════════════
   Minispiele im Privatchat (Spiellogik in games.js)
   Ein Spiel ist eine Privatnachricht mit dem Feld `game`. Jeder Zug ändert diese Nachricht,
   die andere Person bekommt eine Mitteilung, wenn sie dran ist.
   ═══════════════════════════════════════════════════════════════════════════ */
const gameMsg = (mid) => state.messages.find((m) => m.id === mid && m.game);
const gName = (g) => GAMES[g.kind]?.name || 'Spiel';
const gIcon = (g) => GAMES[g.kind]?.icon || '🎮';
const oppOf = (g) => g.players.find((p) => p !== state.me) || g.players[0];
/** Kurzer Status aus meiner Sicht: { text, cls } */
function gameStatus(g) {
  const opp = oppOf(g), on = dn(opp);
  if (g.winner === 'draw') return { text: '🤝 Unentschieden', cls: 'draw' };
  if (g.winner) {
    if (g.kind === 'emoji') {
      if (g.solved) return g.winner === state.me ? { text: '🎉 Du hast es erraten!', cls: 'won' } : { text: `🎉 ${on} hat es erraten`, cls: 'lost' };
      return g.author === state.me ? { text: `😎 ${on} kam nicht drauf`, cls: 'won' } : { text: '😅 Nicht erraten', cls: 'lost' };
    }
    return g.winner === state.me ? { text: '🏆 Du hast gewonnen!', cls: 'won' } : { text: `🏆 ${on} hat gewonnen`, cls: 'lost' };
  }
  const wait = waitingFor(g);
  if (g.kind === 'ships' && g.phase === 'setup') return wait.includes(state.me) ? { text: '⚓ Stell deine Flotte auf', cls: 'turn' } : { text: `⏳ ${on} stellt noch auf`, cls: '' };
  if (g.kind === 'wort' && g.phase === 'setup') return wait.includes(state.me) ? { text: '🔤 Denk dir ein Wort aus', cls: 'turn' } : { text: `⏳ ${on} denkt sich ein Wort aus`, cls: '' };
  if (g.kind === 'wort') return wait.includes(state.me) ? { text: '🤔 Du rätst!', cls: 'turn' } : { text: `⏳ ${on} rät noch`, cls: '' };
  if (wait.includes(state.me)) return { text: g.kind === 'emoji' ? '🤔 Du rätst!' : '👉 Du bist dran!', cls: 'turn' };
  return { text: `⏳ ${on} ist dran`, cls: '' };
}
function dmGameCard(m) {
  const g = m.game, st = gameStatus(g);
  let mini = '';
  if (g.kind === 'ttt') mini = `<div class="ttt-mini">${g.board.map((c, i) => `<i class="${c ? c.toLowerCase() : ''} ${g.line?.includes(i) ? 'win' : ''}">${c === 'X' ? '✕' : c === 'O' ? '◯' : ''}</i>`).join('')}</div>`;
  else if (g.kind === 'emoji') mini = `<div class="emo-mini">${esc(g.emojis)}</div>`;
  else if (g.kind === 'vier') mini = `<div class="vier-mini">${g.board.map((c, i) => `<i class="${c === 'R' ? 'r' : c === 'G' ? 'g' : ''} ${g.line?.includes(i) ? 'win' : ''}"></i>`).join('')}</div>`;
  else if (g.kind === 'ships') mini = `<div class="rps-mini">🚢 Versenkt: Du <b>${shipsSunk(g, state.me).length} : ${shipsSunk(g, oppOf(g)).length}</b> ${esc(dn(oppOf(g)))}<small>von ${FLEET.length} Schiffen</small></div>`;
  else if (g.kind === 'wort') mini = `<div class="rps-mini">🔤 Versuche: Du <b>${(g.guesses[state.me] || []).length}</b> · ${esc(dn(oppOf(g)))} <b>${(g.guesses[oppOf(g)] || []).length}</b><small>höchstens ${WORT_TRIES} Versuche</small></div>`;
  else if (g.kind === 'memory') mini = `<div class="rps-mini">🃏 Paare: Du <b>${g.score[state.me] || 0} : ${g.score[oppOf(g)] || 0}</b> ${esc(dn(oppOf(g)))}<small>von ${MEM_PAIRS} Paaren</small></div>`;
  else if (g.kind === 'rps') mini = `<div class="rps-mini">Du <b>${g.score[state.me] || 0} : ${g.score[oppOf(g)] || 0}</b> ${esc(dn(oppOf(g)))}${g.stake ? `<small>🎯 ${esc(g.stake)}</small>` : ''}</div>`;
  else if (g.kind === 'farben') mini = `<div class="fb-mini">${farbenCard(topCard(g), { small: true, wish: g.wish })}<span>Du: ${plural(g.hands[state.me]?.length || 0, 'Karte', 'Karten')} · ${esc(dn(oppOf(g)))}: ${g.hands[oppOf(g)]?.length || 0}</span></div>`;
  return `<button class="dm-game ${st.cls}" data-act="game-open" data-id="${m.id}">
    <div class="eyebrow-s">🎮 Minispiel · ${gIcon(g)} ${esc(gName(g))}</div>
    ${mini}
    <div class="dm-game-st">${esc(st.text)}</div>
    <span class="dm-game-go">${g.winner ? 'Ansehen' : waitingFor(g).includes(state.me) ? 'Spielen' : 'Öffnen'} ›</span>
  </button>`;
}

/** Auswahl im „+“-Menü des Privatchats */
function gamePicker(to) {
  openSheet({
    title: '🎮 Minispiel starten',
    html: `<p class="small muted" style="margin:0 0 12px">Gegen ${nameHtml(to, dn(to))}. Ihr spielt abwechselnd, wer dran ist, bekommt eine Mitteilung.</p>
      <div class="menu-list game-pick">${Object.entries(GAMES).map(([k, x]) => `<button data-g="${k}"><span class="mi-emo" aria-hidden="true">${x.icon}</span><span>${x.name}<span class="desc">${x.desc}</span></span></button>`).join('')}</div>`,
    onMount: (api) => api.body.addEventListener('click', (e) => {
      const b = e.target.closest('[data-g]');
      if (!b) return;
      api.close();
      const k = b.dataset.g;
      if (k === 'emoji') setTimeout(() => emojiCreateSheet(to), 150);
      else if (k === 'rps') setTimeout(() => rpsCreateSheet(to), 150);
      else startGame(to, simpleGame(k, state.me, to));
    }),
  });
}
/** Spiele ohne eigenes Startfenster */
const simpleGame = (k, a, b) => ({ ttt: tttNew, vier: vierNew, ships: shipsNew, wort: wortNew, memory: memoryNew }[k] || farbenNew)(a, b);
function startGame(to, game) {
  const g = { ...game, by: state.me, startedAt: Date.now() };
  const mid = newId();
  addDoc('messages', { id: mid, members: [state.me, to].sort(), author: state.me, to, createdAt: Date.now(), read: false, text: '', game: g });
  haptic(10);
  emit('game', { title: `🎮 ${myName()} fordert dich heraus`, body: `${gIcon(g)} ${gName(g)}${g.kind === 'rps' && g.stake ? ` · Einsatz: ${g.stake}` : ''}${g.kind === 'emoji' ? ' · Errätst du es?' : ''}`, to: [to], tab: `dm:${state.me}`, tag: `game-${mid}` });
  setTimeout(() => gameSheet(mid), 200);
}
function emojiCreateSheet(to) {
  openSheet({
    title: '🧩 Emoji-Rätsel',
    html: `<form id="emf">
      <p class="small muted" style="margin:0 0 12px">Denk dir einen Begriff aus und beschreibe ihn nur mit Emojis. ${esc(dn(to))} hat ${EMOJI_TRIES} Versuche und bekommt nach jedem Fehlversuch einen Buchstaben verraten.</p>
      <div class="field"><label for="em-a">Begriff (bleibt geheim)</label><input id="em-a" maxlength="40" required placeholder="z. B. Weihnachtsmarkt" autocomplete="off"></div>
      <div class="field"><label for="em-e">Emojis</label><input id="em-e" maxlength="60" required placeholder="z. B. 🎄🍷🎪" autocomplete="off" inputmode="text"></div>
      <div class="field"><label for="em-h">Kategorie (optional)</label><input id="em-h" maxlength="60" placeholder="z. B. Film, Essen, Ort, jemand aus dem Haus"></div>
      <div class="sheet-actions"><button class="btn primary" type="submit">Rätsel senden</button></div>
    </form>`,
    onMount: (api) => {
      const f = $('#emf', api.el);
      f.onsubmit = (e) => {
        e.preventDefault();
        const a = $('#em-a', f).value.trim(), em = $('#em-e', f).value.trim();
        if (!a || !em) return toast('Bitte Begriff und Emojis eintragen');
        if (/[a-zA-ZäöüÄÖÜß]{3,}/.test(em)) return toast('Bei den Emojis bitte keine Wörter verraten 😉');
        api.close();
        startGame(to, emojiNew(state.me, to, a, em, $('#em-h', f).value));
      };
    },
  });
}
const RPS_STAKES = ['Verlierer bringt den Müll raus', 'Verlierer spült ab', 'Verlierer gibt einen aus', 'Nur zum Spaß'];
function rpsCreateSheet(to, stake = '') {
  openSheet({
    title: '✊ Schnick-Schnack-Duell',
    html: `<form id="rpf">
      <p class="small muted" style="margin:0 0 12px">Schere, Stein, Papier: Ihr wählt gleichzeitig und geheim. Wer zuerst 2 Runden gewinnt, hat das Duell gewonnen.</p>
      <div class="field"><label for="rp-s">Einsatz (optional)</label><input id="rp-s" maxlength="80" placeholder="Worum spielt ihr?" value="${esc(stake)}"></div>
      <div class="rps-stakes" role="group" aria-label="Einsatz-Vorschläge">${RPS_STAKES.map((x) => { const on = x === 'Nur zum Spaß' ? !stake : stake === x; return `<button type="button" class="chip chip-glass no-av ${on ? 'on' : ''}" data-stake="${esc(x)}" aria-pressed="${on}">${esc(x)}</button>`; }).join('')}</div>
      <div class="sheet-actions"><button class="btn primary" type="submit">Duell starten</button></div>
    </form>`,
    onMount: (api) => {
      const f = $('#rpf', api.el);
      const inp = $('#rp-s', f);
      const mark = () => f.querySelectorAll('[data-stake]').forEach((b) => { const on = b.dataset.stake === 'Nur zum Spaß' ? !inp.value.trim() : inp.value.trim() === b.dataset.stake; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
      f.addEventListener('click', (e) => {
        const c = e.target.closest('[data-stake]');
        if (!c) return;
        e.preventDefault(); e.stopPropagation();
        inp.value = c.dataset.stake === 'Nur zum Spaß' ? '' : c.dataset.stake;
        mark(); haptic(8);
      });
      inp.addEventListener('input', mark);
      f.onsubmit = (e) => { e.preventDefault(); api.close(); startGame(to, rpsNew(state.me, to, $('#rp-s', f).value.trim())); };
    },
  });
}

/** Zug ausführen (sicher gegen gleichzeitige Züge) und die andere Person benachrichtigen */
function gameMove(mid, fn) {
  const m0 = gameMsg(mid);
  if (!m0) return false;
  const before = m0.game;
  const test = fn(structuredClone(before));
  if (!test) { haptic([10, 40, 10]); return false; }
  mutate('messages', mid, (cur) => {
    if (!cur.game) return cur;
    const n = fn(cur.game);
    return n ? { ...cur, game: { ...n, by: state.me, at: Date.now() } } : cur;
  }, { verify: true });
  haptic(8);
  const g = gameMsg(mid)?.game;
  if (!g) return true;
  const opp = oppOf(g);
  const msg = { to: [opp], tab: `dm:${state.me}`, tag: `game-${mid}` };
  if (g.winner && !before.winner) {
    const lostMe = g.winner !== state.me && g.winner !== 'draw';
    if (g.winner === state.me) gameConfetti();
    const title = g.winner === 'draw' ? `🤝 ${gName(g)}: Unentschieden`
      : g.kind === 'emoji' ? (g.solved ? `🎉 ${myName()} hat dein Emoji-Rätsel erraten` : `😅 ${myName()} kam nicht auf „${g.answer}“`)
        : lostMe ? `🏆 Du hast ${gName(g)} gewonnen!` : `😅 ${myName()} hat ${gName(g)} gewonnen`;
    emit('game', { ...msg, title, body: g.kind === 'rps' && g.stake ? `Einsatz: ${g.stake}` : 'Revanche? 😉' });
  } else if (waitingFor(g).includes(opp) && (g.kind === 'rps' || !waitingFor(before).includes(opp))) {
    emit('game', { ...msg, title: g.kind === 'rps' ? `✊ ${myName()} hat gewählt, du bist dran` : `🎮 Du bist dran: ${gName(g)}`, body: `${gIcon(g)} ${gName(g)} gegen ${myName()}` });
  }
  return true;
}
function gameConfetti() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const box = document.createElement('div');
  box.className = 'confetti';
  const colors = ['#ff8a3d', '#1fb5b0', '#8b5cf6', '#ec4899', '#ffd43b', '#4dabf7'];
  box.innerHTML = Array.from({ length: 60 }, () => `<i style="left:${Math.random() * 100}%;background:${colors[Math.floor(Math.random() * colors.length)]};animation-duration:${2 + Math.random() * 1.5}s;animation-delay:${Math.random() * 0.5}s;--r:${Math.random() * 720 - 360}deg"></i>`).join('');
  document.body.appendChild(box);
  setTimeout(() => box.remove(), 4200);
}
function rematch(mid) {
  const g = gameMsg(mid)?.game;
  if (!g) return;
  const to = oppOf(g);
  if (g.kind === 'emoji') return emojiCreateSheet(to);
  if (g.kind === 'rps') return startGame(to, rpsNew(state.me, to, g.stake));
  startGame(to, simpleGame(g.kind, state.me, to));
}

/** Spielfenster – aktualisiert sich live, wenn die andere Person zieht */
const gameUi = {}, gameCheered = new Set();
function gameSheet(mid) {
  if (!gameMsg(mid)) return toast('Dieses Spiel gibt es nicht mehr');
  const ui = (gameUi[mid] = { pick: null, gift: false });
  let lastKey = '';
  const paint = (api) => {
    const m = gameMsg(mid);
    if (!m) { api.close(); return; }
    const key = JSON.stringify(m.game) + JSON.stringify(ui);
    if (key === lastKey) return;
    lastKey = key;
    $('#gm', api.el).innerHTML = gameBody(m);
    if (m.game.winner === state.me && !gameCheered.has(mid)) { gameCheered.add(mid); if (m.game.by !== state.me) gameConfetti(); }
  };
  openSheet({
    title: `${gIcon(gameMsg(mid).game)} ${gName(gameMsg(mid).game)}`,
    html: '<div id="gm" class="game-wrap"></div>',
    refresh: paint,
    onMount: (api) => {
      paint(api);
      // Solange das Spiel offen ist: regelmäßig den echten Stand holen (falls die Live-Verbindung hängt)
      resyncDoc('messages', mid);
      const poll = setInterval(() => { if (api.closed) return clearInterval(poll); if (!document.hidden && !gameMsg(mid)?.game?.winner) resyncDoc('messages', mid); }, 15000);
      // Wortduell: am PC auch mit der echten Tastatur tippen
      if (gameMsg(mid)?.game.kind === 'wort') {
        const onKey = (e) => {
          if (api.closed) return document.removeEventListener('keydown', onKey);
          if (e.metaKey || e.ctrlKey || e.altKey || sheets[sheets.length - 1] !== api) return;
          const k = e.key === 'Enter' ? 'enter' : e.key === 'Backspace' ? 'back' : /^[a-zäöüß]$/i.test(e.key) ? e.key : null;
          if (k) { e.preventDefault(); wortKey(mid, k, api); }
        };
        document.addEventListener('keydown', onKey);
      }
      api.body.addEventListener('submit', (e) => {
        e.preventDefault();
        const inp = $('#eg-in', api.el);
        if (inp?.value.trim()) gameMove(mid, (g) => emojiGuess(g, state.me, inp.value));
      });
      api.body.addEventListener('click', (e) => {
        const t = (s) => e.target.closest(s);
        let b;
        if ((b = t('[data-ttt]'))) gameMove(mid, (g) => tttMove(g, state.me, +b.dataset.ttt));
        else if ((b = t('[data-vier]'))) { if (!gameMove(mid, (g) => vierMove(g, state.me, +b.dataset.vier))) { const g = gameMsg(mid)?.game; if (g && !g.winner && g.turn !== state.me) toast(`${dn(oppOf(g))} ist gerade dran`); } }
        else if ((b = t('[data-shot]'))) { if (!gameMove(mid, (g) => shipsShoot(g, state.me, +b.dataset.shot))) { const g = gameMsg(mid)?.game; if (g && !g.winner && g.phase === 'play' && g.turn !== state.me) toast(`${dn(oppOf(g))} ist gerade dran`); } }
        else if (t('[data-sh-mix]')) gameMove(mid, (g) => shipsShuffle(g, state.me));
        else if (t('[data-sh-ready]')) gameMove(mid, (g) => shipsReady(g, state.me));
        else if ((b = t('[data-rps]'))) gameMove(mid, (g) => rpsPick(g, state.me, b.dataset.rps));
        else if ((b = t('[data-wk]'))) wortKey(mid, b.dataset.wk, api);
        else if ((b = t('[data-mem]'))) { if (!gameMove(mid, (g) => memoryFlip(g, state.me, +b.dataset.mem))) { const g = gameMsg(mid)?.game; if (g && !g.winner && g.turn !== state.me) toast(`${dn(oppOf(g))} ist gerade dran`); } }
        else if ((b = t('[data-card]'))) farbenTap(mid, b.dataset.card, api);
        else if ((b = t('[data-color]'))) { const c = ui.pick; ui.pick = null; gameMove(mid, (g) => farbenPlay(g, state.me, c, { color: b.dataset.color })); paint(api); }
        else if (t('[data-fb-cancel]')) { ui.pick = null; ui.gift = false; paint(api); }
        else if (t('[data-fb-draw]')) gameMove(mid, (g) => farbenDraw(g, state.me));
        else if (t('[data-fb-pass]')) gameMove(mid, (g) => farbenPass(g, state.me));
        else if (t('[data-rematch]')) { api.close(); setTimeout(() => rematch(mid), 150); }
        else if (t('[data-rules]')) { const r = $('.fb-rules', api.el); if (r) r.hidden = !r.hidden; }
      });
    },
    onClose: () => { delete gameUi[mid]; },
  });
}
/* ─── Wortduell: Bildschirm-Tastatur ─── */
const WK_ROWS = ['QWERTZUIOPÜ', 'ASDFGHJKLÖÄ', '<YXCVBNM>'];
function wortKey(mid, k, api) {
  const ui = gameUi[mid], g = gameMsg(mid)?.game;
  if (!ui || !g || g.winner) return;
  const setup = g.phase === 'setup';
  if (setup ? g.secret[state.me] : wortDone(g, state.me)) return;
  const d = ui.draft || '';
  if (k === 'back') ui.draft = d.slice(0, -1);
  else if (k === 'enter') {
    if (d.length < WORT_LEN) { haptic([10, 40, 10]); return toast(`Das Wort braucht ${WORT_LEN} Buchstaben`); }
    if (gameMove(mid, (x) => (setup ? wortSetSecret(x, state.me, d) : wortGuess(x, state.me, d)))) ui.draft = '';
  } else {
    const ch = wortClean(k);
    if (ch.length === 1 && d.length < WORT_LEN) { ui.draft = d + ch; haptic(4); }
  }
  api.refresh?.(api);
}
const WT_CLS = { g: 'ok', y: 'near', '-': 'no' };
function wortRow(word, answer, { hide = false, draft = false } = {}) {
  const sc = word && answer && !draft ? wortScore(word, answer) : '';
  return `<div class="wt-row">${Array.from({ length: WORT_LEN }, (_, i) => {
    const ch = word?.[i] || '';
    return `<i class="${sc ? WT_CLS[sc[i]] : ch ? 'typed' : ''}">${hide ? '' : esc(ch)}</i>`;
  }).join('')}</div>`;
}
function wortBoard(guesses, answer, { draft = null, hide = false, small = false } = {}) {
  const rows = guesses.map((w) => wortRow(w, answer, { hide }));
  if (draft != null && rows.length < WORT_TRIES) rows.push(wortRow(draft, null, { draft: true }));
  while (rows.length < WORT_TRIES) rows.push(wortRow('', null));
  return `<div class="wt-board ${small ? 'small' : ''}">${rows.join('')}</div>`;
}
function wortKeyboard(guesses, answer, label) {
  const st = {};
  for (const w of guesses) { const sc = wortScore(w, answer); [...w].forEach((ch, i) => { const v = sc[i]; if (v === 'g' || (v === 'y' && st[ch] !== 'g') || (v === '-' && !st[ch])) st[ch] = v; }); }
  return `<div class="wt-kb">${WK_ROWS.map((r) => `<div>${[...r].map((ch) => (ch === '<' ? `<button class="wide" data-wk="enter">${label}</button>`
    : ch === '>' ? '<button class="wide" data-wk="back" aria-label="Löschen">⌫</button>'
      : `<button class="${st[ch] ? WT_CLS[st[ch]] : ''}" data-wk="${ch}">${ch}</button>`)).join('')}</div>`).join('')}</div>`;
}

function farbenTap(mid, card, api) {
  const ui = gameUi[mid], g = gameMsg(mid)?.game;
  if (!g || g.winner) return;
  if (ui.gift) { // Geschenk: zweite Karte auswählen
    const gc = ui.pick; ui.pick = null; ui.gift = false;
    if (card !== gc) gameMove(mid, (x) => farbenPlay(x, state.me, gc, { gift: card }));
    api.refresh?.(api);
    return;
  }
  if (g.turn !== state.me) return toast(`${dn(oppOf(g))} ist gerade dran`);
  if (!canPlay(g, card)) { haptic([10, 40, 10]); return toast(g.draw2 ? `Leg eine +2 oder zieh ${g.draw2} Karten` : 'Die Karte passt gerade nicht'); }
  const v = valueOf(card);
  if (v === 'wahl') { ui.pick = card; api.refresh?.(api); return; }
  if (v === 'geschenk' && g.hands[state.me].length > 2) { ui.pick = card; ui.gift = true; api.refresh?.(api); return; }
  gameMove(mid, (x) => farbenPlay(x, state.me, card, {}));
}

function gameBody(m) {
  const g = m.game, st = gameStatus(g), opp = oppOf(g);
  const head = `<div class="gm-vs">${avatar(state.me, 30)}<b>Du</b><span class="muted">gegen</span><b>${nameHtml(opp, dn(opp))}</b>${avatar(opp, 30)}</div>
    <div class="gm-status ${st.cls}">${esc(st.text)}</div>`;
  const end = g.winner ? `<div class="sheet-actions"><button class="btn primary block" data-rematch>🔁 Revanche</button></div>` : '';
  if (g.kind === 'ttt') {
    const myMark = g.x === state.me ? 'X' : 'O';
    return `${head}<div class="ttt">${g.board.map((c, i) => `<button class="ttt-c ${c ? c.toLowerCase() : ''} ${g.line?.includes(i) ? 'win' : ''}" data-ttt="${i}" ${c || g.winner || g.turn !== state.me ? 'disabled' : ''} aria-label="Feld ${i + 1}">${c === 'X' ? '✕' : c === 'O' ? '◯' : ''}</button>`).join('')}</div>
      <p class="small muted center">Du spielst ${myMark === 'X' ? '✕' : '◯'} · drei in einer Reihe gewinnt</p>${end}`;
  }
  if (g.kind === 'vier') {
    const mine = g.red === state.me ? 'r' : 'g', myTurn = g.turn === state.me && !g.winner;
    const cols = Array.from({ length: VIER_W }, (_, c) => `<button class="vier-col" data-vier="${c}" ${myTurn && vierDrop(g.board, c) >= 0 ? '' : 'disabled'} aria-label="Spalte ${c + 1}">${g.board.filter((_, i) => i % VIER_W === c).map((x, r) => { const i = r * VIER_W + c; return `<i class="${x === 'R' ? 'r' : x === 'G' ? 'g' : ''} ${g.line?.includes(i) ? 'win' : ''} ${g.lastI === i ? 'last' : ''}"></i>`; }).join('')}</button>`).join('');
    return `${head}<div class="vier ${myTurn ? 'turn' : ''}">${cols}</div>
      <p class="small muted center">Du spielst <span class="vier-dot ${mine}"></span> ${mine === 'r' ? 'Rot' : 'Gelb'} · Spalte antippen · vier in einer Reihe gewinnt</p>${end}`;
  }
  if (g.kind === 'ships') {
    const N = SHIPS_N, myCells = new Set(shipsCellsOf(g, state.me)), oppCells = new Set(shipsCellsOf(g, opp));
    const myShots = new Set(g.shots[state.me] || []), oppShots = new Set(g.shots[opp] || []);
    const sunkBy = (shooter, owner) => new Set(shipsSunk(g, shooter).flatMap((k) => g.ships[owner][k]));
    const sunkOpp = sunkBy(state.me, opp), sunkMine = sunkBy(opp, state.me);
    if (g.phase === 'setup') {
      const ready = g.ready[state.me];
      return `${head}<p class="small muted center" style="margin:0">${ready ? `Deine Flotte steht. Sobald ${esc(dn(opp))} bereit ist, geht's los.` : 'Deine Schiffe wurden zufällig verteilt. Gefällt dir die Aufstellung nicht, mische neu.'}</p>
        <div class="sea mine big">${Array.from({ length: N * N }, (_, i) => `<i class="${myCells.has(i) ? 'ship' : ''}"></i>`).join('')}</div>
        <p class="small muted center" style="margin:0">Flotte: ${FLEET.map((n) => '■'.repeat(n)).join('  ')}</p>
        ${ready ? '' : '<div class="sheet-actions"><button class="btn" data-sh-mix>🔀 Mischen</button><button class="btn primary" data-sh-ready>✅ Bereit</button></div>'}`;
    }
    const myTurn = g.turn === state.me && !g.winner;
    const last = g.lastShot != null ? (g.lastBy === state.me
      ? (g.lastHit ? (sunkOpp.has(g.lastShot) ? '💥 Versenkt! Du darfst nochmal.' : '🔥 Treffer! Du darfst nochmal.') : '🌊 Wasser.')
      : (g.lastHit ? `🔥 ${esc(dn(opp))} hat getroffen${sunkMine.has(g.lastShot) ? ' und ein Schiff versenkt' : ''}.` : `🌊 ${esc(dn(opp))} hat ins Wasser geschossen.`)) : '';
    const reveal = !!g.winner;
    return `${head}${last && !g.winner ? `<p class="center sea-last">${last}</p>` : ''}
      <div class="sea-label">🎯 Meer von ${esc(dn(opp))} · versenkt ${shipsSunk(g, state.me).length} von ${FLEET.length}</div>
      <div class="sea big ${myTurn ? 'turn' : ''}">${Array.from({ length: N * N }, (_, i) => {
        const shot = myShots.has(i), hit = shot && oppCells.has(i);
        const cls = sunkOpp.has(i) ? 'sunk' : hit ? 'hit' : shot ? 'miss' : reveal && oppCells.has(i) ? 'ship ghost' : '';
        return shot || !myTurn ? `<i class="${cls} ${g.lastShot === i && g.lastBy === state.me ? 'last' : ''}">${hit ? '✕' : shot ? '•' : ''}</i>` : `<button data-shot="${i}" aria-label="Feld ${String.fromCharCode(65 + (i % N))}${Math.floor(i / N) + 1}"></button>`;
      }).join('')}</div>
      <div class="sea-label">⚓ Deine Flotte · ${esc(dn(opp))} hat ${shipsSunk(g, opp).length} versenkt</div>
      <div class="sea mine">${Array.from({ length: N * N }, (_, i) => {
        const shot = oppShots.has(i), hit = shot && myCells.has(i);
        return `<i class="${sunkMine.has(i) ? 'sunk' : hit ? 'hit' : myCells.has(i) ? 'ship' : shot ? 'miss' : ''} ${g.lastShot === i && g.lastBy === opp ? 'last' : ''}">${hit ? '✕' : shot ? '•' : ''}</i>`;
      }).join('')}</div>
      <p class="small muted center">Treffer: du darfst nochmal schießen · Wasser: ${esc(dn(opp))} ist dran</p>${end}`;
  }
  if (g.kind === 'wort') {
    const ui = gameUi[m.id] || {}, draft = ui.draft || '';
    const mineG = g.guesses[state.me] || [], oppG = g.guesses[opp] || [];
    if (g.phase === 'setup') {
      if (g.secret[state.me]) return `${head}<p class="center">Dein Wort für ${esc(dn(opp))}: <b class="wt-secret">${esc(g.secret[state.me])}</b></p>
        <p class="small muted center">Sobald sich ${esc(dn(opp))} auch ein Wort ausgedacht hat, geht's los. Ihr ratet gleichzeitig.</p>`;
      return `${head}<p class="small muted center" style="margin:0">Denk dir ein Wort mit ${WORT_LEN} Buchstaben aus. ${esc(dn(opp))} muss es erraten, du rätst das Wort von ${esc(dn(opp))}.</p>
        ${wortRow(draft, null, { draft: true })}${wortKeyboard([], '', 'Festlegen')}`;
    }
    const myAns = g.secret[opp], done = wortDone(g, state.me);
    const oppLine = g.winner
      ? `<div class="sea-label">${esc(dn(opp))} hat dein Wort <b>${esc(g.secret[state.me])}</b> ${wortSolved(g, opp) ? `in ${plural(oppG.length, 'Versuch', 'Versuchen')} erraten` : 'nicht erraten'}</div>${wortBoard(oppG, g.secret[state.me], { small: true })}`
      : `<div class="sea-label">${esc(dn(opp))} rät dein Wort <b>${esc(g.secret[state.me])}</b> · ${oppG.length} von ${WORT_TRIES}${wortSolved(g, opp) ? ' · gelöst ✓' : ''}</div>${wortBoard(oppG, g.secret[state.me], { hide: true, small: true })}`;
    const mineInfo = done ? `<p class="center">${wortSolved(g, state.me) ? `🎉 Gelöst in ${plural(mineG.length, 'Versuch', 'Versuchen')}!` : `Das Wort war <b>${esc(myAns)}</b>`}</p>` : '';
    return `${head}<div class="sea-label">🔤 Wort von ${esc(dn(opp))} · Versuch ${Math.min(mineG.length + (done ? 0 : 1), WORT_TRIES)} von ${WORT_TRIES}</div>
      ${wortBoard(mineG, myAns, { draft: done || g.winner ? null : draft })}${mineInfo}
      ${!done && !g.winner ? wortKeyboard(mineG, myAns, 'Raten') : ''}
      ${oppLine}
      <p class="small muted center">Grün: richtige Stelle · Gelb: kommt im Wort vor · Wer weniger Versuche braucht, gewinnt</p>${end}`;
  }
  if (g.kind === 'memory') {
    const myTurn = g.turn === state.me && !g.winner;
    const shown = new Set([...g.open, ...g.last]);
    const lastTxt = g.winner || g.last.length !== 2 ? '' : g.lastBy === state.me
      ? (g.lastMatch ? '🎉 Paar gefunden! Du darfst nochmal.' : `Kein Paar. ${esc(dn(opp))} ist dran.`)
      : (g.lastMatch ? `${esc(dn(opp))} hat ein Paar gefunden.` : `${esc(dn(opp))} hat ${esc(g.cards[g.last[0]])} und ${esc(g.cards[g.last[1]])} aufgedeckt. Merk sie dir!`);
    return `${head}<div class="rps-score"><div><b>${g.score[state.me] || 0}</b><span>Du</span></div><i>:</i><div><b>${g.score[opp] || 0}</b><span>${esc(dn(opp))}</span></div></div>
      ${lastTxt ? `<p class="center sea-last">${lastTxt}</p>` : ''}
      <div class="mem ${myTurn ? 'turn' : ''}">${g.cards.map((c, i) => {
        const own = g.owner[i], up = own || shown.has(i);
        const cls = own ? (own === state.me ? 'up mine' : 'up theirs') : up ? `up ${g.open.includes(i) ? 'open' : g.lastMatch ? '' : 'miss'}` : '';
        return own || !myTurn || g.open.includes(i) ? `<i class="${cls}">${up ? esc(c) : ''}</i>` : `<button class="${cls}" data-mem="${i}" aria-label="Karte ${i + 1}">${up ? esc(c) : ''}</button>`;
      }).join('')}</div>
      <p class="small muted center">${myTurn ? (g.open.length ? 'Jetzt die zweite Karte aufdecken' : 'Deck zwei Karten auf') : 'Paar: behalten und nochmal · kein Paar: die andere Person ist dran'}</p>${end}`;
  }
  if (g.kind === 'rps') {
    const cur = g.rounds[g.rounds.length - 1] || {};
    const done = g.rounds.filter((r) => r.w);
    const nm = (id) => (id === state.me ? 'Du' : esc(dn(id)));
    return `${head}${g.stake ? `<div class="rps-stake">🎯 Einsatz: <b>${esc(g.stake)}</b></div>` : ''}
      <div class="rps-score"><div><b>${g.score[state.me] || 0}</b><span>Du</span></div><i>:</i><div><b>${g.score[opp] || 0}</b><span>${esc(dn(opp))}</span></div></div>
      ${g.winner ? '' : cur[state.me] ? `<p class="center rps-wait">Du hast ${RPS[cur[state.me]][0]} gewählt. Warte auf ${esc(dn(opp))} …</p>`
        : `<p class="center small muted">Runde ${g.rounds.length} · wähle geheim:</p><div class="rps-pick">${Object.entries(RPS).map(([k, [e, l]]) => `<button data-rps="${k}"><span>${e}</span>${l}</button>`).join('')}</div>`}
      ${done.length ? `<div class="list card tight rps-hist">${done.map((r, i) => `<div class="list-item"><span class="muted small">Runde ${i + 1}</span><span class="rps-h">${RPS[r[state.me]][0]} <span class="muted">vs</span> ${RPS[r[opp]][0]}</span><b class="small">${r.w === 'draw' ? '🤝 Gleich' : `${nm(r.w)} ✓`}</b></div>`).join('')}</div>` : ''}${end}`;
  }
  if (g.kind === 'emoji') {
    const mineQ = g.author === state.me;
    const left = EMOJI_TRIES - g.guesses.length;
    return `${head}<div class="emo-big">${esc(g.emojis)}</div>
      ${g.hint ? `<p class="center small muted">Kategorie: <b>${esc(g.hint)}</b></p>` : ''}
      <div class="emo-pattern" aria-label="Hinweis">${esc(mineQ || g.winner ? g.answer.toUpperCase() : emojiPattern(g))}</div>
      ${g.guesses.length ? `<div class="emo-guesses">${g.guesses.map((x, i) => `<span class="${g.solved && i === g.guesses.length - 1 ? 'ok' : 'no'}">${g.solved && i === g.guesses.length - 1 ? '✅' : '❌'} ${esc(x)}</span>`).join('')}</div>` : ''}
      ${!g.winner && !mineQ ? `<form class="emo-form" id="eg-f"><input id="eg-in" maxlength="40" placeholder="Deine Lösung …" autocomplete="off" required><button class="btn primary" type="submit">Raten</button></form><p class="small muted center">Noch ${plural(left, 'Versuch', 'Versuche')}</p>` : ''}
      ${!g.winner && mineQ ? `<p class="small muted center">${esc(dn(opp))} rät gerade · noch ${plural(left, 'Versuch', 'Versuche')}</p>` : ''}
      ${g.winner ? `<p class="center">Lösung: <b>${esc(g.answer)}</b></p>` : ''}${end}`;
  }
  // 4 Farben
  const ui = gameUi[m.id] || {};
  const hand = [...(g.hands[state.me] || [])].sort((a, b) => (colorOf(a) + valueOf(a).padStart(2, '0')).localeCompare(colorOf(b) + valueOf(b).padStart(2, '0')));
  const myTurn = g.turn === state.me && !g.winner;
  const by = g.by === state.me ? 'Du' : esc(dn(g.by || opp));
  const info = g.winner ? '' : {
    plus2: g.draw2 ? (myTurn ? `⚠️ Du musst ${g.draw2} Karten ziehen, außer du legst selbst eine +2` : `${esc(dn(opp))} muss ${g.draw2} Karten ziehen (oder kontert mit +2)`) : '',
    pause: g.by === state.me ? '⏸ Pause gelegt: du bist gleich nochmal dran' : `⏸ ${by} hat Pause gelegt: du setzt aus`,
    wahl: `🎨 ${by} wünscht sich ${COLORS[g.wish]?.[0] || ''}`,
    geschenk: g.by === state.me ? `🎁 Du hast ${esc(dn(opp))} eine Karte geschenkt` : `🎁 ${by} hat dir eine Karte geschenkt`,
    took2: `${by} ${g.by === state.me ? 'hast' : 'hat'} Strafkarten gezogen`,
    drew: myTurn && g.drew ? 'Du hast gezogen: leg eine passende Karte oder tippe auf „Weiter“' : '',
  }[g.last] || '';
  const picker = ui.pick && !ui.gift ? `<div class="fb-choose"><p>Welche Farbe wünschst du dir?</p><div class="fb-colors">${Object.entries(COLORS).map(([k, [n, c]]) => `<button data-color="${k}" style="--c:${c}">${n}</button>`).join('')}</div><button class="link" data-fb-cancel>Abbrechen</button></div>`
    : ui.gift ? '<div class="fb-choose"><p>🎁 Welche Karte schenkst du her? Tippe sie unten an.</p><button class="link" data-fb-cancel>Abbrechen</button></div>' : '';
  return `${head}
    <div class="fb-opp">${avatar(opp, 26)}<span>${esc(dn(opp))}</span><span class="fb-backs">${Array.from({ length: Math.min(g.hands[opp]?.length || 0, 12) }, () => '<i></i>').join('')}</span><b>${g.hands[opp]?.length || 0}</b>${g.last1 === opp && !g.winner ? '<span class="fb-last">Letzte Karte!</span>' : ''}</div>
    <div class="fb-table">
      <button class="fb-deck" data-fb-draw ${myTurn && !g.drew ? '' : 'disabled'} aria-label="Karte ziehen"><span>${g.draw2 && myTurn ? `+${g.draw2}` : '＋'}</span><small>${g.draw2 && myTurn ? 'ziehen' : `Ziehen · ${g.deck.length}`}</small></button>
      ${farbenCard(topCard(g), { wish: g.wish })}
      <div class="fb-now"><span class="fb-dot" style="--c:${COLORS[activeColor(g)]?.[1] || '#888'}"></span><small>${esc(COLORS[activeColor(g)]?.[0] || '')}</small></div>
    </div>
    ${info ? `<p class="fb-info">${info}</p>` : ''}
    ${picker}
    <div class="fb-hand ${myTurn ? 'turn' : ''}">${hand.map((c) => farbenCard(c, { play: myTurn && !ui.pick && canPlay(g, c), sel: ui.pick === c, giftable: ui.gift && c !== ui.pick })).join('')}</div>
    ${myTurn && g.drew ? '<div class="sheet-actions"><button class="btn block" data-fb-pass>Weiter</button></div>' : ''}
    ${g.last1 === state.me && !g.winner ? '<p class="center fb-lastme">🔔 Letzte Karte!</p>' : ''}
    <button class="link fb-rules-btn" data-rules>Spielregeln</button>
    <div class="fb-rules small muted" hidden>Leg eine Karte mit <b>gleicher Farbe</b> oder <b>gleichem Wert</b>. Passt nichts, ziehst du eine Karte.<br>
      <b>+2</b>: Der andere zieht 2 Karten, außer er kontert mit +2 (dann werden es mehr).<br><b>⏸ Pause</b>: Der andere setzt aus, du bist nochmal dran.<br>
      <b>🎁 Geschenk</b>: Du schenkst dem anderen eine deiner Karten.<br><b>🎨 Farbwahl</b>: Passt immer, du bestimmst die nächste Farbe.<br>Wer zuerst keine Karten mehr hat, gewinnt.</div>
    ${end}`;
}
const FB_LABEL = { '+2': '+2', pause: '⏸', geschenk: '🎁', wahl: '🎨' };
function farbenCard(c, { small = false, play = false, sel = false, giftable = false, wish = null } = {}) {
  if (!c) return '';
  const col = colorOf(c), v = valueOf(c);
  const color = col === 'w' ? (wish ? COLORS[wish][1] : null) : COLORS[col][1];
  const label = FB_LABEL[v] || v;
  const tag = small ? 'span' : 'button';
  return `<${tag} class="fcard ${col === 'w' ? 'wild' : ''} ${small ? 'sm' : ''} ${play ? 'play' : ''} ${sel ? 'sel' : ''} ${giftable ? 'gift' : ''}" ${small ? '' : `data-card="${esc(c)}"`} style="${color ? `--c:${color}` : ''}" aria-label="${col === 'w' ? 'Farbwahl' : `${COLORS[col][0]} ${label}`}">
    <span class="fc-tl">${label}</span><span class="fc-mid">${label}</span><span class="fc-br">${label}</span></${tag}>`;
}

function dmMessagesHtml(id, ui = {}) {
  const all = dmWith(id);
  // Lange Chats: nur die letzten Nachrichten zeichnen (schneller), ältere auf Wunsch nachladen
  const list = all.length > (ui.limit || 80) ? all.slice(-(ui.limit || 80)) : all;
  const more = all.length - list.length;
  if (!list.length) {
    return `<div class="empty dm-empty">${avatar(id, 64)}<p>Schreib ${esc(dn(id))} die erste Nachricht 👋</p>
      <p class="small muted">Nur ihr beide seht diesen Chat.</p></div>`;
  }
  let day = '';
  const lastMine = [...list].reverse().find((m) => m.author === state.me);
  const fewer = (ui.limit || 80) > 80 && all.length > 80;
  return (more || fewer ? `<div class="dm-more-row">${more ? `<button type="button" class="dm-more" data-dm-more>Ältere Nachrichten anzeigen (${more})</button>` : ''}${fewer ? '<button type="button" class="dm-more" data-dm-less>Weniger anzeigen</button>' : ''}</div>` : '') + list.map((m) => {
    const mine = m.author === state.me;
    const d = iso(new Date(m.createdAt));
    const sep = d !== day ? `<div class="dm-day">${esc(fmtDay(d))}</div>` : '';
    day = d;
    const kind = m.sticker ? 'bare sticker' : m.voice ? 'bare' : m.taskId || m.feedbackId || m.game ? 'rich' : m.media?.length ? 'media' : '';
    const cap = m.text ? longText(`m-${m.id}`, m.text, 'txt', 600) : '';
    const body = m.sticker ? `<img class="dm-sticker" alt="Sticker" src="${esc(m.sticker.data)}" style="${stickerBox(m.sticker, 150)}">`
      : m.voice ? voiceBody(m)
      : m.feedbackId ? dmFeedbackCard(m)
      : m.game ? dmGameCard(m)
      : m.taskId ? dmTaskCard(m) + cap
        : m.media?.length || m.mediaExpired ? mediaGrid({ ...m, text: '' }) + cap
          : longText(`m-${m.id}`, m.text, 'txt dm-plain', 600, true);
    const q = m.replyTo ? state.messages.find((x) => x.id === m.replyTo) : null;
    const quote = m.replyTo ? `<button class="dm-quote" data-jump="${esc(m.replyTo)}"><b>${q ? esc(q.author === state.me ? 'Du' : dn(q.author)) : ''}</b><span>${q ? esc(dmPreview({ ...q, author: '' })) : 'Nachricht gelöscht'}</span></button>` : '';
    const reacts = Object.entries(m.reactions || {});
    const counts = {};
    reacts.forEach(([, e]) => { counts[e] = (counts[e] || 0) + 1; });
    const seen = mine && m === lastMine ? (m.read ? ' · Gelesen' : ' · Gesendet') : '';
    const sel = ui.sel === m.id;
    return `${sep}<div class="dm-msg ${mine ? 'me' : ''} ${sel ? 'sel' : ''}" data-mid="${m.id}">
      <span class="dm-swipe-ico" aria-hidden="true">${I.reply}</span>
      ${sel ? `<div class="dm-actions">
        <div class="dm-emo" role="toolbar" aria-label="Reagieren">${QUICK_REACTIONS.slice(0, 6).map((e) => `<button data-react="${e}" class="${m.reactions?.[state.me] === e ? 'on' : ''}" aria-label="Mit ${e} reagieren">${e}</button>`).join('')}</div>
        <div class="dm-ops many">
          <button data-reply="${m.id}">${I.reply}Antworten</button>
          <button data-pin="${m.id}">${I.pinned}${m.pinned ? 'Lösen' : 'Anheften'}</button>
          <button data-remind="${m.id}">${I.bell}${myReminder(m.id) ? 'Erinnerung' : 'Erinnern'}</button>
          ${m.text ? `<button data-copy="${m.id}">${I.copy}Kopieren</button>` : ''}
          ${mine && m.text && !m.voice && !m.sticker && !m.game && !m.feedbackId ? `<button data-dmedit="${m.id}">${I.pen}Bearbeiten</button>` : ''}
          ${m.sticker && !stickerLibOf().some((x) => x.data === m.sticker.data) ? `<button data-stksave="${m.id}">${I.sticker}Speichern</button>` : ''}
          ${mine ? `<button class="danger" data-dmdel="${m.id}">${I.trash}Löschen</button>` : ''}
        </div>
      </div>` : ''}
      <div class="dm-bubble ${kind} ${quote ? 'has-quote' : ''}">${quote}${body}</div>
      ${reacts.length ? `<button class="dm-reacts" data-react-list="${m.id}" title="${esc(reacts.map(([who, e]) => `${e} ${nameOf(who)}`).join(', '))}">${Object.entries(counts).map(([e, n]) => `${e}${n > 1 ? `<small>${n}</small>` : ''}`).join('')}</button>` : ''}
      <div class="dm-meta"><span>${m.pinned ? '📌 ' : ''}${hhmm(m.createdAt)}${m.editedAt ? ' · bearbeitet' : ''}${seen}${myReminder(m.id) ? ` · ⏰ ${hhmm(myReminder(m.id).at)}` : ''}</span></div>
    </div>`;
  }).join('');
}

function dmReact(msgId, emoji) {
  const m = state.messages.find((x) => x.id === msgId);
  if (!m) return;
  const removing = m.reactions?.[state.me] === emoji;
  mutate('messages', msgId, (x) => {
    const r = { ...(x.reactions || {}) };
    if (r[state.me] === emoji) delete r[state.me]; else r[state.me] = emoji;
    return { ...x, reactions: r };
  });
  haptic(8);
  if (!removing && m.author !== state.me) {
    emit('dm', { title: `${emoji} ${myName()} hat reagiert`, body: snippet(dmPreview({ ...m, author: '' }), 120), to: [m.author], tab: `dm:${state.me}`, tag: `dmr-${msgId}` });
  }
}
/** Eigene Nachricht nachträglich bearbeiten (Text bzw. Bildunterschrift) */
function dmEditSheet(m) {
  const plain = !m.media?.length && !m.mediaExpired && !m.taskId;
  openSheet({
    title: '✏️ Nachricht bearbeiten',
    html: `<form id="dme"><div class="field"><textarea id="dme-t" rows="4" maxlength="4000" ${plain ? 'required' : ''}>${esc(m.text || '')}</textarea></div>
      <div class="sheet-actions"><button type="button" class="btn" data-close>Abbrechen</button><button class="btn primary" type="submit">Speichern</button></div></form>`,
    onMount: (api) => {
      const f = $('#dme', api.el), t = $('#dme-t', f);
      setTimeout(() => { t.focus(); t.setSelectionRange(t.value.length, t.value.length); }, 250);
      f.onsubmit = (e) => {
        e.preventDefault();
        const text = t.value.trim();
        if (!text && plain) return toast('Leere Nachricht? Dann lieber löschen');
        if (text !== (m.text || '')) { mutate('messages', m.id, (x) => ({ ...x, text, editedAt: Date.now() })); haptic(8); toast('✏️ Nachricht bearbeitet'); }
        api.close();
      };
    },
  });
}
function dmDelete(m) {
  removeDoc('messages', m.id);
  (m.media || []).forEach((x) => removeMedia(store, x));
  if (m.voice?.audioId) store.remove('audio', m.voice.audioId).catch(() => {});
}

/** Aufgaben, die (vor dieser Änderung) im Privatchat zugeteilt wurden, nachträglich privat machen */
const chatTaskChecked = new Set();
function markChatTasksPrivate() {
  for (const m of state.messages) {
    if (!m.taskId || chatTaskChecked.has(m.taskId)) continue;
    const t = state.tasks.find((x) => x.id === m.taskId);
    if (!t) continue;
    chatTaskChecked.add(m.taskId);
    if (t.private === undefined && (m.members || []).includes(t.createdBy)) mutate('tasks', t.id, (x) => (x.private === undefined ? { ...x, private: true } : x));
  }
}

function chatSheet(id) {
  const other = member(id);
  if (!other || id === state.me) return;
  if (sheets.some((s) => s.dmWith === id)) return;
  let lastHtml = '';
  const ui = { sel: null, reply: null };
  let pinIdx = 0, pinHtml = ''; // angeheftete Nachrichten (Leiste oben)
  let root = null; // Sheet-Element (steht schon in onMount bereit)
  let holdRec = null; // laufende Aufnahme per Gedrückthalten
  let stick = true; // unten bleiben (beim Öffnen und solange man nicht selbst hochscrollt)
  const api = openSheet({
    title: dn(id),
    onClose: () => holdRec?.cancel(),
    html: `<div class="dm-pres small muted" id="dm-pres">${[nickOf(id) ? esc(other.name) : '', floorName(other.floor), presenceText(id)].filter(Boolean).join(' · ')}</div>
      <button type="button" class="dm-pinbar" id="dm-pin" hidden></button>
      <div class="dm-list" id="dmlist"></div>
      <div class="dm-replybar" id="dm-rb" hidden></div>
      <form class="composer dm-bar" id="dmf">
        <div class="dm-plus-wrap">
          <button type="button" class="icon-btn dm-tool dm-plus" id="dm-plus" aria-label="Mehr senden" aria-expanded="false" aria-controls="dm-menu" title="Mehr">${I.plus}</button>
          <div class="dm-plus-menu" id="dm-menu" role="menu" hidden>
            <label class="dm-mi" id="dm-photo" role="menuitem">${I.photo}<span>Foto oder Video</span><input type="file" id="dm-file" accept="image/*,video/*" multiple hidden></label>
            <button type="button" class="dm-mi" id="dm-gif" role="menuitem">${GIF_LABEL}<span>GIF</span></button>
            <button type="button" class="dm-mi" id="dm-stk" role="menuitem">${I.sticker}<span>Sticker</span></button>
            <button type="button" class="dm-mi" id="dm-task" role="menuitem">${I.tasks}<span>Aufgabe zuteilen</span></button>
            <button type="button" class="dm-mi" data-act="game-new" data-id="${id}" role="menuitem"><span class="dm-mi-emo">🎮</span><span>Minispiel</span></button>
            <button type="button" class="dm-mi" data-act="shop-private" data-id="${id}" role="menuitem"><span class="dm-mi-emo">🛒</span><span>Private Einkaufsliste</span></button>
            <button type="button" class="dm-mi" data-act="parcel" data-id="${id}" role="menuitem"><span class="dm-mi-emo">📦</span><span>Paket angenommen</span></button>
          </div>
        </div>
        <div id="dmt" class="dm-input" contenteditable="true" role="textbox" aria-multiline="true" spellcheck="true" autocapitalize="sentences" data-ph="Nachricht …" aria-label="Nachricht an ${esc(dn(id))}"></div>
        <button type="button" class="send" id="dm-mic" aria-label="Sprachnachricht aufnehmen">${I.mic}</button>
        <button type="submit" class="send" id="dm-send" aria-label="Senden" hidden>${I.send}</button>
      </form>`,
    refresh: (api) => {
      if (!member(id)) return api.close();
      $('#dm-pres', api.el).innerHTML = [nickOf(id) ? esc(member(id).name) : '', floorName(member(id).floor), presenceText(id)].filter(Boolean).join(' · ');
      const h2 = $('.sheet-head h2', api.el); if (h2.textContent !== dn(id)) h2.innerHTML = nameHtml(id, dn(id));
      paint();
      if (!document.hidden) dmMarkRead(id);
    },
    onMount: (api) => {
      root = api.el;
      api.el.classList.add('dm-sheet');
      if (isFounder(id)) $('.sheet-head h2', api.el).innerHTML = nameHtml(id, dn(id)); // Gründer: goldener Name oben im Chat
      const f = $('#dmf', api.el), ta = $('#dmt', api.el), list = $('#dmlist', api.el);
      keepKeyboardOnSend($('#dm-send', f), f);
      ensureStickerSub();
      // Nachgeladene Bilder, Sticker & Videos machen den Chat höher → dann wieder ganz nach unten
      const toBottom = () => { if (stick && !ui.sel) list.scrollTop = list.scrollHeight; };
      list.addEventListener('scroll', () => { stick = list.scrollHeight - list.scrollTop - list.clientHeight < 60; }, { passive: true });
      list.addEventListener('load', toBottom, true);
      list.addEventListener('loadedmetadata', toBottom, true);
      try { new ResizeObserver(toBottom).observe(list); } catch { /* ältere Browser */ }
      const textOf = () => (ta.innerText || '').replace(/\u00a0/g, ' ').replace(/\n$/, '');
      const sync = () => { const has = !!textOf().trim(); $('#dm-send', f).hidden = !has; $('#dm-mic', f).hidden = has; };
      // Sticker/Bilder aus der Tastatur (iPhone-Sticker, Genmoji, Gboard) oder eingefügte Bilder → als Sticker senden
      const sendKbSticker = async (src) => {
        const gf = await gifFromSrc(src);
        if (gf) return sendGifFile(gf);
        try {
          const st = await imageToSticker(src);
          sendDm(id, { sticker: st, ...replyData() }, { pushBody: '🌟 Sticker' });
          setReply(null);
          setTimeout(() => { list.scrollTop = list.scrollHeight; }, 80);
        } catch (err) { console.error(err); toast('⚠️ Der Sticker konnte nicht gesendet werden'); }
      };
      const imgFiles = (dt) => [...(dt?.files || [])].filter((x) => x.type.startsWith('image/'));
      const sendFiles = (files) => files.slice(0, 4).forEach((x) => {
        isGifFile(x).then((gif) => {
          if (gif) return sendGifFile(x);
          const u = URL.createObjectURL(x); sendKbSticker(u).finally(() => setTimeout(() => URL.revokeObjectURL(u), 4000));
        });
      });
      ta.addEventListener('beforeinput', (e) => {
        const files = imgFiles(e.dataTransfer);
        if (files.length) { e.preventDefault(); sendFiles(files); }
      });
      ta.addEventListener('paste', (e) => {
        e.preventDefault();
        const files = imgFiles(e.clipboardData);
        if (files.length) return sendFiles(files);
        const text = e.clipboardData?.getData('text/plain') || '';
        if (text) document.execCommand('insertText', false, text);
      });
      ta.addEventListener('drop', (e) => {
        const files = imgFiles(e.dataTransfer);
        e.preventDefault();
        if (files.length) sendFiles(files);
      });
      ta.addEventListener('input', () => {
        // eingefügte Bilder herausnehmen und als Sticker senden
        ta.querySelectorAll('img, picture').forEach((el) => {
          const im = el.tagName === 'IMG' ? el : el.querySelector('img');
          const src = im?.currentSrc || im?.src;
          el.remove();
          if (src) sendKbSticker(src);
        });
        // nur reiner Text: Formatierungen entfernen, leeres Feld wirklich leer (Platzhalter)
        if (ta.querySelector(':not(br):not(div):not(span)')) { const t = textOf(); ta.textContent = t; placeCaretEnd(ta); }
        if (!textOf().trim() && !ta.querySelector('img')) ta.innerHTML = '';
        sync();
      });
      ta.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && matchMedia('(hover: hover)').matches) { e.preventDefault(); f.requestSubmit(); } });
      f.onsubmit = (e) => {
        e.preventDefault();
        const text = textOf().trim().slice(0, 2000);
        if (!text) return;
        ta.innerHTML = ''; sync();
        sendDm(id, { text, ...replyData() });
        setReply(null);
        setTimeout(() => { list.scrollTop = list.scrollHeight; }, 60);
        // Handy/Tablet: Tastatur nach dem Senden schließen (öffnet sich nur durch Antippen des Felds); PC: weiterschreiben
        if (matchMedia('(hover: none) and (pointer: coarse)').matches) ta.blur(); else ta.focus();
      };
      holdRec = attachHoldToRecord({
        form: f, mic: $('#dm-mic', f), to: id,
        onTap: () => dmVoiceSheet(id, replyData(), () => setReply(null)),
        getExtra: replyData,
        onSent: () => { setReply(null); setTimeout(() => { list.scrollTop = list.scrollHeight; }, 80); },
      });
      $('#dm-stk', f).onclick = () => stickerPanel(id, replyData(), () => { setReply(null); setTimeout(() => { list.scrollTop = list.scrollHeight; }, 80); });
      $('#dm-photo', f).addEventListener('pointerdown', primeMediaAudio);
      // „+“-Knopf: Foto/Video, GIF, Sticker und Aufgabe in einem kleinen Menü
      const plus = $('#dm-plus', f), menu = $('#dm-menu', f);
      const setMenu = (open) => { menu.hidden = !open; plus.classList.toggle('open', open); plus.setAttribute('aria-expanded', String(open)); };
      plus.onclick = () => { haptic(6); setMenu(menu.hidden); };
      menu.addEventListener('click', () => setTimeout(() => setMenu(false), 0)); // nach der Auswahl schließen (Dateiauswahl öffnet trotzdem)
      api.el.addEventListener('pointerdown', (e) => { if (!menu.hidden && !e.target.closest('.dm-plus-wrap')) setMenu(false); });
      ta.addEventListener('focus', () => setMenu(false));
      const sendGif = (g, ex = replyData()) => {
        sendDm(id, { media: [g], ...ex }, { pushBody: '🎞️ GIF' });
        setReply(null);
        setTimeout(() => { list.scrollTop = list.scrollHeight; }, 80);
      };
      $('#dm-gif', f).onclick = () => { const ex = replyData(); gifPicker((g) => sendGif(g, ex)); };
      const sendGifFile = async (file) => { const ex = replyData(); const m = await uploadGifFile(file); if (m) sendGif(m, ex); };
      $('#dm-file', f).onchange = (e) => {
        const files = [...e.target.files];
        e.target.value = '';
        if (files.length) dmMediaSheet(id, files, replyData(), () => setReply(null));
      };
      $('#dm-task', f).onclick = () => taskSheet(null, {
        assignee: id,
        private: true,
        title: `Aufgabe für ${dn(id)}`,
        onCreate: (taskId) => sendDm(id, { taskId }, { push: false }),
      });
      $('#dm-rb', api.el).addEventListener('click', (e) => { if (e.target.closest('[data-rb-x]')) setReply(null); });

      // Gedrückt halten → Menü (Reaktionen, Antworten, Kopieren, Löschen)
      // Tippen auf eine Antwort → zur zitierten Nachricht springen
      let swiped = false;
      const jumpTo = (mid) => {
        stick = false; // nicht wieder nach unten springen, während zum Zitat gescrollt wird
        if (!$(`[data-mid="${CSS.escape(mid)}"]`, list)) { ui.limit = 100000; paint(); } // ältere Nachricht → alles laden
        const t = $(`[data-mid="${CSS.escape(mid)}"]`, list);
        if (!t) return toast('Die Nachricht gibt es nicht mehr');
        t.scrollIntoView({ behavior: 'smooth', block: 'center' });
        t.classList.remove('flash'); void t.offsetWidth; t.classList.add('flash');
        setTimeout(() => t.classList.remove('flash'), 1500);
      };
      const openMenu = (mid) => { ui.sel = mid; haptic(15); getSelection()?.removeAllRanges(); paint(); };
      $('#dm-pin', api.el).addEventListener('click', (e) => { jumpTo(e.currentTarget.dataset.mid); pinIdx++; paintPins(); });
      list.addEventListener('contextmenu', (e) => {
        const msg = e.target.closest('.dm-msg');
        if (!msg || e.target.closest('video')) return;
        e.preventDefault();
        openMenu(msg.dataset.mid);
      });
      list.addEventListener('click', async (e) => {
        if (e.target.closest('[data-dm-less]')) {
          ui.limit = 80; stick = true; paint(); list.scrollTop = list.scrollHeight; // zurück zu den neuesten
          return;
        }
        if (e.target.closest('[data-dm-more]')) {
          const h = list.scrollHeight, y = list.scrollTop;
          stick = false;
          ui.limit = (ui.limit || 80) + 80; paint();
          list.scrollTop = y + (list.scrollHeight - h); // Position halten
          return;
        }
        if (swiped) { swiped = false; return; }
        if (Date.now() - lpAt < 450 && !e.target.closest('.dm-actions')) return;
        const cp = e.target.closest('[data-copy]');
        if (cp) {
          const m = state.messages.find((x) => x.id === cp.dataset.copy);
          ui.sel = null; paint();
          try { await navigator.clipboard.writeText(m?.text || ''); toast('📋 Kopiert'); } catch { toast('Kopieren hat nicht geklappt'); }
          return;
        }
        const sv = e.target.closest('[data-stksave]');
        if (sv) {
          const m = state.messages.find((x) => x.id === sv.dataset.stksave);
          ui.sel = null; paint();
          if (m?.sticker) saveSticker(m.sticker.data, m.sticker.w, m.sticker.h);
          return;
        }
        const r = e.target.closest('[data-react]');
        if (r) { dmReact(ui.sel, r.dataset.react); ui.sel = null; return paint(); }
        const rp = e.target.closest('[data-reply]');
        if (rp) { ui.sel = null; setReply(rp.dataset.reply); return paint(); }
        const pn = e.target.closest('[data-pin]');
        if (pn) { const m = state.messages.find((x) => x.id === pn.dataset.pin); ui.sel = null; paint(); if (m) dmPin(m); return; }
        const rm = e.target.closest('[data-remind]');
        if (rm) { const m = state.messages.find((x) => x.id === rm.dataset.remind); ui.sel = null; paint(); if (m) remindSheet(m, id); return; }
        const ed = e.target.closest('[data-dmedit]');
        if (ed) { const m = state.messages.find((x) => x.id === ed.dataset.dmedit); ui.sel = null; paint(); if (m) dmEditSheet(m); return; }
        const d = e.target.closest('[data-dmdel]');
        if (d) {
          const m = state.messages.find((x) => x.id === d.dataset.dmdel);
          if (m && await confirmSheet('Nachricht für euch beide löschen?')) { ui.sel = null; dmDelete(m); }
          return;
        }
        if (ui.sel && !e.target.closest('.dm-actions')) { ui.sel = null; paint(); return; }
        const j = e.target.closest('[data-jump]');
        if (j) return jumpTo(j.dataset.jump);
        if (e.target.closest('[data-react-list]')) {
          const m = state.messages.find((x) => x.id === e.target.closest('[data-react-list]').dataset.reactList);
          if (m) toast(Object.entries(m.reactions || {}).map(([who, em]) => `${em} ${nameOf(who)}`).join(' · '));
          return;
        }
        // Antwort-Nachricht antippen (nicht auf Knöpfe/Tonspur) → zum Original
        const msg = e.target.closest('.dm-msg');
        const m = msg && state.messages.find((x) => x.id === msg.dataset.mid);
        if (m?.replyTo && e.target.closest('.dm-bubble') && !e.target.closest('button, a, .wave, video')) jumpTo(m.replyTo);
      });

      // Nach rechts wischen → antworten
      let sw = null, lp = 0, lpAt = 0;
      const cancelLp = () => { clearTimeout(lp); lp = 0; };
      list.addEventListener('pointerdown', (e) => {
        const msg = e.target.closest('.dm-msg');
        if (!msg || e.target.closest('.wave, .dm-actions') || (e.pointerType === 'mouse' && e.button !== 0)) return;
        sw = { el: msg, x: e.clientX, y: e.clientY, dx: 0, on: false, id: e.pointerId };
        cancelLp();
        if (e.target.closest('.dm-bubble')) {
          lp = setTimeout(() => {
            lp = 0;
            if (!sw || sw.on) return;
            sw = null;
            lpAt = Date.now(); // den Klick beim Loslassen ignorieren
            openMenu(msg.dataset.mid);
          }, 450);
        }
      });
      list.addEventListener('pointermove', (e) => {
        if (!sw || e.pointerId !== sw.id) return;
        const dx = e.clientX - sw.x, dy = e.clientY - sw.y;
        if (Math.abs(dx) > 8 || Math.abs(dy) > 8) cancelLp();
        if (!sw.on) {
          if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) { sw = null; return; }
          if (dx > 12 && dx > Math.abs(dy) * 1.5) { sw.on = true; sw.el.classList.add('swiping'); getSelection()?.removeAllRanges(); try { list.setPointerCapture(e.pointerId); } catch { /* egal */ } }
          else return;
        }
        e.preventDefault();
        sw.dx = Math.max(0, Math.min(90, dx));
        sw.el.style.setProperty('--sx', `${sw.dx}px`);
        sw.el.classList.toggle('armed', sw.dx > 60);
      });
      const end = () => {
        cancelLp();
        if (!sw) return;
        const { el, on, dx } = sw;
        sw = null;
        if (!on) return;
        swiped = true;
        setTimeout(() => { swiped = false; }, 350);
        el.classList.remove('swiping', 'armed');
        el.style.removeProperty('--sx');
        if (dx > 60) { haptic(12); setReply(el.dataset.mid); ta.focus(); }
      };
      list.addEventListener('pointerup', end);
      list.addEventListener('pointercancel', end);
      list.addEventListener('scroll', cancelLp, { passive: true });

      api.refresh(api);
    },
  });
  api.dmWith = id;

  function replyData() { return ui.reply ? { replyTo: ui.reply } : {}; }
  function setReply(mid) {
    ui.reply = mid;
    const bar = $('#dm-rb', root);
    const m = mid && state.messages.find((x) => x.id === mid);
    bar.hidden = !m;
    if (m) {
      bar.innerHTML = `<span class="dm-rb-ico">${I.reply}</span><div class="dm-rb-txt"><b>Antwort an ${esc(m.author === state.me ? 'dich selbst' : dn(m.author))}</b><span>${esc(dmPreview({ ...m, author: '' }))}</span></div>
        <button type="button" class="icon-btn" data-rb-x aria-label="Antwort abbrechen">${I.close}</button>`;
    }
  }
  function paint() {
    const l = root && $('#dmlist', root);
    if (!l) return;
    paintPins();
    const html = dmMessagesHtml(id, ui);
    if (html === lastHtml) return;
    const atBottom = !lastHtml || stick || l.scrollHeight - l.scrollTop - l.clientHeight < 60;
    lastHtml = html;
    patchChildren(l, html);
    updateVoiceUI();
    hydrateMedia();
    if (atBottom && !ui.sel) l.scrollTop = l.scrollHeight;
  }
  // Angeheftete Nachrichten: Leiste oben, Tippen springt hin (bei mehreren reihum)
  function paintPins() {
    const bar = $('#dm-pin', root);
    const pins = dmWith(id).filter((m) => m.pinned).sort((a, b) => (b.pinnedAt || 0) - (a.pinnedAt || 0));
    bar.hidden = !pins.length;
    if (!pins.length) { pinHtml = ''; return; }
    const p = pins[pinIdx % pins.length];
    const h = `<span class="dm-pin-ico">${I.pinned}</span><span class="dm-pin-txt"><b>${pins.length > 1 ? `Angeheftet ${(pinIdx % pins.length) + 1}/${pins.length}` : 'Angeheftet'}</b><span>${esc(snippet(dmPreview({ ...p, author: '' }), 90))}</span></span>`;
    if (h !== pinHtml) { bar.innerHTML = h; pinHtml = h; }
    bar.dataset.mid = p.id;
  }
}

/* ─── Sticker: eigene Sticker aus Fotos zuschneiden und im Privatchat senden ──────────────────
   Gespeichert in „stickers“ (je Person, owners: [id]). Eine Nachricht trägt das Bild selbst mit,
   damit gesendete Sticker auch dann sichtbar bleiben, wenn sie aus der Sammlung gelöscht werden. */
let stickerUnsub = null, stickerFor = null;
const stickerLibOf = () => [...(state.stickers || [])].filter((x) => x.owners?.includes(state.me)).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
const stickerListeners = new Set();
function ensureStickerSub() {
  if (!store || !state.me || stickerFor === state.me) return;
  stickerUnsub?.();
  stickerFor = state.me; state.stickers = [];
  stickerUnsub = store.subscribe('stickers', (list) => {
    state.stickers = list;
    stickerListeners.forEach((f) => f());
  }, { field: 'owners', contains: state.me });
}
function saveSticker(data, w, h) {
  ensureStickerSub();
  state.stickers ||= [];
  if (stickerLibOf().some((s) => s.data === data)) return toast('Den Sticker hast du schon 😊');
  addDoc('stickers', { owners: [state.me], data, w, h, createdAt: Date.now() });
  stickerListeners.forEach((f) => f());
  toast('🌟 Sticker gespeichert');
}

function stickerPanel(to, extra = {}, onSent, { hint = '', onPick = null } = {}) {
  ensureStickerSub();
  let editing = false, draw = null;
  openSheet({
    title: '🌟 Sticker',
    html: `<div class="stk-top"><span class="small muted">${esc(hint || `Antippen zum Senden an ${dn(to)}`)}</span><button type="button" class="link-btn" id="stk-edit" hidden>Bearbeiten</button></div>
      <div class="stk-grid" id="stk-grid"></div>`,
    onClose: () => stickerListeners.delete(draw),
    onMount: (api) => {
      const grid = $('#stk-grid', api.el), editBtn = $('#stk-edit', api.el);
      draw = () => {
        editBtn.hidden = !stickerLibOf().length;
        editBtn.textContent = editing ? 'Fertig' : 'Bearbeiten';
        grid.classList.toggle('editing', editing);
        // Lückenlos „schlau aneinandergereiht“ (wie eine Fotogalerie): jede Zeile wird mit Stickern in ihrem
        // echten Format gefüllt und dann genau so hoch gemacht, dass sie die Breite exakt ausfüllt – keine Löcher.
        const lib = stickerLibOf();
        const W = Math.floor(grid.clientWidth || api.body.clientWidth - 32 || 320), GAP = 8, H = W < 420 ? 92 : 108;
        const items = [{ ar: 1, html: `<label class="stk-tile stk-new" aria-label="Neuen Sticker erstellen"><span>${I.plus}</span><small>Neuer Sticker</small><input type="file" accept="image/*" hidden id="stk-file"></label>` }]
          .concat(lib.map((st) => ({
            ar: Math.max(0.5, Math.min(2.2, (+st.w || 1) / (+st.h || 1))), // sehr schmale/breite Sticker etwas begrenzen
            html: `<button type="button" class="stk-tile" data-stk="${st.id}" aria-label="Sticker senden"><img alt="" src="${esc(st.data)}">${editing ? `<span class="stk-x" aria-label="Löschen">${I.close}</span>` : ''}</button>`,
          })));
        const rows = []; let row = [];
        const rowW = (r, h) => r.reduce((a, it) => a + it.ar * h, 0) + GAP * (r.length - 1);
        for (const it of items) {
          row.push(it);
          if (rowW(row, H) >= W) { rows.push({ items: row, full: true }); row = []; }
        }
        if (row.length) {
          // dünn besetzte letzte Zeile (viel Leerraum) in die Zeile davor ziehen – die wird dafür etwas niedriger
          const prev = rows[rows.length - 1];
          const merged = prev && [...prev.items, ...row];
          if (prev && rowW(row, H) < W * 0.6 && (W - GAP * (merged.length - 1)) / merged.reduce((a, it) => a + it.ar, 0) >= 58) prev.items = merged;
          else rows.push({ items: row, full: false });
        }
        const rowsHtml = rows.map((r) => {
          const sumAr = r.items.reduce((a, it) => a + it.ar, 0);
          if (r.full) {
            // volle Zeile: Höhe passend zur Breite; Breiten anteilig nach Format → füllt die Zeile immer exakt
            const h = (W - GAP * (r.items.length - 1)) / sumAr;
            return `<div class="stk-line" style="height:${h.toFixed(1)}px">${r.items.map((it) => it.html.replace(/^<(label|button) /, `<$1 style="flex:${it.ar.toFixed(4)} 1 0" `)).join('')}</div>`;
          }
          const h = Math.min(H, (W - GAP * (r.items.length - 1)) / sumAr); // letzte Zeile: normale Höhe, linksbündig
          return `<div class="stk-line" style="height:${h.toFixed(1)}px">${r.items.map((it) => it.html.replace(/^<(label|button) /, `<$1 style="width:${(it.ar * h).toFixed(1)}px" `)).join('')}</div>`;
        }).join('');
        grid.innerHTML = `<div class="stk-rows">${rowsHtml}</div>`
          + (lib.length ? '' : '<p class="small muted stk-hint">Erstelle deinen ersten Sticker aus einem Foto: automatisch, mit einer Form oder frei mit dem Finger ausschneiden ✂️</p>');
        $('#stk-file', grid).onchange = (e) => { const file = e.target.files[0]; e.target.value = ''; if (file) stickerEditor(file); };
      };
      stickerListeners.add(draw);
      draw();
      let lastW = grid.clientWidth;
      try { new ResizeObserver(() => { if (Math.abs(grid.clientWidth - lastW) > 2) { lastW = grid.clientWidth; draw(); } }).observe(grid); } catch { /* ältere Browser */ }
      editBtn.onclick = () => { editing = !editing; draw(); };
      grid.addEventListener('click', async (e) => {
        const b = e.target.closest('[data-stk]');
        if (!b) return;
        const s = stickerLibOf().find((x) => x.id === b.dataset.stk);
        if (!s) return;
        if (editing) {
          if (await confirmSheet('Diesen Sticker aus deiner Sammlung löschen?')) { removeDoc('stickers', s.id); draw(); }
          return;
        }
        if (onPick) { onPick({ data: s.data, w: s.w || 1, h: s.h || 1 }); api.close(); return; }
        sendDm(to, { sticker: { data: s.data, w: s.w || 1, h: s.h || 1 }, ...extra }, { pushBody: '🌟 Sticker' });
        onSent?.();
        api.close();
      });
    },
  });
}

/** Bild (z. B. Sticker aus der Tastatur) → Sticker-Daten, höchstens 384 px, Transparenz bleibt erhalten */
async function imageToSticker(src, { max = 384, limit = 260_000 } = {}) {
  const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('Bild nicht lesbar')); i.src = src; });
  const enc = (max) => {
    const f = Math.min(1, max / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
    const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(img.naturalWidth * f)); c.height = Math.max(1, Math.round(img.naturalHeight * f));
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    let d = c.toDataURL('image/webp', 0.86);
    if (!d.startsWith('data:image/webp')) d = c.toDataURL('image/png');
    return { data: d, w: c.width, h: c.height };
  };
  // so lange verkleinern, bis das Bild klein genug ist (Safari speichert nur PNG – das wird schnell groß)
  let size = max, out = enc(size);
  while (out.data.length > limit && size > 96) { size = Math.round(size * 0.8); out = enc(size); }
  return out;
}
function placeCaretEnd(el) {
  try { const r = document.createRange(); r.selectNodeContents(el); r.collapse(false); const s = getSelection(); s.removeAllRanges(); s.addRange(r); } catch { /* egal */ }
}

/* ─── Automatisch ausschneiden: Motiv-Erkennung direkt auf dem Gerät (MediaPipe, kostenlos, ohne Upload) ───
   Wird erst beim ersten Benutzen geladen (einmalig ca. 16 MB, danach im Browser-Speicher). */
const MP_VER = '0.10.21';
const MP_BASE = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MP_VER}`;
const MP_MODEL = 'https://storage.googleapis.com/mediapipe-models/interactive_segmenter/magic_touch/float32/1/magic_touch.tflite';
let segVisionP = null; const segByDelegate = {};
let segmenterP = null; // „schon einmal geladen?“ (für den Hinweis beim ersten Mal)
function loadVision() {
  segVisionP ||= (async () => {
    const vision = await import(`${MP_BASE}/vision_bundle.mjs`);
    const files = await vision.FilesetResolver.forVisionTasks(`${MP_BASE}/wasm`);
    return { vision, files };
  })().catch((e) => { segVisionP = null; throw e; });
  return segVisionP;
}
/** Segmentierer mit CPU (Standard – läuft auf allen Geräten gleich) oder GPU (Ersatzweg) */
function getSegmenter(delegate = 'CPU') {
  segByDelegate[delegate] ||= (async () => {
    const { vision, files } = await loadVision();
    return vision.InteractiveSegmenter.createFromOptions(files, {
      baseOptions: { modelAssetPath: MP_MODEL, delegate }, outputCategoryMask: false, outputConfidenceMasks: true,
    });
  })().catch((e) => { delete segByDelegate[delegate]; throw e; });
  segmenterP = segByDelegate[delegate];
  return segByDelegate[delegate];
}
/** Erkennung mit einem bestimmten Weg; liefert Maske (Canvas in Größe von `small`) + Begrenzung oder null */
async function segmentWith(delegate, small, nx, ny) {
  const seg = await getSegmenter(delegate);
  const res = seg.segment(small, { keypoint: { x: nx, y: ny } });
  try {
    const m = res?.confidenceMasks?.[0];
    if (!m) return null;
    const w = m.width, h = m.height, conf = m.getAsFloat32Array();
    if (!conf?.length) return null;
    const mc = document.createElement('canvas'); mc.width = w; mc.height = h;
    const mx = mc.getContext('2d'), id = mx.createImageData(w, h);
    let x0 = w, y0 = h, x1 = -1, y1 = -1, n = 0;
    for (let i = 0; i < conf.length; i++) {
      const a = Math.max(0, Math.min(1, (conf[i] - 0.35) / 0.3)); // weiche Kante
      id.data[i * 4 + 3] = Math.round(a * 255);
      if (a > 0.5) { n++; const x = i % w, y = (i / w) | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    }
    // nichts oder (fast) alles erkannt → als Fehlversuch werten (typisch für einen hakenden Grafik-Weg)
    if (x1 < 0 || n < conf.length * 0.002 || n >= conf.length * 0.999) return null;
    mx.putImageData(id, 0, 0);
    return { mc, w, h, box: { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 } };
  } finally { res?.close?.(); }
}
/** Motiv an Stelle (nx, ny) (0…1) erkennen → Maske (Canvas in Bildgröße, Alpha = Motiv) + Begrenzung */
async function segmentAt(imgCanvas, nx, ny) {
  // für die Erkennung verkleinern (schneller, weniger Speicher – wichtig auf Handys)
  const f = Math.min(1, 1024 / Math.max(imgCanvas.width, imgCanvas.height));
  let small = imgCanvas;
  if (f < 1) {
    small = document.createElement('canvas'); small.width = Math.round(imgCanvas.width * f); small.height = Math.round(imgCanvas.height * f);
    small.getContext('2d').drawImage(imgCanvas, 0, 0, small.width, small.height);
  }
  let r = null, lastErr = null;
  for (const delegate of ['CPU', 'GPU']) {
    try { r = await segmentWith(delegate, small, nx, ny); } catch (e) { lastErr = e; console.error('Erkennung', delegate, e); r = null; }
    if (r) break;
  }
  if (!r) { if (lastErr) throw lastErr; return null; }
  // Maske auf volle Bildgröße bringen
  const mask = document.createElement('canvas'); mask.width = imgCanvas.width; mask.height = imgCanvas.height;
  const mctx = mask.getContext('2d'); mctx.imageSmoothingQuality = 'high';
  mctx.drawImage(r.mc, 0, 0, mask.width, mask.height);
  const sx = imgCanvas.width / r.w, sy = imgCanvas.height / r.h;
  return { mask, box: { x: r.box.x * sx, y: r.box.y * sy, w: r.box.w * sx, h: r.box.h * sy } };
}

/** Zuschneiden: Form wählen (Kreis, Quadrat, Herz) oder frei mit dem Finger ausschneiden */
async function stickerEditor(file) {
  let img;
  try {
    const url = URL.createObjectURL(file);
    img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('Das Bild konnte nicht geöffnet werden')); i.src = url; });
    // große Fotos verkleinern – flüssigeres Verschieben
    const max = 1600, f = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas'); c.width = Math.round(img.naturalWidth * f); c.height = Math.round(img.naturalHeight * f);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    URL.revokeObjectURL(url);
    img = c;
  } catch (e) { return toast(`⚠️ ${e.message}`, 4000); }
  const SHAPES = [['auto', '✨', 'Auto'], ['full', '🖼️', 'Ganz'], ['circle', '⭕', 'Kreis'], ['square', '⬜', 'Quadrat'], ['heart', '❤️', 'Herz'], ['free', '✂️', 'Frei']];
  const st = { shape: 'circle', z: 1, ox: 0, oy: 0, border: true, lasso: [], drawing: false, cut: null, busy: false, loadMsg: '' };
  openSheet({
    title: '✂️ Zuschneiden',
    html: `<div class="stk-stage" id="stk-stage"><canvas id="stk-cv"></canvas><canvas class="stk-loupe" id="stk-loupe" aria-hidden="true" hidden></canvas></div>
      <div class="stk-shapes" role="radiogroup" aria-label="Form">${SHAPES.map(([k, e, n]) => `<button type="button" class="chip" data-shape="${k}" role="radio"><span class="e">${e}</span><span>${n}</span></button>`).join('')}</div>
      <p class="small muted center stk-tip" id="stk-tip"></p>
      <div class="stk-row"><span class="small muted">Zoom</span><input type="range" id="stk-zoom" min="1" max="4" step="0.01" value="1" aria-label="Zoom"><label class="stk-border"><input type="checkbox" id="stk-border" checked><span>Rand</span></label></div>
      <div class="sheet-actions"><button class="btn" type="button" data-close>Abbrechen</button><button class="btn primary" type="button" id="stk-save">Speichern</button></div>`,
    onMount: (api) => {
      const stage = $('#stk-stage', api.el), cv = $('#stk-cv', api.el), ctx = cv.getContext('2d');
      const zoom = $('#stk-zoom', api.el), tip = $('#stk-tip', api.el);
      let S = 300, dpr = 1;
      // Lupe beim freien Ausschneiden: zeigt die Stelle unter dem Finger vergrößert (wie beim iPhone)
      const loupe = $('#stk-loupe', api.el), lctx = loupe.getContext('2d');
      const LOUPE = 104, LZOOM = 2.6;
      const showLoupe = ([x, y]) => {
        const ld = Math.min(3, devicePixelRatio || 1);
        if (loupe.width !== LOUPE * ld) { loupe.width = loupe.height = LOUPE * ld; }
        // Finger links oben? → Lupe rechts oben, sonst links oben (nie unter dem Finger)
        loupe.classList.toggle('right', x < LOUPE + 30 && y < LOUPE + 40);
        loupe.hidden = false;
        const src = LOUPE / LZOOM; // Ausschnitt in CSS-Pixeln
        const k = dpr; // Leinwand-Pixel pro CSS-Pixel
        const sx = (x - src / 2) * k, sy = (y - src / 2) * k, sw = src * k;
        lctx.setTransform(1, 0, 0, 1, 0, 0);
        lctx.fillStyle = '#16161c'; lctx.fillRect(0, 0, loupe.width, loupe.height);
        // nur den Teil kopieren, der wirklich auf der Leinwand liegt (am Rand nicht verzerren)
        const x0 = Math.max(0, sx), y0 = Math.max(0, sy), x1 = Math.min(cv.width, sx + sw), y1 = Math.min(cv.height, sy + sw);
        if (x1 > x0 && y1 > y0) {
          const f = loupe.width / sw;
          lctx.imageSmoothingQuality = 'high';
          lctx.drawImage(cv, x0, y0, x1 - x0, y1 - y0, (x0 - sx) * f, (y0 - sy) * f, (x1 - x0) * f, (y1 - y0) * f);
        }
        // Fadenkreuz in der Mitte = genau dort schneidet der Finger
        const c = loupe.width / 2, r = 7 * ld;
        lctx.lineWidth = 1.6 * ld; lctx.strokeStyle = 'rgba(0,0,0,.55)';
        lctx.beginPath(); lctx.arc(c, c, r + 1.2 * ld, 0, Math.PI * 2); lctx.stroke();
        lctx.strokeStyle = '#fff';
        lctx.beginPath(); lctx.arc(c, c, r, 0, Math.PI * 2); lctx.moveTo(c - r * 2, c); lctx.lineTo(c - r * 1.2, c); lctx.moveTo(c + r * 1.2, c); lctx.lineTo(c + r * 2, c);
        lctx.moveTo(c, c - r * 2); lctx.lineTo(c, c - r * 1.2); lctx.moveTo(c, c + r * 1.2); lctx.lineTo(c, c + r * 2); lctx.stroke();
      };
      const hideLoupe = () => { loupe.hidden = true; };
      const size = () => { S = stage.clientWidth || 300; dpr = Math.min(3, devicePixelRatio || 1); cv.width = S * dpr; cv.height = S * dpr; paint(); };
      // Bildlage: „cover“ in der Fläche, dann Zoom und Verschiebung
      const geo = () => {
        // „Ganz“: komplettes Bild sichtbar (einpassen), sonst Fläche füllen + Zoom/Verschieben
        if (st.shape === 'full') { const m = S * 0.07, sc = Math.min((S - 2 * m) / img.width, (S - 2 * m) / img.height), dw = img.width * sc, dh = img.height * sc; return { sc, x: (S - dw) / 2, y: (S - dh) / 2, dw, dh }; }
        // „Frei“: ganzes Foto sichtbar (nichts abgeschnitten) – sonst füllt das Foto die Fläche
        const base = st.shape === 'free' || st.shape === 'auto' ? Math.min(S / img.width, S / img.height) : Math.max(S / img.width, S / img.height);
        const sc = base * st.z, dw = img.width * sc, dh = img.height * sc;
        return { sc, x: S / 2 - dw / 2 + st.ox, y: S / 2 - dh / 2 + st.oy, dw, dh }; };
      const clampPan = () => { const g = geo(); const mx = Math.max(0, (g.dw - S) / 2), my = Math.max(0, (g.dh - S) / 2); st.ox = Math.max(-mx, Math.min(mx, st.ox)); st.oy = Math.max(-my, Math.min(my, st.oy)); };
      const shapePath = (shape = st.shape) => {
        const p = new Path2D(), m = S * 0.07, w = S - 2 * m;
        if (shape === 'full') { const g = geo(), r = Math.min(g.dw, g.dh) * 0.08, x0 = g.x, y0 = g.y, x1 = g.x + g.dw, y1 = g.y + g.dh; p.moveTo(x0 + r, y0); p.arcTo(x1, y0, x1, y1, r); p.arcTo(x1, y1, x0, y1, r); p.arcTo(x0, y1, x0, y0, r); p.arcTo(x0, y0, x1, y0, r); p.closePath(); }
        else if (shape === 'circle') p.arc(S / 2, S / 2, w / 2, 0, Math.PI * 2);
        else if (shape === 'square') { const r = w * 0.2; p.moveTo(m + r, m); p.arcTo(m + w, m, m + w, m + w, r); p.arcTo(m + w, m + w, m, m + w, r); p.arcTo(m, m + w, m, m, r); p.arcTo(m, m, m + w, m, r); p.closePath(); }
        else if (shape === 'heart') {
          const X = (u) => m + u * w, Y = (v) => m + v * w;
          p.moveTo(X(.5), Y(.97));
          p.bezierCurveTo(X(.12), Y(.72), X(-.04), Y(.46), X(.05), Y(.26));
          p.bezierCurveTo(X(.14), Y(.05), X(.42), Y(.02), X(.5), Y(.24));
          p.bezierCurveTo(X(.58), Y(.02), X(.86), Y(.05), X(.95), Y(.26));
          p.bezierCurveTo(X(1.04), Y(.46), X(.88), Y(.72), X(.5), Y(.97));
          p.closePath();
        } else {
          // Freihand: Punkte liegen in Bildkoordinaten (bleiben beim Zoomen am Motiv)
          const g = geo();
          st.lasso.forEach(([ix, iy], i) => { const x = g.x + ix * g.sc, y = g.y + iy * g.sc; if (i) p.lineTo(x, y); else p.moveTo(x, y); });
          if (!st.drawing) p.closePath();
        }
        return p;
      };
      const lassoOk = () => st.lasso.length > 8;
      function paint() {
        const g = geo();
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, S, S);
        ctx.drawImage(img, g.x, g.y, g.dw, g.dh);
        if (st.shape === 'auto') {
          if (st.cut) {
            // außerhalb des erkannten Motivs abdunkeln
            const o = document.createElement('canvas'); o.width = cv.width; o.height = cv.height;
            const ox = o.getContext('2d'); ox.setTransform(dpr, 0, 0, dpr, 0, 0);
            ox.fillStyle = 'rgba(0,0,0,.6)'; ox.fillRect(0, 0, S, S);
            ox.globalCompositeOperation = 'destination-out'; ox.drawImage(st.cut.mask, g.x, g.y, g.dw, g.dh);
            ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(o, 0, 0); ctx.restore();
          }
          zoom.disabled = false; zoom.closest('.stk-row').classList.remove('off');
          tip.textContent = st.busy ? (st.loadMsg || 'Motiv wird erkannt …') : st.cut ? 'Fertig ✨ Anderes Motiv? Einfach antippen' : 'Tippe auf das Motiv, das ausgeschnitten werden soll';
          api.el.querySelectorAll('[data-shape]').forEach((b) => { const on = b.dataset.shape === st.shape; b.classList.toggle('on', on); b.setAttribute('aria-checked', on); });
          stage.classList.toggle('busy', st.busy);
          return;
        }
        stage.classList.remove('busy');
        const has = st.shape !== 'free' || (lassoOk() && !st.drawing);
        if (has) {
          // außerhalb abdunkeln
          const outside = new Path2D(); outside.rect(0, 0, S, S); outside.addPath(shapePath());
          ctx.fillStyle = 'rgba(0,0,0,.55)'; ctx.fill(outside, 'evenodd');
        }
        if (st.shape !== 'free' || st.lasso.length > 1) {
          ctx.save(); ctx.lineWidth = 2.5; ctx.strokeStyle = '#fff'; ctx.setLineDash(st.drawing ? [] : [7, 6]); ctx.lineJoin = ctx.lineCap = 'round';
          ctx.shadowColor = 'rgba(0,0,0,.5)'; ctx.shadowBlur = 3; ctx.stroke(shapePath()); ctx.restore();
        }
        zoom.disabled = st.shape === 'full'; zoom.closest('.stk-row').classList.toggle('off', st.shape === 'full');
        tip.textContent = st.shape === 'full' ? 'Das komplette Bild wird zum Sticker 🖼️' : st.shape === 'free'
          ? (lassoOk() && !st.drawing ? 'Fertig ausgeschnitten ✂️ Nochmal zeichnen, um neu anzufangen' : 'Fahre mit dem Finger einmal um das Motiv herum')
          : 'Ziehen zum Verschieben · mit zwei Fingern oder dem Regler zoomen';
        api.el.querySelectorAll('[data-shape]').forEach((b) => { const on = b.dataset.shape === st.shape; b.classList.toggle('on', on); b.setAttribute('aria-checked', on); });
      }
      $('.stk-shapes', api.el).addEventListener('click', (e) => { const b = e.target.closest('[data-shape]'); if (b) { st.shape = b.dataset.shape; clampPan(); haptic(8); paint(); } });
      zoom.oninput = () => { st.z = +zoom.value; clampPan(); paint(); };
      $('#stk-border', api.el).onchange = (e) => { st.border = e.target.checked; };

      // Gesten: 1 Finger = verschieben (Form) bzw. ausschneiden (Frei), 2 Finger = zoomen und verschieben
      const pts = new Map(); let last = null;
      const local = (e) => { const r = stage.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
      const pinch = () => { const [a, b] = [...pts.values()]; return { d: Math.hypot(a[0] - b[0], a[1] - b[1]), cx: (a[0] + b[0]) / 2, cy: (a[1] + b[1]) / 2 }; };
      stage.addEventListener('pointerdown', (e) => {
        // Beim Ausschneiden: weitere Finger (z. B. Handballen) ignorieren – sonst zoomt das Bild plötzlich
        if (st.shape === 'free' && st.drawing && pts.size) return;
        try { stage.setPointerCapture(e.pointerId); } catch { /* egal */ }
        pts.set(e.pointerId, local(e));
        if (pts.size === 2) { st.drawing = false; if (st.shape === 'free' && !lassoOk()) st.lasso = []; last = { ...pinch(), z: st.z }; paint(); return; }
        last = null;
        if (st.shape === 'free') { const g = geo(), [x, y] = local(e); st.lasso = [[(x - g.x) / g.sc, (y - g.y) / g.sc]]; st.drawing = true; paint(); showLoupe([x, y]); }
      });
      stage.addEventListener('pointermove', (e) => {
        if (!pts.has(e.pointerId)) return;
        const prev = pts.get(e.pointerId), cur = local(e); pts.set(e.pointerId, cur);
        if (st.shape === 'full') return;
        if (pts.size === 2 && last) {
          const p = pinch();
          st.z = Math.max(1, Math.min(4, last.z * p.d / (last.d || 1))); zoom.value = st.z;
          st.ox += p.cx - last.cx; st.oy += p.cy - last.cy; last = { ...p, z: last.z, d: last.d };
          clampPan(); paint(); return;
        }
        if (pts.size !== 1) return;
        if (st.shape === 'free') {
          if (!st.drawing) return;
          const g = geo(), q = [(cur[0] - g.x) / g.sc, (cur[1] - g.y) / g.sc], l = st.lasso[st.lasso.length - 1];
          if (Math.hypot((q[0] - l[0]) * g.sc, (q[1] - l[1]) * g.sc) >= 3) { st.lasso.push(q); paint(); }
          showLoupe(cur);
        } else if (st.shape !== 'auto') { st.ox += cur[0] - prev[0]; st.oy += cur[1] - prev[1]; clampPan(); paint(); }
      });
      let tapStart = null;
      stage.addEventListener('pointerdown', (e) => { tapStart = pts.size <= 1 ? { x: e.clientX, y: e.clientY, t: Date.now() } : null; }, true);
      const autoCut = async ([x, y]) => {
        if (st.busy) return;
        const g = geo(), nx = (x - g.x) / g.dw, ny = (y - g.y) / g.dh;
        if (nx < 0 || ny < 0 || nx > 1 || ny > 1) return toast('Tippe direkt auf das Foto');
        st.busy = true; st.loadMsg = segmenterP ? '' : 'Erkennung wird geladen … (nur beim ersten Mal)'; paint();
        try {
          const cut = await segmentAt(img, nx, ny);
          if (!cut) toast('Hier wurde kein Motiv erkannt – tippe direkt auf das Motiv 🙂', 3500);
          else { st.cut = cut; haptic(12); }
        } catch (err) {
          console.error(err);
          const why = String(err?.message || err || '').replace(/\s+/g, ' ').slice(0, 80);
          toast(navigator.onLine === false ? 'Für das erste Mal braucht die Erkennung Internet 📶' : `Automatisch ausschneiden hat nicht geklappt – versuch „Frei“ ✂️${why ? ` (${why})` : ''}`, 6000);
        } finally { st.busy = false; st.loadMsg = ''; if (!api.closed) paint(); }
      };
      const up = (e) => {
        if (st.shape === 'auto' && tapStart && !last && pts.size === 1 && Math.hypot(e.clientX - tapStart.x, e.clientY - tapStart.y) < 10 && Date.now() - tapStart.t < 600) autoCut(local(e));
        pts.delete(e.pointerId);
        if (pts.size < 2) last = null;
        if (!pts.size) hideLoupe();
        if (st.drawing && !pts.size) { st.drawing = false; if (!lassoOk()) st.lasso = []; else haptic(12); paint(); }
      };
      stage.addEventListener('pointerup', up); stage.addEventListener('pointercancel', up);
      stage.addEventListener('wheel', (e) => { e.preventDefault(); if (st.shape === 'full') return; st.z = Math.max(1, Math.min(4, st.z * (e.deltaY < 0 ? 1.08 : 1 / 1.08))); zoom.value = st.z; clampPan(); paint(); }, { passive: false });

      $('#stk-save', api.el).onclick = () => {
        if (st.shape === 'auto') {
          if (st.busy) return toast('Moment, das Motiv wird noch erkannt …');
          if (!st.cut) return toast('Tippe zuerst auf das Motiv ✨');
          const { mask, box } = st.cut;
          const enc = (O) => {
            const b = st.border ? O * 0.035 : 0, pad = Math.ceil(b) + 2, k = (O - 2 * pad) / Math.max(box.w, box.h);
            const cw = Math.max(1, Math.round(box.w * k)), ch = Math.max(1, Math.round(box.h * k));
            // Motiv mit weicher Kante freistellen
            const cut = document.createElement('canvas'); cut.width = cw; cut.height = ch;
            const cx = cut.getContext('2d');
            cx.drawImage(img, box.x, box.y, box.w, box.h, 0, 0, cw, ch);
            cx.globalCompositeOperation = 'destination-in';
            cx.drawImage(mask, box.x, box.y, box.w, box.h, 0, 0, cw, ch);
            const c = document.createElement('canvas'); c.width = cw + 2 * pad; c.height = ch + 2 * pad;
            const x = c.getContext('2d');
            if (b) {
              // weißer Rand: Umriss rundherum versetzt weiß zeichnen
              const sil = document.createElement('canvas'); sil.width = cw; sil.height = ch;
              const sx = sil.getContext('2d'); sx.drawImage(cut, 0, 0); sx.globalCompositeOperation = 'source-in'; sx.fillStyle = '#fff'; sx.fillRect(0, 0, cw, ch);
              for (let a = 0; a < 360; a += 12) x.drawImage(sil, pad + Math.cos(a * Math.PI / 180) * b, pad + Math.sin(a * Math.PI / 180) * b);
            }
            x.drawImage(cut, pad, pad);
            let d = c.toDataURL('image/webp', 0.86);
            if (!d.startsWith('data:image/webp')) d = c.toDataURL('image/png');
            return { d, w: c.width, h: c.height };
          };
          let out = enc(384), O = 384;
          while (out.d.length > 260_000 && O > 160) { O = Math.round(O * 0.8); out = enc(O); }
          saveSticker(out.d, out.w, out.h);
          api.close();
          return;
        }
        if (st.shape === 'free' && !lassoOk()) return toast('Schneide zuerst etwas aus ✂️');
        const path = shapePath();
        // Begrenzung der Form
        let bx, by, bw, bh;
        if (st.shape === 'free') {
          const g = geo(), xs = st.lasso.map((p) => g.x + p[0] * g.sc), ys = st.lasso.map((p) => g.y + p[1] * g.sc);
          bx = Math.min(...xs); by = Math.min(...ys); bw = Math.max(...xs) - bx; bh = Math.max(...ys) - by;
          if (Math.min(bw, bh) < 24) return toast('Das Stück ist zu klein – zeichne etwas größer');
        } else if (st.shape === 'full') { const g = geo(); bx = g.x; by = g.y; bw = g.dw; bh = g.dh; } else { const m = S * 0.07; bx = by = m; bw = bh = S - 2 * m; }
        const encode = (O) => {
          const b = st.border ? O * 0.035 : 0, pad = b + 2, k = (O - 2 * pad) / Math.max(bw, bh);
          const c = document.createElement('canvas'); c.width = Math.round(bw * k + 2 * pad); c.height = Math.round(bh * k + 2 * pad);
          const x = c.getContext('2d');
          x.translate(pad - bx * k, pad - by * k); x.scale(k, k);
          if (b) { x.save(); x.lineJoin = 'round'; x.lineWidth = (2 * b) / k; x.strokeStyle = x.fillStyle = '#fff'; x.stroke(path); x.fill(path); x.restore(); }
          x.save(); x.clip(path); const g = geo(); x.drawImage(img, g.x, g.y, g.dw, g.dh); x.restore();
          let d = c.toDataURL('image/webp', 0.86);
          if (!d.startsWith('data:image/webp')) d = c.toDataURL('image/png');
          return { d, w: c.width, h: c.height };
        };
        let out = encode(384);
        if (out.d.length > 260_000) out = encode(288);
        if (out.d.length > 260_000) out = encode(224);
        saveSticker(out.d, out.w, out.h);
        api.close();
      };
      requestAnimationFrame(size);
    },
  });
}

function dmMediaSheet(to, files, extra = {}, onSent) {
  const items = [];
  let processing = 0;
  openSheet({
    title: `📷 An ${dn(to)}`,
    html: `<form id="mf2"><div class="attach" id="dm-att"></div>
      <div class="field"><label for="dm-cap">Text dazu (optional)</label><input id="dm-cap" maxlength="500" placeholder="z. B. Schau mal 😄"></div>
      <div class="sheet-actions"><button class="btn primary" type="submit">${I.send}Senden</button></div></form>`,
    onMount: async (api) => {
      const f = $('#mf2', api.el), att = $('#dm-att', f);
      const draw = () => {
        att.innerHTML = items.map((a, i) => `<div class="att">${(a.kind === 'image' ? a.preview : a.poster) ? `<img alt="" src="${esc(a.kind === 'image' ? a.preview : a.poster)}">` : '<span class="vph"></span>'}${a.kind === 'video' ? `<span class="vplay sm">${I.play}</span>` : ''}<button type="button" class="att-x" data-att-del="${i}" aria-label="Entfernen">${I.close}</button></div>`).join('')
          + '<div class="att loading"><div class="spinner"></div></div>'.repeat(processing);
      };
      att.addEventListener('click', (e) => { const x = e.target.closest('[data-att-del]'); if (x) { items.splice(+x.dataset.attDel, 1); draw(); if (!items.length && !processing) api.close(); } });
      f.onsubmit = async (e) => {
        e.preventDefault();
        if (processing) return toast('Moment, die Dateien werden noch vorbereitet …');
        if (!items.length) return api.close();
        const submit = $('button[type=submit]', f);
        submit.disabled = true;
        try {
          const total = items.reduce((n, a) => n + a.blob.size, 0) || 1;
          let doneBytes = 0;
          const metas = [];
          for (const a of items) {
            metas.push(await uploadMedia(store, a, {
              id: newId(), author: state.me,
              onProgress: (fr) => { submit.textContent = `Sende … ${Math.round(((doneBytes + fr * a.blob.size) / total) * 100)} %`; },
            }));
            doneBytes += a.blob.size;
          }
          const n = metas.length, vids = metas.filter((m) => m.kind === 'video').length;
          sendDm(to, { media: metas, text: $('#dm-cap', f).value.trim(), ...extra }, { pushBody: vids === n ? (n > 1 ? `🎬 ${n} Videos` : '🎬 Video') : vids ? `📷 ${n} Fotos & Videos` : n > 1 ? `📷 ${n} Fotos` : '📷 Foto' });
          onSent?.();
          api.close();
        } catch (err) {
          console.error(err);
          submit.disabled = false;
          submit.innerHTML = `${I.send}Senden`;
          toast(`⚠️ ${err.message || 'Senden fehlgeschlagen'}`, 4500);
        }
      };
      for (const file of files.slice(0, MAX_ITEMS)) {
        processing++; draw();
        try { items.push(await prepareWithProgress(file)); } catch (e) { toast(`⚠️ ${e.message}`, 4500); }
        processing--; draw();
      }
      if (files.length > MAX_ITEMS) toast(`Maximal ${MAX_ITEMS} Fotos/Videos auf einmal`);
      if (!items.length) api.close();
    },
  });
}

function dmVoiceSheet(to, extra = {}, onSent) {
  let recorder = null;
  openSheet({
    title: `🎤 An ${dn(to)}`,
    onClose: () => recorder?.cleanup(),
    html: `<form id="vf"><div data-k="voice">
        <div class="recorder card">
          <div class="rec-wave" id="rw">${'<i></i>'.repeat(40)}</div>
          <div class="rec-time" id="rt">0:00</div>
          <div class="rec-ctrl">
            <button type="button" class="icon-btn lg" id="r-del" hidden aria-label="Verwerfen">${I.trash}</button>
            <button type="button" class="rec-btn" id="r-btn" aria-label="Aufnahme starten"><span class="dot"></span>${I.mic}</button>
            <button type="button" class="icon-btn lg" id="r-play" hidden aria-label="Anhören">${I.play}</button>
          </div>
          <p class="small muted center" id="r-hint" style="margin:10px 0 0">Tippe auf den Knopf, um aufzunehmen</p>
        </div></div>
      <div class="sheet-actions"><button class="btn primary" type="submit">${I.send}Senden</button></div></form>`,
    onMount: (api) => {
      const f = $('#vf', api.el);
      recorder = setupRecorder($('[data-k=voice]', f));
      f.onsubmit = async (ev) => {
        ev.preventDefault();
        const r = recorder?.get();
        if (!r) return toast('Nimm zuerst eine Sprachnachricht auf 🎤');
        const submit = $('button[type=submit]', f);
        submit.disabled = true;
        try {
          await sendVoiceDm(to, r, extra);
          onSent?.();
          api.close();
        } catch (e) {
          console.error(e);
          submit.disabled = false;
          toast(`⚠️ ${e.message || 'Konnte die Sprachnachricht nicht speichern'}`, 4500);
        }
      };
    },
  });
}

/* ─── Sprachnachricht per Gedrückthalten (Privatchat) ────────────────────────────────────────
   Gedrückt halten = aufnehmen, loslassen = senden, nach links wischen = abbrechen,
   nach oben wischen = einrasten (freihändig weiter sprechen). Kurzes Antippen öffnet weiter das Aufnahmefenster. */
function createVoiceRecorder({ onTick, onAutoStop } = {}) {
  const MAX_BYTES = 650_000, MAX_SEC = 180;
  const mime = ['audio/mp4;codecs=mp4a.40.2', 'audio/mp4', 'audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus']
    .find((m) => window.MediaRecorder?.isTypeSupported?.(m)) || '';
  let mr = null, stream = null, raf = 0, t0 = 0, levels = [], chunks = [], size = 0, done = null, cancelled = false, failed = false, tickT = 0;
  const cleanup = () => {
    cancelAnimationFrame(raf); clearTimeout(tickT);
    if (stream) pauseMic();
    stream = null;
  };
  return {
    async start() {
      try { stream = await getMic(); } catch (e) { toast(e.message, 4500); return false; }
      if (cancelled) { cleanup(); return false; }
      chunks = []; size = 0; levels = [];
      const opts = { audioBitsPerSecond: 32000 };
      if (mime) opts.mimeType = mime;
      try {
        mr = new MediaRecorder(stream, opts);
      } catch {
        try { mr = new MediaRecorder(stream); } catch (e) { console.error(e); releaseMic(); cleanup(); toast('⚠️ Aufnahme konnte nicht starten, bitte nochmal versuchen'); return false; }
      }
      done = new Promise((res) => { mr.onstop = () => res(); });
      mr.onerror = (e) => { console.error('MediaRecorder', e.error || e); failed = true; MIC.bad = true; onAutoStop?.(); };
      mr.ondataavailable = (e) => {
        if (!e.data?.size) return;
        chunks.push(e.data); size += e.data.size;
        if (size > MAX_BYTES && mr.state === 'recording') { toast('Maximale Länge erreicht'); onAutoStop?.(); }
      };
      try { mr.start(400); } catch (e) { console.error(e); releaseMic(); cleanup(); toast('⚠️ Aufnahme konnte nicht starten, bitte nochmal versuchen'); return false; }
      t0 = performance.now();
      try {
        const an = MIC.an;
        if (!an) throw new Error('kein Analyser');
        const buf = new Uint8Array(an.fftSize); let lastPush = 0, lastSec = -1;
        const loop = (ts) => {
          an.getByteTimeDomainData(buf);
          let sum = 0; for (const x of buf) { const d = (x - 128) / 128; sum += d * d; }
          const lvl = Math.min(1, Math.sqrt(sum / buf.length) * 5);
          if (ts - lastPush > 90) { levels.push(lvl); lastPush = ts; }
          const sec = (performance.now() - t0) / 1000;
          if (Math.floor(sec) !== lastSec) { lastSec = Math.floor(sec); onTick?.(sec, lvl); }
          if (sec >= MAX_SEC) { onAutoStop?.(); return; }
          raf = requestAnimationFrame(loop);
        };
        raf = requestAnimationFrame(loop);
      } catch (e) {
        console.error(e);
        const tick = () => { if (!stream) return; const sec = (performance.now() - t0) / 1000; onTick?.(sec, 0); if (sec >= MAX_SEC) { onAutoStop?.(); return; } tickT = setTimeout(tick, 200); };
        tick();
      }
      return true;
    },
    /** Beenden und Ergebnis liefern (null = zu kurz / nichts aufgenommen) */
    async stop() {
      const duration = (performance.now() - t0) / 1000;
      // Manche Geräte melden das Ende der Aufnahme nie → nicht ewig warten (sonst ist der Knopf bis zum Neustart tot)
      if (mr && mr.state !== 'inactive') { try { mr.requestData?.(); } catch { /* egal */ } try { mr.stop(); } catch { /* egal */ } await Promise.race([done, new Promise((r) => setTimeout(r, 2500))]); }
      cleanup();
      if (!mr || duration < 0.8 || !chunks.length) { if (mr && duration >= 0.8) { MIC.bad = true; throw new Error('Die Aufnahme war leer, bitte nochmal versuchen'); } return null; }
      // Nur Stille aufgenommen? Dann hängt das Mikrofon → beim nächsten Mal frisch anfordern
      if (failed || (MIC.an && MIC.ctx?.state === 'running' && levels.length > 8 && Math.max(...levels) < 0.002)) { MIC.bad = true; if (failed) throw new Error('Die Aufnahme ist fehlgeschlagen, bitte nochmal versuchen'); }
      const blob = new Blob(chunks, { type: mr.mimeType || mime || 'audio/webm' });
      const n = 40, peaks = [];
      for (let i = 0; i < n; i++) {
        const sl = levels.slice(Math.floor((i * levels.length) / n), Math.floor(((i + 1) * levels.length) / n));
        peaks.push(sl.length ? Math.max(...sl) : 0);
      }
      const mx = Math.max(0.05, ...peaks);
      return { blob, duration: Math.round(duration * 10) / 10, peaks: peaks.map((v) => +(v / mx).toFixed(2)), mime: blob.type };
    },
    cancel() { cancelled = true; try { if (mr && mr.state !== 'inactive') mr.stop(); } catch { /* egal */ } cleanup(); },
  };
}

/** Sprachnachricht speichern und im Privatchat senden */
async function sendVoiceDm(to, r, extra = {}) {
  const data = await blobToDataURL(r.blob);
  if (data.length > 950_000) throw new Error('Die Aufnahme ist zu lang – bitte kürzer aufnehmen');
  const audioId = newId();
  audioCache.set(audioId, data);
  await Promise.race([
    store.add('audio', { id: audioId, data, mime: r.mime, duration: r.duration, author: state.me, createdAt: Date.now() }),
    new Promise((res) => setTimeout(res, 4000)),
  ]);
  sendDm(to, { voice: { audioId, duration: r.duration, peaks: r.peaks, mime: r.mime, heard: [] }, ...extra });
}

/** Mikrofon-Knopf im Chat: Antippen → Aufnahmefenster, Gedrückthalten → direkt aufnehmen */
function attachHoldToRecord({ form, mic, to, onTap, getExtra, onSent }) {
  const bar = document.createElement('div');
  bar.className = 'dm-rec'; bar.hidden = true;
  bar.innerHTML = `<button type="button" class="icon-btn dmr-del" aria-label="Aufnahme verwerfen" hidden>${I.trash}</button>
    <span class="dmr-dot" aria-hidden="true"></span><span class="dmr-time">0:00</span>
    <span class="dmr-hint">‹ Abbrechen</span>`;
  const lock = document.createElement('div');
  lock.className = 'dm-lock'; lock.hidden = true;
  lock.innerHTML = '<span class="lk-ico">🔒</span><span class="lk-arrow">⌃</span>';
  form.append(bar, lock);
  const timeEl = $('.dmr-time', bar), hintEl = $('.dmr-hint', bar), delBtn = $('.dmr-del', bar);
  let st = 'idle', rec = null, holdTimer = 0, sx = 0, sy = 0, lx = 0, pid = null, busy = false, lockUpAt = 0, moveRaf = 0;
  const micIcon = mic.innerHTML;
  const ui = (on) => {
    bar.hidden = !on; lock.hidden = !on || st === 'locked';
    form.classList.toggle('recording', on);
    form.classList.toggle('rec-locked', on && st === 'locked');
    delBtn.hidden = st !== 'locked';
    hintEl.textContent = st === 'locked' ? 'Freihändig' : st === 'starting' ? 'Mikro startet …' : '‹ Abbrechen';
    form.classList.toggle('mic-wait', on && st === 'starting');
    mic.innerHTML = on && st === 'locked' ? I.send : micIcon;
    mic.setAttribute('aria-label', on && st === 'locked' ? 'Sprachnachricht senden' : 'Sprachnachricht aufnehmen');
    // Wichtig: ausstehende Zieh-Animation verwerfen, sonst steht der Knopf bei der nächsten Aufnahme noch verschoben da
    if (!on) { cancelAnimationFrame(moveRaf); moveRaf = 0; mic.style.removeProperty('--rx'); lock.style.removeProperty('--ly'); bar.style.removeProperty('--cp'); timeEl.textContent = '0:00'; }
  };
  const reset = () => { clearTimeout(holdTimer); st = 'idle'; rec = null; pid = null; ui(false); };
  const cancel = (msg) => { rec?.cancel(); reset(); haptic(10); if (msg) toast(msg); };
  const finish = async () => {
    if (!rec || busy) return;
    const r0 = rec; st = 'sending'; busy = true;
    try {
      const r = await r0.stop();
      reset();
      if (!r) { toast('Zu kurz – halte den Knopf etwas länger gedrückt 🎤'); return; }
      await sendVoiceDm(to, r, getExtra?.() || {});
      onSent?.();
    } catch (e) { console.error(e); reset(); toast(`⚠️ ${e.message || 'Konnte die Sprachnachricht nicht speichern'}`, 4500); }
    finally { busy = false; }
  };
  const begin = async () => {
    st = 'starting';
    rec = createVoiceRecorder({
      onTick: (sec) => { timeEl.textContent = fmtDur(sec); },
      onAutoStop: () => finish(),
    });
    ui(true);
    haptic(15);
    const r0 = rec;
    const ok = await r0.start();
    if (rec !== r0) { if (ok) r0.cancel(); return; } // inzwischen abgebrochen
    if (!ok) { reset(); return; }
    if (st === 'starting') { st = 'hold'; ui(true); haptic(12); }
    else if (st === 'released') { // schon losgelassen, bevor das Mikrofon bereit war (z. B. Erlaubnis-Abfrage)
      rec.cancel(); reset(); toast('Halte den Mikrofon-Knopf gedrückt, solange du sprichst 🎤', 3500);
    }
  };
  mic.addEventListener('contextmenu', (e) => e.preventDefault());
  mic.addEventListener('pointerdown', (e) => {
    if (busy || (e.pointerType === 'mouse' && e.button !== 0)) return;
    if (st === 'locked') return; // eingerastet: Klick sendet (siehe click)
    e.preventDefault();
    sx = lx = e.clientX; sy = e.clientY; pid = e.pointerId;
    cancelAnimationFrame(moveRaf); moveRaf = 0; mic.style.removeProperty('--rx'); lock.style.removeProperty('--ly'); bar.style.removeProperty('--cp');
    try { mic.setPointerCapture(e.pointerId); } catch { /* egal */ }
    clearTimeout(holdTimer);
    st = 'arming';
    getMic().then(() => { if (st === 'arming' || st === 'idle') pauseMic(); }).catch(() => {}); // vorwärmen – ohne Nachfrage beim nächsten Mal
    holdTimer = setTimeout(() => { if (st === 'arming') begin(); }, 180);
  });
  mic.addEventListener('pointermove', (e) => {
    if (e.pointerId !== pid || !['hold', 'starting'].includes(st)) return;
    // Ausreißer (Sprung um viele Pixel in einem Schritt) ignorieren – kommt auf Handys gelegentlich vor
    if (Math.abs(e.clientX - lx) > 120) return;
    lx = e.clientX;
    const dy = e.clientY - sy, raw = e.clientX - sx;
    const dx = raw > -10 ? 0 : raw + 10; // kleines Wackeln des Daumens verschiebt nichts
    const rx = Math.max(-110, Math.min(0, dx)), ly = Math.max(-60, Math.min(0, dy));
    if (!moveRaf) moveRaf = requestAnimationFrame(() => {
      moveRaf = 0;
      if (!['hold', 'starting'].includes(st)) return;
      mic.style.setProperty('--rx', `${rx}px`); lock.style.setProperty('--ly', `${ly}px`); bar.style.setProperty('--cp', (-rx / 110).toFixed(2));
    });
    if (dy < -70 && st === 'hold') { st = 'locked'; haptic(20); ui(true); return; }
    if (dx < -110) cancel('Aufnahme verworfen');
  });
  const up = (e) => {
    if (e.pointerId !== pid) return;
    clearTimeout(holdTimer);
    if (st === 'arming') { st = 'idle'; pid = null; onTap(); return; }
    if (st === 'starting') { st = 'released'; pid = null; return; }
    if (st === 'hold') finish();
    else if (st === 'locked') lockUpAt = Date.now(); // Loslassen nach dem Einrasten ist kein „Senden“
    pid = null;
  };
  mic.addEventListener('pointerup', up);
  // Berührung „verloren“ (iOS/Android brechen das manchmal ohne pointerup ab) → wie Loslassen behandeln,
  // sonst läuft die Aufnahme endlos weiter und der Knopf reagiert nicht mehr
  mic.addEventListener('lostpointercapture', (e) => { if (e.pointerId === pid && ['arming', 'hold', 'starting'].includes(st)) up(e); });
  // App in den Hintergrund (Anruf, App-Wechsel) → Aufnahme sauber beenden statt hängen zu lassen
  const onHide = () => {
    if (!document.hidden || st === 'idle' || st === 'sending') return;
    clearTimeout(holdTimer);
    if (st === 'arming') { st = 'idle'; pid = null; return; }
    cancel('Aufnahme unterbrochen');
  };
  document.addEventListener('visibilitychange', onHide);
  // Notbremse: steckt die Steuerung in einem Zwischenzustand fest, wieder freigeben
  const guard = setInterval(() => {
    if (!form.isConnected) { clearInterval(guard); document.removeEventListener('visibilitychange', onHide); if (st !== 'idle') rec?.cancel(); return; }
    if ((st === 'released' || st === 'arming') && pid == null) reset();
  }, 3000);
  mic.addEventListener('pointercancel', (e) => { if (e.pointerId !== pid) return; clearTimeout(holdTimer); if (st === 'arming') { st = 'idle'; return; } if (st === 'hold' || st === 'starting') cancel(); });
  mic.addEventListener('click', (e) => {
    e.preventDefault();
    if (Date.now() - lockUpAt < 400) return;
    if (st === 'locked') finish();
    else if (st === 'idle' && e.detail === 0) onTap(); // Tastatur (Enter/Leertaste)
  });
  delBtn.addEventListener('click', () => cancel('Aufnahme verworfen'));
  return { cancel: () => { if (st !== 'idle') cancel(); } };
}

function dmListSheet() {
  const html = () => {
    const others = membersSorted().filter((m) => m.id !== state.me);
    if (!others.length) return '<div class="empty"><div class="big">💬</div>Noch niemand außer dir im Haus.</div>';
    const last = (id) => dmWith(id).at(-1);
    others.sort((a, b) => (last(b.id)?.createdAt || 0) - (last(a.id)?.createdAt || 0));
    return `<div class="list card tight">${others.map((m) => {
      const l = last(m.id), n = dmUnread(m.id);
      return `<button class="list-item" data-dm="${m.id}">
        ${avatar(m.id, 44)}
        <div class="main"><div class="title">${nameHtml(m.id, dn(m.id))}${m.floor ? ` <span class="floor-tag">${esc(floorName(m.floor))}</span>` : ''}</div>
          <div class="sub ${n ? 'strong' : ''}">${l ? esc(dmPreview(l)) : 'Noch keine Nachrichten'}</div></div>
        <div class="dm-side">${l ? `<span class="small muted">${esc(shortTime(l.createdAt))}</span>` : ''}${n ? `<b class="badge">${n}</b>` : ''}</div>
      </button>`;
    }).join('')}</div>
    <p class="small muted center" style="margin:14px 8px 0">🔒 Privatnachrichten sehen nur die beiden Personen im Chat.</p>`;
  };
  openSheet({
    title: 'Nachrichten',
    html: `<div id="dml">${html()}</div>`,
    refresh: (api) => { $('#dml', api.el).innerHTML = html(); },
    onMount: (api) => {
      api.body.addEventListener('click', (e) => { const b = e.target.closest('[data-dm]'); if (b) chatSheet(b.dataset.dm); });
    },
  });
}
// Früher gemerkte angepinnte Chats aufräumen (Funktion wurde entfernt)
try { Object.keys(localStorage).filter((k) => /^vt\.dmPin(_|$)/.test(k)).forEach((k) => localStorage.removeItem(k)); } catch { /* egal */ }


/* ═══════════════════════════════════════════════════════════════════════════
   Wünsche & Anregungen (Bugs melden, neue Funktionen wünschen)
   Eintrag: { kind: 'bug'|'wish', title, text, author, createdAt, votes: [ids], status: 'open'|'doing'|'done' }
   ═══════════════════════════════════════════════════════════════════════════ */
const FB_KIND = { bug: ['🐞', 'Bug'], wish: ['💡', 'Wunsch'] };
/** Wer bekommt Wünsche & Bug-Meldungen? Einstellbar unter „Haus“, sonst Nico bzw. die erste Person im Haus */
function fbOwner() {
  const set = state.house?.feedbackTo;
  if (set && member(set)) return set;
  return (state.members.find((m) => /^nico\b/i.test(String(m.name || '').trim())) || membersSorted()[0])?.id || null;
}
const FB_STATUS = { open: ['Offen', ''], doing: ['In Arbeit', 'blue'], done: ['Erledigt', 'green'] };
// Jede:r sieht nur die eigenen Meldungen – nur die zuständige Person (Standard: Nico) sieht alle
const fbIsOwner = () => fbOwner() === state.me;
/** Einstellung „Meldungen werden zugestellt an“ – nur für Nico sichtbar */
/** Wer verwaltet das Haus? Fest: Nico (bzw. die erste Person im Haus) */
/** Gründer-Abzeichen: Nico hat die App gegründet */
const isFounder = (id) => !!id && id === houseAdmin();
/** Name des Gründers in Gold (statt Krone) */
// Nur Buchstaben werden golden – Emojis bleiben bunt (goldener Text würde sie sonst verschlucken)
const EMOJI_RUN = /(\p{Extended_Pictographic}(?:\uFE0F|\u20E3|[\u{1F3FB}-\u{1F3FF}]|\u200D\p{Extended_Pictographic}\uFE0F?)*)/u;
const nameHtml = (id, label) => {
  if (!isFounder(id)) return esc(label);
  const parts = String(label).split(EMOJI_RUN).map((x, i) => (i % 2 ? esc(x) : x ? `<span class="founder-name">${esc(x)}</span>` : '')).join('');
  return `<span class="founder-wrap" title="Gründer der App">${parts}</span>`;
};
const founderBadge = (id, small = false) => (isFounder(id) ? `<span class="founder-badge ${small ? 'sm' : ''}" title="Gründer der App">👑${small ? '' : ' Gründer'}</span>` : '');

/** Jemanden anstupsen → Mitteilung an diese Person (höchstens einmal pro Minute je Person) */
function poke(id) {
  if (!id || id === state.me || !member(id)) return;
  const key = `poke-${id}`, last = LS.get(key, 0);
  if (Date.now() - last < 60000) return toast(`⏳ Du hast ${dn(id)} gerade erst angestupst`);
  LS.set(key, Date.now());
  haptic([10, 40, 10]);
  emit('poke', { title: `👋 ${myName()} hat dich angestupst`, body: 'Tippe hier, um zu antworten', to: [id], tab: `dm:${state.me}`, tag: `poke-${state.me}` });
  toast(`👋 Du hast ${dn(id)} angestupst`);
}

function houseAdmin() {
  if (state.house?.admin && member(state.house.admin)) return state.house.admin;
  return (state.members.find((m) => /^nico\b/i.test(String(m.name || '').trim())) || membersSorted()[0])?.id || null;
}
function fbOwnerSettings() {
  if (houseAdmin() !== state.me) return '';
  return `      <h2 class="section-title">Wünsche & Bugs</h2>
      <div class="field" style="margin-bottom:6px"><label for="fb-owner">Meldungen werden zugestellt an</label>
        <select id="fb-owner">${membersSorted().map((m) => `<option value="${m.id}" ${m.id === fbOwner() ? 'selected' : ''}>${esc(m.emoji || '')} ${esc(dn(m.id))}${m.id === state.me ? ' (du)' : ''}</option>`).join('')}</select></div>
      <p class="small muted" style="margin:0 6px">Neue Bugs & Wünsche kommen bei dieser Person als Privatnachricht und Mitteilung an. Wer etwas gemeldet hat, erfährt, wenn sich der Status ändert.</p>`;
}
const fbVisible = () => (fbIsOwner() ? state.feedback : state.feedback.filter((f) => f.author === state.me));
const fbSorted = () => [...fbVisible()].sort((a, b) =>
  (a.status === 'done') - (b.status === 'done') || (b.createdAt || 0) - (a.createdAt || 0));
function fbRow(f, compact = false) {
  const [ico, label] = FB_KIND[f.kind] || FB_KIND.wish;
  const [stTxt, stCls] = FB_STATUS[f.status] || FB_STATUS.open;
  return `<div class="list-item fb-item ${f.status === 'done' ? 'done' : ''}">
    <span class="fb-ico ${f.kind}" title="${label}">${ico}</span>
    <button class="main" data-act="fb-open" data-id="${f.id}" style="text-align:left">
      <div class="title">${esc(f.title)}</div>
      <div class="sub"><span class="pill ${stCls}">${stTxt}</span><span>${fbIsOwner() && f.author !== state.me ? `${esc(nameOf(f.author))} · ` : ''}${relTime(f.createdAt)}</span></div>
      ${!compact && f.text ? `<div class="fb-text">${esc(f.text)}</div>` : ''}
    </button>
  </div>`;
}
function fbTile() {
  const mine = fbVisible();
  const open = mine.filter((f) => f.status !== 'done');
  const top = fbSorted().filter((f) => f.status !== 'done').slice(0, 3);
  const owner = fbOwner();
  return `<h2 class="section-title">Wünsche & Anregungen <button class="link" data-act="fb-list">${fbIsOwner() ? 'Alle' : 'Meine'}${mine.length ? ` (${mine.length})` : ''}</button></h2>
    <div class="card fb-card">
      <p class="small muted" style="margin:0 2px 10px">${fbIsOwner()
        ? 'Hier landen alle Bugs & Wünsche aus dem Haus – neue kommen bei dir auch als Privatnachricht an.'
        : `Etwas funktioniert nicht oder dir fehlt eine Funktion? Sag Bescheid. 🔒 Deine Meldungen siehst nur du${owner ? ` – und ${esc(dn(owner))} zum Bearbeiten` : ""}.`}</p>
      <div class="fb-actions">
        <button class="btn sm" data-act="fb-new" data-v="bug">🐞 Bug melden</button>
        <button class="btn sm" data-act="fb-new" data-v="wish">💡 Wunsch äußern</button>
      </div>
      ${top.length ? `<div class="list tight fb-list">${top.map((f) => fbRow(f, true)).join('')}</div>` : ''}
      ${open.length > 3 ? `<button class="link fb-more" data-act="fb-list">+ ${open.length - 3} weitere offene</button>` : ''}
    </div>`;
}
function fbVote(id) {
  const f = state.feedback.find((x) => x.id === id);
  if (!f) return;
  const on = (f.votes || []).includes(state.me);
  mutate('feedback', id, (x) => ({ ...x, votes: on ? (x.votes || []).filter((v) => v !== state.me) : [...new Set([...(x.votes || []), state.me])] }));
  haptic(8);
}
function fbSheet(kind = 'wish', id = null) {
  const f = id ? state.feedback.find((x) => x.id === id) : null;
  let k = f?.kind || kind;
  openSheet({
    title: f ? 'Eintrag bearbeiten' : 'Wünsche & Anregungen',
    html: `<form id="fbf">
      ${segmented([['bug', '🐞 Bug melden'], ['wish', '💡 Wunsch']], k, 'noop')}
      <div class="field"><label for="fb-title" id="fb-tl">${k === 'bug' ? 'Was funktioniert nicht?' : 'Was wünschst du dir?'}</label>
        <input id="fb-title" required maxlength="120" value="${esc(f?.title || '')}" placeholder="${k === 'bug' ? 'z. B. Sprachnachricht spielt nicht ab' : 'z. B. Einkaufsliste für alle'}" autofocus></div>
      <div class="field"><label for="fb-text">Details (optional)</label>
        <textarea id="fb-text" maxlength="2000" placeholder="${k === 'bug' ? 'Wo ist es passiert? Was hast du gemacht? Welches Gerät?' : 'Wie stellst du dir das vor?'}">${esc(f?.text || '')}</textarea></div>
      ${f && fbIsOwner() ? `<div class="field"><span class="label">Status</span>${segmented(Object.entries(FB_STATUS).map(([v, [l]]) => [v, l]), f.status || 'open', 'noop')}</div>` : ''}
      ${f && !fbIsOwner() ? `<p class="small" style="margin:0 4px 12px">Status: <span class="pill ${(FB_STATUS[f.status] || FB_STATUS.open)[1]}">${(FB_STATUS[f.status] || FB_STATUS.open)[0]}</span></p>` : ''}
      <div class="sheet-actions">
        ${f && f.author === state.me ? '<button type="button" class="btn danger" id="fb-del">Löschen</button>' : ''}
        <button class="btn primary" type="submit">${f ? 'Speichern' : 'Absenden'}</button>
      </div>
    </form>`,
    onMount: (api) => {
      const form = $('#fbf', api.el);
      const segs = $$('.seg', form);
      let status = f?.status || 'open';
      segs[0].addEventListener('click', (e) => {
        const b = e.target.closest('[data-v]'); if (!b) return;
        k = b.dataset.v;
        $('#fb-tl', form).textContent = k === 'bug' ? 'Was funktioniert nicht?' : 'Was wünschst du dir?';
        $('#fb-title', form).placeholder = k === 'bug' ? 'z. B. Sprachnachricht spielt nicht ab' : 'z. B. Einkaufsliste für alle';
        $('#fb-text', form).placeholder = k === 'bug' ? 'Wo ist es passiert? Was hast du gemacht? Welches Gerät?' : 'Wie stellst du dir das vor?';
      });
      segs[1]?.addEventListener('click', (e) => { const b = e.target.closest('[data-v]'); if (b) status = b.dataset.v; });
      form.onsubmit = (e) => {
        e.preventDefault();
        const title = $('#fb-title', form).value.trim();
        const text = $('#fb-text', form).value.trim();
        if (!title) return;
        if (f) {
          mutate('feedback', f.id, (x) => ({ ...x, kind: k, title, text, status, ...(status !== x.status ? { statusBy: state.me, statusAt: Date.now() } : {}) }));
          // Statusänderung → die meldende Person erfährt es
          if (status !== (f.status || 'open') && f.author !== state.me) {
            const st = { open: '↩️ wieder offen', doing: '🛠️ in Arbeit', done: '✅ erledigt' }[status];
            emit('feedback', { title: `${f.kind === 'bug' ? 'Dein Bug' : 'Dein Wunsch'} ist ${st}`, body: snippet(f.title, 140), to: [f.author], tab: 'home', tag: `fb-${f.id}` });
          }
        } else {
          const fid = addDoc('feedback', { kind: k, title, text, author: state.me, createdAt: Date.now(), votes: [state.me], status: 'open' });
          const owner = fbOwner();
          if (owner && owner !== state.me) {
            sendDm(owner, { feedbackId: fid }, { push: false });
            emit('feedback', { title: `${k === 'bug' ? '🐞 Bug gemeldet' : '💡 Neuer Wunsch'} von ${myName()}`, body: snippet(title + (text ? ` – ${text}` : ''), 160), to: [owner], tab: `dm:${state.me}`, tag: `fb-${fid}` });
          }
        }
        haptic(10);
        toast(f ? 'Gespeichert' : k === 'bug' ? '🐞 Danke fürs Melden!' : '💡 Danke für deinen Wunsch!');
        api.close();
      };
      $('#fb-del', form)?.addEventListener('click', async () => {
        if (await confirmSheet(`„${f.title}“ löschen?`)) { removeDoc('feedback', f.id); api.close(); }
      });
    },
  });
}
function fbListSheet() {
  let filter = 'all';
  const html = () => {
    const list = fbSorted().filter((f) => filter === 'all' || f.kind === filter);
    return `${segmented([['all', 'Alle'], ['bug', '🐞 Bugs'], ['wish', '💡 Wünsche']], filter, 'noop')}
      <div class="row" style="gap:8px;margin:12px 0">
        <button class="btn sm block" data-act="fb-new" data-v="bug">🐞 Bug melden</button>
        <button class="btn sm block" data-act="fb-new" data-v="wish">💡 Wunsch äußern</button>
      </div>
      ${list.length ? `<div class="list card tight fb-list">${showPart(`fb-${filter}`, list, 15).map((f) => fbRow(f)).join('')}</div>${moreLess(`fb-${filter}`, list.length, 15)}`
        : `<div class="empty"><div class="big">💬</div>${fbIsOwner() ? 'Noch keine Meldungen.' : 'Du hast noch nichts gemeldet.'}</div>`}
      <p class="small muted center" style="margin:12px 6px 0">${fbIsOwner() ? 'Tippe auf einen Eintrag, um den Status zu ändern – die meldende Person bekommt Bescheid.' : '🔒 Nur du siehst deine Meldungen. Du bekommst Bescheid, sobald sich der Status ändert.'}</p>`;
  };
  openSheet({
    title: fbIsOwner() ? 'Alle Meldungen' : 'Meine Meldungen',
    html: `<div id="fbl">${html()}</div>`,
    refresh: (api) => { $('#fbl', api.el).innerHTML = html(); settleSegs(api.el); },
    onMount: (api) => {
      api.body.addEventListener('click', (e) => {
        const b = e.target.closest('.seg [data-v]');
        if (b && b.closest('#fbl')) { filter = b.dataset.v; setTimeout(() => api.refresh(api), 200); }
      });
    },
  });
}

/* ═══════════════════════════════════════════════════════════════════════════
   Sheets: Aufgaben
   ═══════════════════════════════════════════════════════════════════════════ */
function memberOptions(selected, allLabel = '👥 Alle') {
  return `<option value="">${allLabel}</option>${membersSorted().map((m) => `<option value="${m.id}" ${m.id === selected ? 'selected' : ''}>${esc(m.emoji || '')} ${esc(dn(m.id))}${m.id === state.me ? ' (du)' : ''}</option>`).join('')}`;
}

function taskSheet(id, preset = {}) {
  const t = id ? state.tasks.find((x) => x.id === id) : null;
  const pre = preset.assignee ?? (state.taskPerson && !['all', 'mine', 'none'].includes(state.taskPerson) ? state.taskPerson : (state.taskPerson === 'mine' ? state.me : ''));
  const v = t || { title: '', notes: '', assignee: pre, due: '', repeat: 'none', rotate: false, important: false };
  openSheet({
    title: t ? 'Aufgabe bearbeiten' : preset.title || 'Neue Aufgabe',
    html: `<form id="f">
      ${t && isPartTask(t) && !t.done ? partPanel(t) : ''}
      <div class="field"><label for="t-title">Was ist zu tun?</label><input id="t-title" required maxlength="140" placeholder="z. B. Treppenhaus putzen" value="${esc(v.title)}" autofocus></div>
      <div class="field"><label for="t-notes">Notizen</label><textarea id="t-notes" maxlength="1000" placeholder="Details (optional)">${esc(v.notes)}</textarea></div>
      <div class="grid-2 who-due">
        <div class="field"><label for="t-who">Zuständig</label><select id="t-who">${memberOptions(v.assignee)}</select></div>
        <div class="field"><label for="t-due">Fällig am</label><input id="t-due" type="date" value="${esc(v.due || '')}"></div>
      </div>
      <div class="field" id="ev-wrap" ${v.assignee ? 'hidden' : ''}><span class="label">Wie wird es erledigt?</span>
        ${segmented([['parts', '👥 Alle ihren Teil'], ['one', '🙋 Eine:r für alle']], v.everyone === false ? 'one' : 'parts', 'noop')}
        <p class="small muted ev-hint" style="margin:6px 4px 0">${v.everyone === false ? 'Erledigt, sobald eine Person sie abhakt (wer gerade Zeit hat).' : 'Erledigt erst, wenn alle im Haus ihren Teil abgehakt haben, z. B. Haus wischen.'}</p></div>
      <div class="field"><label for="t-rep">Wiederholen</label><select id="t-rep">${Object.entries(REPEAT).map(([k, l]) => `<option value="${k}" ${v.repeat === k ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
      <div id="rot-wrap" ${v.repeat === 'none' ? 'hidden' : ''}>${toggle('t-rot', '🔄 Reihum weitergeben (nach jedem Erledigen ist die nächste Person dran)', v.rotate)}</div>
      ${toggle('t-imp', '⭐ Wichtig', v.important)}
      <div id="priv-wrap" ${v.assignee && v.assignee !== state.me ? '' : 'hidden'}>${toggle('t-priv', '🔒 Privat – nur ihr beide seht diese Aufgabe', t ? !!t.private : !!preset.private)}</div>
      ${t?.history?.length ? `<div class="label" style="margin:14px 0 6px">Zuletzt erledigt</div><div class="small muted">${t.history.slice(0, 5).map((h) => `${esc(nameOf(h.by))} · ${relTime(h.at)}`).join('<br>')}</div>` : ''}
      ${t ? `<p class="small muted" style="margin-top:10px">Erstellt von ${esc(nameOf(t.createdBy))} · ${relTime(t.createdAt)}</p>` : ''}
      ${t && nudgeTargets(t).length ? `<div class="nudge-box"><button type="button" class="btn block" id="t-nudge">🔔 ${esc(nudgeNames(nudgeTargets(t)))} erinnern</button>
        ${t.nudge?.at ? `<p class="small muted">Zuletzt erinnert von ${t.nudge.by === state.me ? 'dir' : esc(nameOf(t.nudge.by))} · ${relTime(t.nudge.at)}</p>` : ''}</div>` : ''}
      <div class="sheet-actions">
        ${t ? `<button type="button" class="btn danger" id="del">Löschen</button>` : ''}
        <button class="btn primary" type="submit">${t ? 'Speichern' : 'Hinzufügen'}</button>
      </div>
    </form>`,
    onMount: (api) => {
      const f = $('#f', api.el);
      $('#t-nudge', api.el)?.addEventListener('click', () => {
        nudgeTask(t.id);
        const n = state.tasks.find((x) => x.id === t.id)?.nudge, box = $('.nudge-box', api.el);
        if (!n || !box) return;
        let info = $('p', box); if (!info) { info = document.createElement('p'); info.className = 'small muted'; box.appendChild(info); }
        info.textContent = `Zuletzt erinnert von ${n.by === state.me ? 'dir' : nameOf(n.by)} · ${relTime(n.at)}`;
      });
      let everyone = v.everyone !== false;
      $('#t-who', f).addEventListener('change', (e) => { $('#priv-wrap', f).hidden = !e.target.value || e.target.value === state.me; $('#ev-wrap', f).hidden = !!e.target.value; });
      $('#ev-wrap', f).addEventListener('click', (e) => {
        const b = e.target.closest('.seg [data-v]');
        if (!b) return;
        e.preventDefault(); // Knopf im Formular – darf es nicht abschicken
        everyone = b.dataset.v === 'parts';
        $('.ev-hint', f).textContent = everyone ? 'Erledigt erst, wenn alle im Haus ihren Teil abgehakt haben, z. B. Haus wischen.' : 'Erledigt, sobald eine Person sie abhakt (wer gerade Zeit hat).';
      });
      $('#t-rep', f).onchange = (e) => { $('#rot-wrap', f).hidden = e.target.value === 'none'; };
      f.onsubmit = (e) => {
        e.preventDefault();
        const data = {
          title: $('#t-title', f).value.trim(),
          notes: $('#t-notes', f).value.trim(),
          assignee: $('#t-who', f).value || null,
          due: $('#t-due', f).value || null,
          repeat: $('#t-rep', f).value,
          rotate: $('#t-rep', f).value !== 'none' && $('#t-rot', f).checked,
          important: $('#t-imp', f).checked,
          private: !!($('#t-who', f).value && $('#t-who', f).value !== state.me && $('#t-priv', f).checked),
          everyone: $('#t-who', f).value ? null : everyone,
        };
        if (!data.title) return;
        if (data.repeat !== 'none' && !data.due) data.due = today();
        const dueTxt = data.due ? ` · fällig ${fmtDay(data.due)}` : '';
        const assigned = data.assignee && data.assignee !== state.me && (!t || t.assignee !== data.assignee) ? data.assignee : null;
        if (assigned) emit('task_assigned', { title: `📋 ${myName()} hat dir eine Aufgabe zugeteilt`, body: `${data.title}${dueTxt}`, to: [assigned], tab: 'tasks', tag: `assign-${newId()}` });
        // Datum von Hand geändert → gemerkten Monatstag (für „monatlich“) neu bestimmen
        if (t) mutate('tasks', t.id, (cur) => ({ ...cur, ...data, ...(cur.due !== data.due ? { monthDay: null } : {}) }));
        else {
          const nid = addDoc('tasks', { ...data, done: false, createdBy: state.me, createdAt: Date.now() });
          preset.onCreate?.(nid, data);
          const forWho = data.assignee ? (data.assignee === state.me ? ` (für ${myName()})` : ` · für ${member(data.assignee)?.name || '?'}`) : ' · für alle';
          const others = data.private ? [] : memberIds().filter((x) => x !== state.me && x !== assigned);
          if (others.length) emit('task_new', { title: `📝 Neue Aufgabe von ${myName()}`, body: `${data.title}${forWho}${dueTxt}`, to: others, tab: 'tasks' });
        }
        haptic(10);
        toast(t ? 'Gespeichert' : '✓ Aufgabe angelegt');
        api.close();
      };
      $('#del', f)?.addEventListener('click', async () => {
        if (await confirmSheet(`„${t.title}“ wirklich löschen?`)) { removeDoc('tasks', t.id); api.close(); }
      });
    },
  });
}

/* ═══════════════════════════════════════════════════════════════════════════
   Sheets: Müll
   ═══════════════════════════════════════════════════════════════════════════ */
function binSheet(id, preset = {}) {
  const b = id ? state.trash.find((x) => x.id === id) : null;
  const v = b || { name: '', color: '#6b7280', mode: 'interval', start: preset.start || today(), interval: 2, dates: preset.start ? [preset.start] : [], rotation: [] };
  // Alte, automatisch erzeugte Reihenfolgen zählen nicht – nur bewusst festgelegte
  let rotation = v.rotationSet ? [...(v.rotation || [])].filter(member) : [];
  let dates = [...(v.dates || [])].sort();
  let color = v.color;
  let forMembers = [...(v.members || [])].filter(member);

  const rotHtml = () => {
    const rest = membersSorted().filter((m) => !rotation.includes(m.id));
    return `${rotation.length ? rotation.map((id, i) => `<div class="list-item" style="padding:8px 4px;min-height:0">
        <span class="pill">${i + 1}</span>${avatar(id, 28)}<div class="main title">${nameHtml(id, dn(id))}</div>
        <button type="button" class="icon-btn" data-rot-up="${i}" aria-label="Nach oben" ${i ? '' : 'disabled style="opacity:.3"'}>↑</button>
        <button type="button" class="icon-btn" data-rot-del="${i}" aria-label="Entfernen">${I.close}</button></div>`).join('')
      : '<p class="small muted" style="margin:4px">Keine feste Reihenfolge – die Tonne ist für alle, alle werden erinnert.</p>'}
      ${rest.length ? `<div class="row wrap" style="margin-top:8px">${rest.map((m) => `<button type="button" class="chip chip-glass" data-rot-add="${m.id}">${avatar(m.id, 22)}+ ${esc(m.name)}</button>`).join('')}</div>` : ''}`;
  };
  const datesHtml = () => {
    const fut = dates.filter((d) => d >= addDays(today(), -14));
    return `${fut.length ? `<div class="row wrap">${fut.map((d) => `<span class="pill" style="padding:6px 10px;font-size:13px">${fmt(d, { day: 'numeric', month: 'short', year: '2-digit' })} <button type="button" data-date-del="${d}" aria-label="Entfernen" style="margin-left:2px">✕</button></span>`).join('')}</div>` : '<p class="small muted">Noch keine Termine.</p>'}
      ${dates.length > fut.length ? `<p class="small muted">+ ${dates.length - fut.length} vergangene</p>` : ''}`;
  };

  openSheet({
    title: b ? 'Tonne bearbeiten' : 'Neue Tonne',
    html: `<form id="f">
      ${b ? '' : `<div class="row wrap" style="gap:6px;margin-bottom:12px">${BIN_PRESETS.map(([n, c]) => `<button type="button" class="chip chip-glass no-av" data-preset="${esc(n)}" data-pc="${c}"><span class="dot-c" style="--c:${c}"></span>${esc(n)}</button>`).join('')}</div>`}
      <div class="field"><label for="b-name">Name</label><input id="b-name" required maxlength="40" placeholder="z. B. Biotonne" value="${esc(v.name)}" autofocus></div>
      <div class="field"><span class="label">Farbe</span><div class="swatches" id="sw">${BIN_COLORS.map(([n, c]) => `<button type="button" class="swatch ${c === color ? 'on' : ''}" style="--c:${c}" data-c="${c}" aria-label="${n}"></button>`).join('')}</div></div>
      <div class="field"><span class="label">Gilt für (bekommt Erinnerungen)</span><div class="for-wrap">${forPicker(forMembers)}</div></div>
      <div class="field"><span class="label">Abholrhythmus</span>${segmented([['interval', 'Regelmäßig'], ['dates', 'Einzeltermine']], v.mode, 'noop')}</div>
      <div id="m-interval" ${v.mode === 'dates' ? 'hidden' : ''}>
        <div class="grid-2">
          <div class="field"><label for="b-start">Nächster/erster Termin</label><input id="b-start" type="date" value="${esc(v.start || today())}"></div>
          <div class="field"><label for="b-int">Alle …</label><select id="b-int">${[1, 2, 3, 4, 6, 8].map((n) => `<option value="${n}" ${+v.interval === n ? 'selected' : ''}>${n === 1 ? 'jede Woche' : `${n} Wochen`}</option>`).join('')}</select></div>
        </div>
      </div>
      <div id="m-dates" ${v.mode === 'dates' ? '' : 'hidden'}>
        <div class="row" style="margin-bottom:10px"><input id="b-newdate" class="input" type="date" style="flex:1"><button type="button" class="btn" id="add-date">${I.plus}</button></div>
        <div id="dates">${datesHtml()}</div>
        <p class="small muted" style="margin-top:8px">Tipp: Viele Städte bieten den Abfuhrkalender als .ics-Datei an – den kannst du unter „Kalender importieren“ einlesen.</p>
      </div>
      <div class="field" style="margin-top:14px"><span class="label">Feste Reihenfolge (optional) – wer stellt reihum raus?</span><div id="rot">${rotHtml()}</div></div>
      <div class="sheet-actions">
        ${b ? `<button type="button" class="btn danger" id="del">Löschen</button>` : ''}
        <button class="btn primary" type="submit">${b ? 'Speichern' : 'Hinzufügen'}</button>
      </div>
    </form>`,
    onMount: (api) => {
      const f = $('#f', api.el);
      let mode = v.mode || 'interval';
      bindForPicker(f, () => forMembers, (x) => { forMembers = x; });
      f.addEventListener('click', (e) => {
        const pre = e.target.closest('[data-preset]');
        if (pre) {
          $('#b-name', f).value = pre.dataset.preset;
          color = pre.dataset.pc;
          $$('.swatch', f).forEach((x) => x.classList.toggle('on', x.dataset.c === color));
          $$('[data-preset]', f).forEach((x) => x.classList.toggle('on', x === pre));
          return;
        }
        const sw = e.target.closest('[data-c]');
        if (sw) { color = sw.dataset.c; $$('.swatch', f).forEach((x) => x.classList.toggle('on', x === sw)); }
        const seg = e.target.closest('.seg button');
        if (seg) {
          e.stopPropagation();
          mode = seg.dataset.v;
          const s = seg.parentElement;
          s.style.setProperty('--i', mode === 'interval' ? 0 : 1);
          $$('button', s).forEach((x) => x.classList.toggle('on', x === seg));
          $('#m-interval', f).hidden = mode !== 'interval';
          $('#m-dates', f).hidden = mode !== 'dates';
        }
        const up = e.target.closest('[data-rot-up]');
        if (up) { const i = +up.dataset.rotUp; [rotation[i - 1], rotation[i]] = [rotation[i], rotation[i - 1]]; $('#rot', f).innerHTML = rotHtml(); }
        const del = e.target.closest('[data-rot-del]');
        if (del) { rotation.splice(+del.dataset.rotDel, 1); $('#rot', f).innerHTML = rotHtml(); }
        const add = e.target.closest('[data-rot-add]');
        if (add) { rotation.push(add.dataset.rotAdd); $('#rot', f).innerHTML = rotHtml(); }
        const dd = e.target.closest('[data-date-del]');
        if (dd) { dates = dates.filter((d) => d !== dd.dataset.dateDel); $('#dates', f).innerHTML = datesHtml(); }
      });
      $('#add-date', f).onclick = () => {
        const d = $('#b-newdate', f).value;
        if (d && !dates.includes(d)) { dates = [...dates, d].sort(); $('#dates', f).innerHTML = datesHtml(); }
      };
      f.onsubmit = (e) => {
        e.preventDefault();
        const data = {
          name: $('#b-name', f).value.trim(), color, mode,
          start: $('#b-start', f).value || today(), interval: +$('#b-int', f).value,
          dates, rotation, rotationSet: rotation.length > 0, members: forMembers,
        };
        if (!data.name) return;
        if (b) mutate('trash', b.id, (cur) => ({ ...cur, ...data }));
        else addDoc('trash', { ...data, done: {}, createdAt: Date.now() });
        toast(b ? 'Gespeichert' : '✓ Tonne angelegt');
        api.close();
      };
      $('#del', f)?.addEventListener('click', async () => {
        if (await confirmSheet(`„${b.name}“ mit allen Terminen löschen?`)) { removeDoc('trash', b.id); api.close(); }
      });
    },
  });
}

/** Auswahl „Gilt für“: leere Liste = ganzes Haus */
function forPicker(sel) {
  const all = !sel.length;
  return `<div class="row wrap">
    <button type="button" class="chip chip-glass no-av ${all ? 'on' : ''}" data-for="">🏠 Ganzes Haus</button>
    ${membersSorted().map((m) => `<button type="button" class="chip chip-glass ${sel.includes(m.id) ? 'on' : ''}" data-for="${m.id}">${avatar(m.id, 22)}${esc(m.id === state.me ? `${m.name} (ich)` : m.name)}</button>`).join('')}
  </div>`;
}
function bindForPicker(root, get, set) {
  root.addEventListener('click', (e) => {
    const b = e.target.closest('[data-for]');
    if (!b) return;
    const id = b.dataset.for;
    let sel = get();
    if (!id) sel = [];
    else sel = sel.includes(id) ? sel.filter((x) => x !== id) : [...sel, id];
    set(sel);
    b.closest('.for-wrap').innerHTML = forPicker(sel);
  });
}

function guessBin(summary) {
  const s = summary.toLowerCase();
  if (/bio|kompost|grün(?!.*glas)/.test(s)) return { name: 'Biotonne', color: '#8b5a2b' };
  if (/papier|pappe|karton|ppk|blau/.test(s)) return { name: 'Papier', color: '#2fa84f' };
  if (/gelb|wertstoff|verpack|leichtverp|plastik/.test(s)) return { name: 'Gelber Sack', color: '#eab308' };
  if (/glas/.test(s)) return { name: 'Glas', color: '#14b8a6' };
  if (/sperr/.test(s)) return { name: 'Sperrmüll', color: '#e5484d' };
  if (/schadstoff|problem/.test(s)) return { name: 'Schadstoffe', color: '#f08c2e' };
  if (/rest|grau|schwarz|haus/.test(s)) return { name: 'Restmüll', color: '#6b7280' };
  return { name: summary.replace(/abfuhr|leerung|abholung/gi, '').trim().slice(0, 40) || summary, color: '#8e5cf7' };
}

function icsImport() {
  const inp = document.createElement('input');
  inp.type = 'file';
  inp.accept = '.ics,text/calendar';
  inp.onchange = async () => {
    const file = inp.files[0];
    if (!file) return;
    const events = parseICS(await file.text());
    if (!events.length) return toast('Keine Termine in der Datei gefunden');
    const groups = {};
    for (const e of events) {
      const g = guessBin(e.summary);
      (groups[g.name] ||= { ...g, dates: new Set() }).dates.add(e.date);
    }
    const entries = Object.values(groups);
    let forMembers = [state.me];
    const sameSet = (a, b) => a.length === b.length && a.every((x) => b.includes(x));
    openSheet({
      title: 'Abfallkalender hochladen',
      html: `<p class="muted" style="margin-top:0">${plural(events.length, 'Termin', 'Termine')} in <b>${esc(file.name)}</b> gefunden.</p>
        <div class="field"><span class="label">Für wen gilt dieser Kalender?</span><div class="for-wrap">${forPicker(forMembers)}</div>
          <p class="small muted" style="margin:2px 4px 0">Nur die ausgewählten Personen sehen die Tonnen unter „Für mich“ und bekommen Erinnerungen.</p></div>
        <div class="list card tight" style="margin-bottom:14px">${entries.map((g) => `<div class="list-item">${binIcon(g)}<div class="main"><div class="title">${esc(g.name)}</div><div class="sub">${g.dates.size} Termine · ab ${esc(fmtDay([...g.dates].sort().find((d) => d >= today()) || [...g.dates].sort().at(-1)))}</div></div></div>`).join('')}</div>
        <div class="sheet-actions"><button class="btn" data-close>Abbrechen</button><button class="btn primary" id="go">Importieren</button></div>`,
      onMount: (api) => {
        bindForPicker(api.body, () => forMembers, (x) => { forMembers = x; });
        $('#go', api.el).onclick = () => {
          for (const g of entries) {
            // Gleiche Tonne für denselben Personenkreis → Termine ergänzen, sonst neue Tonne
            const ex = state.trash.find((b) => b.name.toLowerCase() === g.name.toLowerCase() && sameSet(b.members || [], forMembers));
            const meta = { importedBy: state.me, importedAt: Date.now(), source: file.name };
            if (ex) mutate('trash', ex.id, (b) => ({ ...b, ...meta, mode: 'dates', dates: [...new Set([...(b.dates || []), ...g.dates])].sort() }));
            else addDoc('trash', { name: g.name, color: g.color, mode: 'dates', dates: [...g.dates].sort(), start: today(), interval: 2, rotation: [], rotationSet: false, members: forMembers, done: {}, createdAt: Date.now(), ...meta });
          }
          toast('✓ Abfallkalender importiert');
          api.close();
        };
      },
    });
  };
  inp.click();
}

function icsExport() {
  const evs = pickups(today(), addDays(today(), 365)).map((p) => ({
    uid: `${p.bin.id}-${p.date}`,
    title: `🗑️ ${p.bin.name}${p.who ? ` (${dn(p.who)} ist dran)` : ''}`,
    date: p.date,
    desc: 'Am Vorabend rausstellen. – Vermietertagebuch',
    alarm: '-PT6H', // ganztägig → Erinnerung am Vortag um 18 Uhr
  }));
  download('muellabfuhr.ics', buildICS(evs, `Müllabfuhr – ${state.house?.name || 'Haus'}`), 'text/calendar');
  toast('📅 Kalenderdatei erstellt – öffnen zum Hinzufügen');
}

/* ═══════════════════════════════════════════════════════════════════════════
   Sheets: Social Hub
   ═══════════════════════════════════════════════════════════════════════════ */
function composeSheet(type = 'post', existing = null, preset = {}) {
  const p = existing;
  const pickPhotos = type === 'photo';
  if (pickPhotos) type = 'post';
  let kind = p?.type || type;
  // Anhänge: bereits gespeicherte ({existing, meta}) und neu ausgewählte (prepareFile-Ergebnis)
  let attachments = (p?.media || []).map((meta) => ({ existing: true, kind: meta.kind, meta }));
  let processing = 0;
  let opts = p?.poll?.options?.map((o) => o.text) || ['', ''];
  const optsHtml = () => opts.map((o, i) => `<div class="row" style="margin-bottom:8px"><input class="input" data-opt="${i}" maxlength="80" placeholder="Option ${i + 1}" value="${esc(o)}">${opts.length > 2 ? `<button type="button" class="icon-btn" data-opt-del="${i}" aria-label="Entfernen">${I.close}</button>` : ''}</div>`).join('');
  const e = p?.event || { title: '', date: preset.date || addDays(today(), 1), time: '', endTime: '', location: '', desc: '' };

  let recorder = null;
  openSheet({
    title: p ? 'Bearbeiten' : 'Neu im Social Hub',
    onClose: () => recorder?.cleanup(),
    html: `<form id="f">
      ${p ? '' : segmented([['post', '💬 Text'], ['voice', '🎤 Sprache'], ['poll', '📊 Umfrage']], kind, 'noop')}
      <div data-k="voice" ${kind === 'voice' ? '' : 'hidden'}>
        ${p ? '<p class="small muted">Die Aufnahme selbst kann nicht geändert werden – nur der Text dazu.</p>' : `
        <div class="recorder card">
          <div class="rec-wave" id="rw">${'<i></i>'.repeat(40)}</div>
          <div class="rec-time" id="rt">0:00</div>
          <div class="rec-ctrl">
            <button type="button" class="icon-btn lg" id="r-del" hidden aria-label="Verwerfen">${I.trash}</button>
            <button type="button" class="rec-btn" id="r-btn" aria-label="Aufnahme starten"><span class="dot"></span>${I.mic}</button>
            <button type="button" class="icon-btn lg" id="r-play" hidden aria-label="Anhören">${I.play}</button>
          </div>
          <p class="small muted center" id="r-hint" style="margin:10px 0 0">Tippe auf den Knopf, um aufzunehmen</p>
        </div>`}
        <div class="field mention-field"><label for="c-vtext">Text dazu (optional)</label><input id="c-vtext" maxlength="300" placeholder="z. B. Kurze Info an alle 🙂" value="${esc(p?.type === 'voice' ? p.text || '' : '')}"></div>
      </div>
      <div data-k="post" ${kind === 'post' ? '' : 'hidden'}>
        <div class="field mention-field"><label for="c-text">Beitrag</label><textarea id="c-text" maxlength="4000" placeholder="Was gibt's Neues? 😊 Mit @ markierst du jemanden" style="min-height:${attachments.length || pickPhotos ? 90 : 140}px">${esc(p?.text || '')}</textarea></div>
        <div class="attach-row">
          <button type="button" class="btn sm attach-btn" id="c-at">@ Person markieren</button>
          <label class="btn sm attach-btn" id="c-photo">${I.photo}Fotos / Videos<input type="file" id="c-files" accept="image/*,video/*" multiple hidden></label>
          <button type="button" class="btn sm attach-btn" id="c-gifbtn">${GIF_LABEL}GIF</button>
        </div>
        <div class="attach" id="att"></div>
        <p class="small muted" style="margin:6px 4px 12px">Bis zu ${MAX_ITEMS} Stück · Videos bis 1 Minute</p>
      </div>
      <div data-k="poll" ${kind === 'poll' ? '' : 'hidden'}>
        <div class="field"><label for="c-q">Frage</label><input id="c-q" maxlength="200" placeholder="z. B. Was grillen wir am Samstag?" value="${esc(p?.poll?.question || '')}"></div>
        <div class="field"><span class="label">Antworten</span><div id="opts">${optsHtml()}</div>
          <button type="button" class="btn sm" id="opt-add" style="justify-self:start">${I.plus}Option</button></div>
        ${toggle('c-multi', 'Mehrfachauswahl erlauben', p?.poll?.multi)}
      </div>
      <div data-k="event" ${kind === 'event' ? '' : 'hidden'}>
        <div class="field"><label for="c-et">Titel</label><input id="c-et" maxlength="120" placeholder="z. B. Grillabend im Garten" value="${esc(e.title)}"></div>
        <div class="field"><label for="c-ed">Datum</label><input id="c-ed" type="date" value="${esc(e.date)}"></div>
        <div class="grid-2">
          <div class="field"><label for="c-es">Beginn</label><input id="c-es" type="time" value="${esc(e.time || '')}"></div>
          <div class="field"><label for="c-ee">Ende</label><input id="c-ee" type="time" value="${esc(e.endTime || '')}"></div>
        </div>
        <div class="field"><label for="c-el">Ort</label><input id="c-el" maxlength="120" placeholder="z. B. Garten, Wohnzimmer" value="${esc(e.location || '')}"></div>
        <div class="field"><label for="c-edesc">Beschreibung</label><textarea id="c-edesc" maxlength="2000" placeholder="Wer bringt was mit? …">${esc(e.desc || '')}</textarea></div>
      </div>
      <div class="sheet-actions"><button class="btn primary" type="submit">${I.send}${p ? 'Speichern' : 'Veröffentlichen'}</button></div>
    </form>`,
    onMount: (api) => {
      const f = $('#f', api.el);
      if (!p) recorder = setupRecorder($('[data-k=voice]', f));
      attachMentions($('#c-text', f), $('#c-at', f));
      attachMentions($('#c-vtext', f));
      const renderAtt = () => {
        $('#att', f).innerHTML = attachments.map((a, i) => {
          const src = a.existing ? (a.meta.kind === 'gif' ? a.meta.url : a.kind === 'image' ? cachedURL(a.meta.id) || a.meta.thumb : a.meta.poster) : (a.kind === 'image' ? a.preview : a.poster);
          return `<div class="att">${src ? `<img alt="" src="${esc(src)}">` : '<span class="vph"></span>'}${a.kind === 'video' ? `<span class="vplay sm">${I.play}</span>` : ''}<button type="button" class="att-x" data-att-del="${i}" aria-label="Entfernen">${I.close}</button></div>`;
        }).join('') + '<div class="att loading"><div class="spinner"></div></div>'.repeat(processing);
      };
      renderAtt();
      const fileInput = $('#c-files', f);
      $('#c-photo', f).addEventListener('pointerdown', primeMediaAudio);
      $('#c-gifbtn', f).onclick = () => {
        if (attachments.length + processing >= MAX_ITEMS) return toast(`Maximal ${MAX_ITEMS} Fotos/Videos pro Beitrag`);
        gifPicker((g) => { attachments.push({ existing: true, kind: g.kind === 'gif' ? 'gif' : 'image', meta: g }); renderAtt(); });
      };
      fileInput.onchange = async () => {
        const files = [...fileInput.files];
        fileInput.value = '';
        for (const file of files) {
          if (attachments.length + processing >= MAX_ITEMS) { toast(`Maximal ${MAX_ITEMS} Fotos/Videos pro Beitrag`); break; }
          processing++; renderAtt();
          try { attachments.push(await prepareWithProgress(file)); } catch (e) { toast(`⚠️ ${e.message}`, 4500); }
          processing--; renderAtt();
        }
      };
      $('#att', f).addEventListener('click', (e) => {
        const x = e.target.closest('[data-att-del]');
        if (x) { attachments.splice(+x.dataset.attDel, 1); renderAtt(); }
      });
      if (pickPhotos) fileInput.click();
      const syncOpts = () => { opts = $$('[data-opt]', f).map((x) => x.value); };
      f.addEventListener('click', (ev) => {
        const seg = ev.target.closest('.seg button');
        if (seg) {
          ev.stopPropagation();
          kind = seg.dataset.v;
          const s = seg.parentElement;
          s.style.setProperty('--i', ['post', 'voice', 'poll', 'event'].indexOf(kind));
          $$('button', s).forEach((x) => x.classList.toggle('on', x === seg));
          $$('[data-k]', f).forEach((x) => { x.hidden = x.dataset.k !== kind; });
        }
        const del = ev.target.closest('[data-opt-del]');
        if (del) { syncOpts(); opts.splice(+del.dataset.optDel, 1); $('#opts', f).innerHTML = optsHtml(); }
      });
      $('#opt-add', f).onclick = () => { syncOpts(); if (opts.length < 10) { opts.push(''); $('#opts', f).innerHTML = optsHtml(); $$('[data-opt]', f).at(-1).focus(); } };
      f.onsubmit = async (ev) => {
        ev.preventDefault();
        const base = p ? { ...p, editedAt: Date.now() } : { type: kind, author: state.me, createdAt: Date.now(), likes: [], reactions: {}, comments: [] };
        if (kind === 'voice') {
          base.text = $('#c-vtext', f).value.trim();
          if (!p) {
            const r = recorder?.get();
            if (!r) return toast('Nimm zuerst eine Sprachnachricht auf 🎤');
            const submit = $('button[type=submit]', f);
            submit.disabled = true;
            try {
              const data = await blobToDataURL(r.blob);
              if (data.length > 950_000) throw new Error('Die Aufnahme ist zu lang – bitte kürzer aufnehmen');
              const audioId = newId();
              audioCache.set(audioId, data);
              // Nicht ewig warten, falls offline – Firestore lädt später hoch
              await Promise.race([
                store.add('audio', { id: audioId, data, mime: r.mime, duration: r.duration, author: state.me, createdAt: Date.now() }),
                new Promise((res) => setTimeout(res, 4000)),
              ]);
              base.voice = { audioId, duration: r.duration, peaks: r.peaks, mime: r.mime, heard: [] };
            } catch (e) {
              console.error(e);
              submit.disabled = false;
              return toast(`⚠️ ${e.message || 'Konnte die Sprachnachricht nicht speichern'}`, 4500);
            }
          }
        } else if (kind === 'post') {
          const text = $('#c-text', f).value.trim();
          if (processing) return toast('Moment, die Dateien werden noch vorbereitet …');
          if (!text && !attachments.length) return toast('Schreib etwas oder füge ein Foto hinzu 🙂');
          base.text = text;
          const fresh = attachments.filter((a) => !a.existing);
          const submit = $('button[type=submit]', f);
          const label = submit.innerHTML;
          try {
            submit.disabled = true;
            const total = fresh.reduce((n, a) => n + a.blob.size, 0) || 1;
            let doneBytes = 0;
            const metas = [];
            for (const a of attachments) {
              if (a.existing) { metas.push(a.meta); continue; }
              const m = await uploadMedia(store, a, {
                id: newId(), author: state.me,
                onProgress: (fr) => { submit.textContent = `Lade hoch … ${Math.round(((doneBytes + fr * a.blob.size) / total) * 100)} %`; },
              });
              doneBytes += a.blob.size;
              metas.push(m);
            }
            base.media = metas;
            // Entfernte, schon gespeicherte Medien aufräumen
            const kept = new Set(metas.map((m) => m.id));
            (p?.media || []).filter((m) => !kept.has(m.id)).forEach((m) => removeMedia(store, m));
          } catch (e) {
            console.error(e);
            submit.disabled = false;
            submit.innerHTML = label;
            return toast(`⚠️ ${e.message || 'Hochladen fehlgeschlagen'}`, 4500);
          }
        } else if (kind === 'poll') {
          syncOpts();
          const question = $('#c-q', f).value.trim();
          const clean = opts.map((o) => o.trim()).filter(Boolean);
          if (!question || clean.length < 2) return toast('Frage und mindestens 2 Antworten nötig');
          const old = p?.poll?.options || [];
          base.poll = {
            question, multi: $('#c-multi', f).checked, closed: p?.poll?.closed || false,
            options: clean.map((text) => ({ id: old.find((o) => o.text === text)?.id || newId(), text, votes: old.find((o) => o.text === text)?.votes || [] })),
          };
        } else {
          const title = $('#c-et', f).value.trim();
          const date = $('#c-ed', f).value;
          if (!title || !date) return toast('Titel und Datum fehlen noch');
          base.event = { title, date, time: $('#c-es', f).value, endTime: $('#c-ee', f).value, location: $('#c-el', f).value.trim(), desc: $('#c-edesc', f).value.trim(), rsvp: p?.event?.rsvp || { [state.me]: 'yes' } };
        }
        if (base.text) base.mentions = mentionIds(base.text);
        if (p) setDoc('feed', base);
        else {
          addDoc('feed', base);
          const n = myName();
          const tagged = base.text ? emitMentions(base.text, { what: kind === 'voice' ? 'einer Sprachnachricht' : 'einem Beitrag' }) : [];
          const msg = kind === 'poll' ? { title: `📊 Neue Umfrage von ${n}`, body: base.poll.question }
            : kind === 'event' ? { title: `📅 ${n} hat ein Ereignis geplant`, body: `${base.event.title} · ${fmtDay(base.event.date)}${base.event.time ? `, ${base.event.time} Uhr` : ''}` }
            : kind === 'voice' ? { title: `🎤 Sprachnachricht von ${n}`, body: base.text || `${fmtDur(base.voice.duration)} anhören` }
            : { title: `📌 Neuer Beitrag von ${n}`, body: base.text || (base.media?.length ? `${base.media.length === 1 ? (base.media[0].kind === 'video' ? 'Ein Video' : 'Ein Foto') : `${base.media.length} Fotos/Videos`} 📷` : '') };
          // Markierte bekommen die Markierungs-Mitteilung statt der allgemeinen
          const others = state.members.map((m) => m.id).filter((id) => id !== state.me && !tagged.includes(id));
          if (others.length) emit('post_new', { ...msg, body: snippet(msg.body), tab: 'board', to: others });
        }
        haptic(12);
        toast(p ? 'Gespeichert' : '✓ Veröffentlicht');
        api.close();
        if (!p && state.tab !== 'board' && state.tab !== 'home') switchTab('board');
      };
    },
  });
}

function reactSheet(id) {
  openSheet({
    title: 'Reagieren',
    html: `<div class="emoji-pick" style="grid-template-columns:repeat(8,1fr);margin-bottom:14px">${QUICK_REACTIONS.map((e) => `<button data-e="${e}">${e}</button>`).join('')}</div>
      <div class="label" style="margin-bottom:8px">Alle Emojis</div>
      <div class="emoji-pick">${ALL_EMOJIS.map((e) => `<button data-e="${e}">${e}</button>`).join('')}</div>`,
    onMount: (api) => api.body.addEventListener('click', (e) => {
      const b = e.target.closest('[data-e]');
      if (b) { react(id, b.dataset.e); api.close(); }
    }),
  });
}

/* ─── Eingabefeld mit „contenteditable“, das sich wie ein Textfeld verhält ──────────────────
   Nötig, damit die Tastatur (iPhone-Sticker, Genmoji, Gboard) Bilder einfügen kann – in ein normales
   Textfeld geht das nicht. ceField() liefert value/selectionStart/setSelectionRange wie bei <textarea>. */
function ceText(root) {
  let out = '';
  const rec = (n) => n.childNodes.forEach((c) => {
    if (c.nodeType === 3) out += c.data;
    else if (c.nodeName === 'BR') { if (c !== n.lastChild || c.previousSibling?.nodeName === 'BR') out += '\n'; }
    else if (c.nodeType === 1 && c.nodeName !== 'IMG' && c.nodeName !== 'PICTURE') {
      if (/^(DIV|P)$/.test(c.nodeName) && out && !out.endsWith('\n')) out += '\n';
      rec(c);
    }
  });
  rec(root);
  return out.replace(/ /g, ' ');
}
function ceField(el) {
  const caret = () => {
    const sel = getSelection();
    if (!sel?.rangeCount || !el.contains(sel.anchorNode)) return ceText(el).length;
    const r = document.createRange(); r.selectNodeContents(el); r.setEnd(sel.anchorNode, sel.anchorOffset);
    const d = document.createElement('div'); d.appendChild(r.cloneContents());
    return ceText(d).length;
  };
  return {
    el,
    get value() { return ceText(el); },
    set value(v) { el.textContent = v; },
    get selectionStart() { return caret(); },
    setSelectionRange(pos) {
      // Text-Knoten durchlaufen und die Einfügemarke an Stelle `pos` setzen
      let left = pos; let node = null, off = 0;
      const walk = (n) => { for (const c of n.childNodes) { if (node) return; if (c.nodeType === 3) { if (left <= c.data.length) { node = c; off = left; return; } left -= c.data.length; } else if (c.nodeName === 'BR') { left -= 1; } else walk(c); } };
      walk(el);
      try { const r = document.createRange(); if (node) r.setStart(node, off); else { r.selectNodeContents(el); r.collapse(false); } r.collapse(true); const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r); } catch { /* egal */ }
    },
    set placeholder(t) { el.dataset.ph = t; },
    get placeholder() { return el.dataset.ph || ''; },
    focus: (o) => el.focus(o),
    blur: () => el.blur(),
    addEventListener: (...a) => el.addEventListener(...a),
    dispatchEvent: (e) => el.dispatchEvent(e),
    insertAdjacentElement: (w, n) => el.insertAdjacentElement(w, n),
    get style() { return el.style; },
  };
}
/** Bilder (Tastatur-Sticker, Einfügen, Hineinziehen) im Eingabefeld abfangen und als Sticker weitergeben; Text bleibt reiner Text */
/* ─── GIFs ────────────────────────────────────────────────────────────────
   GIF-Suche über GIPHY – läuft über den Push-Dienst (Cloudflare Worker), damit der Schlüssel
   geheim bleibt. Außerdem GIFs aus den eigenen Fotos oder aus der Tastatur. */
const gifApi = () => (PUSH_WORKER_URL ? `${PUSH_WORKER_URL.replace(/\/$/, '')}/gifs` : '');
const GIF_LABEL = '<span class="gif-ico" aria-hidden="true">GIF</span>';
/** Datei-Auswahl nur für GIFs öffnen (muss direkt aus einem Antippen kommen) */
function pickGifFile(onFile) {
  const inp = document.createElement('input');
  inp.type = 'file'; inp.accept = 'image/gif,image/*';
  inp.onchange = () => { const f = inp.files?.[0]; if (f) onFile(f); };
  inp.click();
}
/** Ist das eingefügte Bild ein GIF? → als Datei zurückgeben (sonst null) */
async function gifFromSrc(src) {
  try {
    if (!/^(blob:|data:image\/)/.test(src) && !/\.gif(\?|$)/i.test(src)) return null;
    const b = await (await fetch(src)).blob();
    return (await isGifFile(b)) ? new File([b], 'tastatur.gif', { type: 'image/gif' }) : null;
  } catch { return null; }
}
/** GIF-Datei hochladen → Metadaten (wie Fotos, wird nach 4 Wochen gelöscht) */
async function uploadGifFile(file) {
  const pt = progressToast('🎞️ GIF wird hochgeladen …');
  try {
    const item = await prepareFile(file);
    return await uploadMedia(store, item, { id: newId(), author: state.me, onProgress: (p) => pt.set(p) });
  } catch (e) { toast(`⚠️ ${e.message || 'GIF konnte nicht gesendet werden'}`, 4500); return null; } finally { pt.done(); }
}
/** GIF auswählen: Suche (GIPHY) oder aus den eigenen Fotos. onGif bekommt ein fertiges Medium. */
function gifPicker(onGif) {
  const fromFile = (f) => uploadGifFile(f).then((m) => { if (m) onGif(m); });
  if (!gifApi()) return pickGifFile(fromFile);
  openSheet({
    title: '🎞️ GIF auswählen',
    html: `<div class="gif-search"><input id="gif-q" type="search" placeholder="GIFs suchen, z. B. Danke, Party, Hallo …" enterkeyhint="search" autocomplete="off"></div>
      <div class="gif-grid" id="gif-grid"><div class="spinner"></div></div>
      <div class="gif-foot"><button type="button" class="btn sm" id="gif-file">${I.photo}GIF aus deinen Fotos</button><span class="small muted">Powered by GIPHY</span></div>`,
    onMount: (api) => {
      const grid = $('#gif-grid', api.el);
      let seq = 0, items = [], timer = 0;
      const load = async (q) => {
        const my = ++seq;
        grid.innerHTML = '<div class="spinner"></div>';
        try {
          const res = await fetch(`${gifApi()}${q ? `?q=${encodeURIComponent(q)}` : ''}`);
          if (!res.ok) throw new Error(String(res.status));
          const j = await res.json();
          if (my !== seq) return;
          items = (j.data || []).filter((g) => g.thumb && g.url).map((g) => ({
            thumb: g.thumb, tw: +g.tw || 1, th: +g.th || 1,
            gif: { kind: 'gif', url: g.url, w: +g.w || 1, h: +g.h || 1, still: g.still || '' },
          }));
          grid.innerHTML = items.length
            ? items.map((x, i) => `<button type="button" class="gif-cell" data-gi="${i}" aria-label="GIF auswählen"><img alt="" loading="lazy" src="${esc(x.thumb)}"></button>`).join('')
            : '<p class="muted center">Keine GIFs gefunden 🤷</p>';
        } catch { if (my === seq) grid.innerHTML = '<p class="muted center">Die GIF-Suche ist gerade nicht verfügbar 😕<br>Du kannst aber GIFs aus deinen Fotos senden.</p>'; }
      };
      $('#gif-q', api.el).addEventListener('input', (e) => { clearTimeout(timer); timer = setTimeout(() => load(e.target.value.trim()), 350); });
      grid.addEventListener('click', (e) => {
        const b = e.target.closest('[data-gi]');
        if (!b) return;
        const x = items[+b.dataset.gi];
        api.close();
        if (x) onGif(x.gif);
      });
      $('#gif-file', api.el).onclick = () => { pickGifFile(fromFile); api.close(); };
      load('');
    },
  });
}

function attachStickerInput(el, onSticker, onGif) {
  const send = async (src, revoke) => {
    if (onGif) { const g = await gifFromSrc(src); if (g) return onGif(g); }
    try { onSticker(await imageToSticker(src)); } catch (err) { console.error(err); toast('⚠️ Der Sticker konnte nicht gesendet werden'); } finally { if (revoke) setTimeout(() => URL.revokeObjectURL(src), 4000); }
  };
  const imgFiles = (dt) => [...(dt?.files || [])].filter((x) => x.type.startsWith('image/'));
  const sendFiles = (files) => files.slice(0, 4).forEach(async (x) => (onGif && (await isGifFile(x)) ? onGif(x) : send(URL.createObjectURL(x), true)));
  el.addEventListener('beforeinput', (e) => { const f = imgFiles(e.dataTransfer); if (f.length) { e.preventDefault(); sendFiles(f); } });
  el.addEventListener('paste', (e) => {
    e.preventDefault();
    const f = imgFiles(e.clipboardData);
    if (f.length) return sendFiles(f);
    const text = e.clipboardData?.getData('text/plain') || '';
    if (text) document.execCommand('insertText', false, text);
  });
  el.addEventListener('drop', (e) => { const f = imgFiles(e.dataTransfer); e.preventDefault(); if (f.length) sendFiles(f); });
  el.addEventListener('input', () => {
    el.querySelectorAll('img, picture').forEach((n) => { const im = n.tagName === 'IMG' ? n : n.querySelector('img'); const src = im?.currentSrc || im?.src; n.remove(); if (src) send(src, false); });
    if (el.querySelector(':not(br):not(div):not(span)')) { const t = ceText(el); el.textContent = t; placeCaretEnd(el); }
    if (!ceText(el).trim()) el.innerHTML = '';
  });
}

/** Feste Anzeigegröße eines Stickers (Platz ist schon vor dem Laden reserviert → Chat springt nicht) */
function stickerBox(st, max) {
  const w = +st?.w || 1, h = +st?.h || 1, k = max / Math.max(w, h);
  return `width:${Math.round(w * k)}px;height:${Math.round(h * k)}px`;
}
/** Kommentar als kurzer Text (Sticker → „🌟 Sticker“) */
const cText = (c) => (c?.sticker ? '🌟 Sticker' : c?.gif ? '🎞️ GIF' : c?.text || '');
/** GIF in einem Kommentar (GIPHY-Link oder eigenes, gespeichertes GIF) */
function commentGif(c) {
  const g = c.gif;
  if (g.chunks && (c.at || 0) < Date.now() - MEDIA_MAX_AGE) return '<div class="txt muted">🎞️ GIF nach 4 Wochen automatisch gelöscht</div>';
  const box = stickerBox(g, 200);
  if (g.url) return `<img class="c-gif" alt="GIF" loading="lazy" src="${esc(g.url)}" style="${box}">`;
  const u = cachedURL(g.id);
  return `<img class="c-gif ${u ? '' : 'blur'}" alt="GIF" data-media="${esc(g.id)}" src="${esc(u || g.thumb || '')}" style="${box}">`;
}
function commentsSheet(id) {
  const listHtml = () => {
    const p = state.feed.find((x) => x.id === id);
    if (!p) return '<p class="muted">Beitrag wurde gelöscht.</p>';
    const cs = p.comments || [];
    // Oben immer der Original-Beitrag, auf den sich die Kommentare beziehen
    const tag = postTag(p);
    const body = p.type === 'draw' ? drawBody(p) : p.type === 'poll' ? pollBody(p) : p.type === 'event' ? eventBody(p) : p.type === 'voice' ? voiceBody(p)
      : `${p.text ? longText(`p-${p.id}`, p.text) : ''}${mediaGrid(p)}`;
    const origin = `<div class="c-origin">
        <div class="post-head">${avatar(p.author, 36)}<div style="flex:1;min-width:0">
          <div class="who">${member(p.author) ? nameHtml(p.author, dn(p.author)) : 'Ehemaliges Mitglied'}</div>
          <div class="meta">${tag}<span>${relTime(p.createdAt)}</span>${p.editedAt ? '<span>· bearbeitet</span>' : ''}</div></div></div>
        ${body}
      </div>
      <div class="c-divider">${cs.length ? plural(cs.length, 'Kommentar', 'Kommentare') : 'Kommentare'}</div>`;
    const byId = Object.fromEntries(cs.map((c) => [c.id, c]));
    const ck = `cm-${id}`;
    return origin + moreLess(ck, cs.length, 30, { more: 'Ältere Kommentare anzeigen', cls: 'c-more' }) + (cs.length ? showPart(ck, cs, 30, 'end').map((c) => {
      const likes = c.likes || [];
      const liked = likes.includes(state.me);
      const reacts = Object.entries(c.reactions || {}).filter(([, v]) => v.length).sort((a, b) => b[1].length - a[1].length);
      const q = c.replyTo ? byId[c.replyTo] : null;
      const quote = c.replyTo ? `<button type="button" class="c-quote" data-cjump="${esc(c.replyTo)}">↪ ${q ? `<b>${nameHtml(q.author, dn(q.author))}</b> ${esc(snippet(cText(q), 60))}` : 'Kommentar gelöscht'}</button>` : '';
      return `<div class="comment ${c.replyTo ? 'is-reply' : ''}" id="c-${esc(c.id)}">${avatar(c.author, 32)}<div style="min-width:0;flex:1">
        <div class="bubble ${c.sticker || c.gif ? 'stk' : ''}">${quote}<div class="who">${nameHtml(c.author, dn(c.author))}</div>${c.sticker ? `<img class="c-sticker" alt="Sticker" src="${esc(c.sticker.data)}" style="${stickerBox(c.sticker, 120)}">` : c.gif ? commentGif(c) : longText(`c-${c.id}`, c.text, 'txt', 280)}</div>
        ${reacts.length ? `<div class="c-reacts">${reacts.map(([em, v]) => `<button type="button" class="reaction ${v.includes(state.me) ? 'mine' : ''}" data-creact="${esc(c.id)}" data-e="${esc(em)}" title="${esc(v.map(nameOf).join(', '))}"><span class="e">${esc(em)}</span>${v.length}</button>`).join('')}</div>` : ''}
        <div class="meta"><span>${relTime(c.at)}</span>
          <button type="button" class="c-like ${liked ? 'on' : ''}" data-clike="${esc(c.id)}" aria-pressed="${liked}" title="${esc(likes.map(nameOf).join(', '))}">${liked ? '❤️' : '🤍'}${likes.length ? ` ${likes.length}` : ''}</button>
          <button type="button" data-creply="${esc(c.id)}">Antworten</button>
          <button type="button" class="c-react-btn" data-cpick="${esc(c.id)}" aria-label="Reagieren">😊</button>
          ${c.author === state.me ? `<button type="button" data-cdel="${esc(c.id)}">Löschen</button>` : ''}</div>
        <div class="c-picker" data-picker="${esc(c.id)}" hidden>${QUICK_REACTIONS.map((em) => `<button type="button" data-creact="${esc(c.id)}" data-e="${em}">${em}</button>`).join('')}</div>
      </div></div>`;
    }).join('')
      : '<div class="empty c-empty">Noch keine Kommentare. Schreib den ersten! 💬</div>');
  };
  openSheet({
    title: 'Kommentare',
    html: `<div id="clist">${listHtml()}</div>
      <div class="c-replybar" id="c-rb" hidden></div>
      <form class="composer mention-field" id="cf"><button type="button" class="icon-btn c-stk" id="c-stk" aria-label="Mit Sticker kommentieren" title="Sticker">${I.sticker}</button><button type="button" class="icon-btn c-stk c-gifb" id="c-gif" aria-label="Mit GIF kommentieren" title="GIF">${GIF_LABEL}</button><div id="ct" class="dm-input c-input" contenteditable="true" role="textbox" aria-multiline="true" spellcheck="true" autocapitalize="sentences" data-ph="Kommentieren …" aria-label="Kommentar"></div><button class="send" aria-label="Senden">${I.send}</button></form>`,
    refresh: (api) => {
      const l = $('#clist', api.el);
      // Nur neu zeichnen, wenn sich wirklich etwas geändert hat (sonst gehen z. B. Hervorhebung & offene Emoji-Leiste verloren)
      const html = listHtml();
      if (html === l._last) return;
      l._last = html;
      const atBottom = l.scrollHeight - l.scrollTop - l.clientHeight < 40;
      const y = l.scrollTop;
      l.innerHTML = html;
      l.scrollTop = atBottom ? l.scrollHeight : y;
      hydrateMedia();
    },
    onMount: (api) => {
      const ctEl = $('#ct', api.el), ta = ceField(ctEl);
      attachMentions(ta);
      api.body.classList.add('c-body');
      $('#clist', api.el).scrollTop = 0; // Beim Öffnen: Beitrag oben sichtbar, Kommentare darunter
      ta.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.shiftKey && matchMedia('(hover: hover)').matches) {
          e.preventDefault(); $('#cf', api.el).requestSubmit();
        }
      });
      const postComment = async ({ text = '', sticker = null, gif = null }) => {
        if (sticker) {
          try { sticker = await imageToSticker(sticker.data, { max: 224, limit: 60_000 }); } catch { /* Original verwenden */ }
          const post = state.feed.find((x) => x.id === id);
          if (post && JSON.stringify(post).length + sticker.data.length > 900_000) {
            return toast('Dieser Beitrag hat schon sehr viele Sticker – bitte als Text kommentieren 🙏', 4500);
          }
        }
        haptic(8);
        const replyTo = reply;
        const target = replyTo ? (state.feed.find((x) => x.id === id)?.comments || []).find((c) => c.id === replyTo) : null;
        mutate('feed', id, (p) => ({ ...p, comments: [...(p.comments || []), { id: newId(), author: state.me, text, ...(sticker ? { sticker } : {}), ...(gif ? { gif } : {}), at: Date.now(), ...(replyTo ? { replyTo } : {}) }] }));
        setReply(null);
        const post = state.feed.find((x) => x.id === id);
        const body = sticker ? '🌟 Sticker' : gif ? '🎞️ GIF' : snippet(text, 120);
        if (target && target.author !== state.me) {
          emit('social', { title: `↩️ ${myName()} hat auf deinen Kommentar geantwortet`, body, to: [target.author], tab: 'board', tag: `creply-${id}` });
        }
        if (post && post.author !== state.me && post.author !== target?.author) {
          emit('social', { title: `💬 ${myName()} hat kommentiert`, body, to: [post.author], tab: 'board', tag: `comment-${id}` });
        }
        if (text) emitMentions(text, { exclude: post && post.author !== state.me ? [post.author] : [], what: 'einem Kommentar' });
        setTimeout(() => { const l = $('#clist', api.el); l.scrollTop = l.scrollHeight; }, 80);
      };
      keepKeyboardOnSend($('#cf .send', api.el), $('#cf', api.el));
      $('#cf', api.el).onsubmit = (e) => {
        e.preventDefault();
        const text = ta.value.trim().slice(0, 1000);
        if (!text) return;
        ctEl.innerHTML = '';
        postComment({ text });
        if (matchMedia('(hover: none) and (pointer: coarse)').matches) ctEl.blur(); // Tastatur zu
      };
      $('#c-stk', api.el).onclick = () => stickerPanel(null, {}, null, { hint: 'Antippen, um mit dem Sticker zu kommentieren', onPick: (sticker) => postComment({ sticker }) });
      // Sticker aus der Tastatur / eingefügte Bilder → als Sticker kommentieren
      attachStickerInput(ctEl, (sticker) => postComment({ sticker }), async (file) => { const m = await uploadGifFile(file); if (m) postComment({ gif: m }); });
      $('#c-gif', api.el).onclick = () => gifPicker((g) => postComment({ gif: g }));
      hydrateMedia();
      // Antworten, Liken, Reagieren
      let reply = null;
      const rb = $('#c-rb', api.el);
      const setReply = (cid) => {
        reply = cid;
        const c = cid ? (state.feed.find((x) => x.id === id)?.comments || []).find((x) => x.id === cid) : null;
        rb.hidden = !c;
        rb.innerHTML = c ? `<span>↪ Antwort an <b>${esc(dn(c.author))}</b>: ${esc(snippet(cText(c), 50))}</span><button type="button" aria-label="Antwort abbrechen">✕</button>` : '';
        ta.placeholder = c ? `Antwort an ${dn(c.author)} …` : 'Kommentieren …';
      };
      rb.addEventListener('click', (e) => { if (e.target.closest('button')) setReply(null); });
      const editComment = (cid, fn) => mutate('feed', id, (p) => ({ ...p, comments: (p.comments || []).map((c) => (c.id === cid ? fn({ ...c }) : c)) }));
      const commentOf = (cid) => (state.feed.find((x) => x.id === id)?.comments || []).find((c) => c.id === cid);
      $('#clist', api.el).addEventListener('click', async (e) => {
        const d = e.target.closest('[data-cdel]');
        if (d) {
          if (await confirmSheet('Kommentar löschen?')) {
            const gone = commentOf(d.dataset.cdel);
            if (gone?.gif) removeMedia(store, gone.gif);
            mutate('feed', id, (p) => ({ ...p, comments: (p.comments || []).filter((c) => c.id !== d.dataset.cdel) }));
          }
          return;
        }
        const lk = e.target.closest('[data-clike]');
        if (lk) {
          const c = commentOf(lk.dataset.clike); if (!c) return;
          const had = (c.likes || []).includes(state.me);
          haptic(had ? 6 : 12);
          editComment(c.id, (x) => ({ ...x, likes: had ? (x.likes || []).filter((u) => u !== state.me) : [...(x.likes || []), state.me] }));
          if (!had && c.author !== state.me) emit('social', { title: `❤️ ${myName()} gefällt dein Kommentar`, body: snippet(cText(c), 120), to: [c.author], tab: 'board', tag: `clike-${c.id}` });
          return;
        }
        const rp = e.target.closest('[data-creply]');
        if (rp) { setReply(rp.dataset.creply); ta.focus(); return; }
        const pk = e.target.closest('[data-cpick]');
        if (pk) {
          const box = $(`[data-picker="${CSS.escape(pk.dataset.cpick)}"]`, api.el);
          $$('.c-picker', api.el).forEach((x) => { if (x !== box) x.hidden = true; });
          if (box) box.hidden = !box.hidden;
          return;
        }
        const re = e.target.closest('[data-creact]');
        if (re) {
          const c = commentOf(re.dataset.creact); if (!c) return;
          const em = re.dataset.e;
          const had = (c.reactions?.[em] || []).includes(state.me);
          haptic(8);
          editComment(c.id, (x) => {
            const r = { ...(x.reactions || {}) };
            // pro Person eine Reaktion: andere Emojis entfernen, gleiches Emoji erneut = zurücknehmen
            Object.keys(r).forEach((k) => { r[k] = (r[k] || []).filter((u) => u !== state.me); if (!r[k].length) delete r[k]; });
            if (!had) r[em] = [...(r[em] || []), state.me];
            return { ...x, reactions: r };
          });
          if (!had && c.author !== state.me) emit('social', { title: `${em} ${myName()} hat auf deinen Kommentar reagiert`, body: snippet(cText(c), 120), to: [c.author], tab: 'board', tag: `creact-${c.id}` });
          return;
        }
        const j = e.target.closest('[data-cjump]');
        if (j) {
          if (!$(`#c-${CSS.escape(j.dataset.cjump)}`, api.el)) { SHOWN.set(`cm-${id}`, 1e6); api.refresh(api); } // ältere Antwort → alle zeigen
          const el = $(`#c-${CSS.escape(j.dataset.cjump)}`, api.el);
          if (el) { el.scrollIntoView({ behavior: 'smooth', block: 'center' }); el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash'); }
        }
      });
    },
  });
}

/* ═══════════════════════════════════════════════════════════════════════════
   Alltag & Stimmung: Einkaufsliste, Abwesenheit, Paket-Hinweis, Verleih-Liste,
   Geburtstage, Wochen-Champion
   ═══════════════════════════════════════════════════════════════════════════ */

/* ─── Geburtstage ─────────────────────────────────────────────────────────── */
const bdayOf = (m) => (/^\d{2}-\d{2}$/.test(m?.birthday || '') ? m.birthday : null);
/** Tage bis zum nächsten Geburtstag (0 = heute) */
function daysToBday(m) {
  const b = bdayOf(m);
  if (!b) return null;
  const t = today(), y = +t.slice(0, 4);
  let d = `${y}-${b}`;
  if (b === '02-29' && !(y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0))) d = `${y}-02-28`;
  if (d < t) d = `${y + 1}-${b === '02-29' ? '02-28' : b}`;
  return daysBetween(t, d);
}
/** Alter, das jemand am nächsten (bzw. heutigen) Geburtstag erreicht – nur wenn ein Geburtsjahr eingetragen ist */
const bdayYear = (m) => { const y = +m?.birthYear; return Number.isInteger(y) && y >= 1900 && y <= +today().slice(0, 4) ? y : null; };
function ageAtNext(m) {
  const y = bdayYear(m), n = daysToBday(m);
  if (!y || n == null) return null;
  return +addDays(today(), n).slice(0, 4) - y;
}
const bdayLabel = (b) => (b ? dtf({ day: 'numeric', month: 'long' }).format(new Date(2000, +b.slice(0, 2) - 1, +b.slice(3))) : '');
function birthdayCard() {
  const list = state.members.map((m) => ({ m, n: daysToBday(m) })).filter((x) => x.n != null && x.n <= 1).sort((a, b) => a.n - b.n);
  if (!list.length) return '';
  const mine = list.find((x) => x.m.id === state.me && x.n === 0);
  if (mine) setTimeout(() => birthdayConfetti(), 400);
  return `<div class="card bday-card">
    ${list.map(({ m, n }) => {
      const age = ageAtNext(m);
      if (m.id === state.me && n === 0) return `<div class="bday-row me"><span class="bday-ico">🎉</span><div class="main"><b>Alles Gute zum ${age ? `${age}. ` : ''}Geburtstag, ${esc(m.name)}!</b><div class="small muted">Das ganze Haus feiert dich heute 🥳</div></div></div>`;
      const when = n === 0 ? (age ? `wird heute ${age}! 🎉` : 'hat heute Geburtstag! 🎉') : n === 1 ? (age ? `wird morgen ${age}` : 'hat morgen Geburtstag') : `hat in ${n} Tagen Geburtstag`;
      return `<div class="bday-row">${avatar(m.id, 34)}<div class="main"><b>${nameHtml(m.id, dn(m.id))}</b> ${when}<div class="small muted">🎂 ${esc(bdayLabel(bdayOf(m)))}</div></div>
        ${m.id !== state.me ? `<button class="btn sm ${n === 0 ? 'primary' : ''}" data-act="dm-open" data-id="${m.id}">${n === 0 ? 'Gratulieren' : 'Nachricht'}</button>` : ''}</div>`;
    }).join('')}</div>`;
}
/** Dauerhafte Geburtstags-Übersicht mit Countdown (Startseite) */
function birthdayList() {
  const list = state.members.map((m) => ({ m, n: daysToBday(m) })).filter((x) => x.n != null).sort((a, b) => a.n - b.n);
  const cd = (n) => (n === 0 ? '<span class="bday-cd now">🎉 Heute</span>' : n === 1 ? '<span class="bday-cd soon">Morgen</span>'
    : `<span class="bday-cd ${n <= 7 ? 'soon' : ''}"><b>${n}</b> ${n === 1 ? 'Tag' : 'Tage'}</span>`);
  const missing = !bdayOf(me());
  return `<h2 class="section-title">🎂 Geburtstage ${missing ? '<button class="link" data-act="bday-set">Meinen eintragen</button>' : ''}</h2>
    ${list.length ? `<div class="list card tight bday-list">${showPart('bdays', list, 4).map(({ m, n }) => `
      <div class="list-item bday-item ${n === 0 ? 'today' : ''}">${avatar(m.id, 34)}
        <div class="main"><div class="title">${nameHtml(m.id, m.id === state.me ? 'Du' : dn(m.id))}</div><div class="sub">${esc(bdayLabel(bdayOf(m)))}${ageAtNext(m) ? ` · wird ${n === 0 ? 'heute ' : ''}${ageAtNext(m)}` : ''}</div></div>
        ${cd(n)}</div>`).join('')}</div>${moreLess('bdays', list.length, 4)}`
      : '<button class="card empty bday-empty" data-act="bday-set"><div class="big">🎂</div>Noch keine Geburtstage eingetragen.<br><span class="link" style="color:var(--accent);font-weight:650">Deinen eintragen</span></button>'}`;
}

/** Konfetti für das Geburtstagskind – einmal pro Tag */
function birthdayConfetti() {
  if (LS.get('bdayConfetti') === today() || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  LS.set('bdayConfetti', today());
  const box = document.createElement('div');
  box.className = 'confetti';
  const colors = ['#ff6b6b', '#ffd43b', '#69db7c', '#4dabf7', '#da77f2', '#ffa94d'];
  box.innerHTML = Array.from({ length: 90 }, () => {
    const x = Math.random() * 100, d = 2.2 + Math.random() * 1.8, delay = Math.random() * 0.8, r = Math.random() * 720 - 360;
    return `<i style="left:${x}%;background:${colors[Math.floor(Math.random() * colors.length)]};animation-duration:${d}s;animation-delay:${delay}s;--r:${r}deg;${Math.random() < 0.4 ? 'border-radius:50%;' : ''}"></i>`;
  }).join('');
  document.body.appendChild(box);
  haptic([20, 60, 20, 60, 40]);
  setTimeout(() => box.remove(), 5200);
}
function birthdaySheet() {
  const m = me();
  const b = bdayOf(m);
  openSheet({
    title: '🎂 Mein Geburtstag',
    html: `<form id="bf"><p class="small muted" style="margin-top:0">Alle im Haus werden am Vortag und am Geburtstag erinnert. Das Jahr ist freiwillig: Trägst du es ein, zeigt die App dein Alter an.</p>
      <div class="grid-2">
        <div class="field"><label for="b-d">Tag</label><select id="b-d">${Array.from({ length: 31 }, (_, i) => `<option value="${pad(i + 1)}" ${b && +b.slice(3) === i + 1 ? 'selected' : ''}>${i + 1}.</option>`).join('')}</select></div>
        <div class="field"><label for="b-m">Monat</label><select id="b-m">${Array.from({ length: 12 }, (_, i) => `<option value="${pad(i + 1)}" ${b && +b.slice(0, 2) === i + 1 ? 'selected' : ''}>${esc(dtf({ month: 'long' }).format(new Date(2000, i, 1)))}</option>`).join('')}</select></div>
      </div>
      <div class="field"><label for="b-y">Jahr (freiwillig, für das Alter)</label><select id="b-y"><option value="">Kein Jahr angeben</option>${Array.from({ length: +today().slice(0, 4) - 1919 }, (_, i) => { const y = +today().slice(0, 4) - i; return `<option value="${y}" ${bdayYear(m) === y ? 'selected' : ''}>${y}</option>`; }).join('')}</select></div>
      <div class="sheet-actions">${b ? '<button type="button" class="btn" id="b-del">Entfernen</button>' : ''}<button class="btn primary" type="submit">Speichern</button></div></form>`,
    onMount: (api) => {
      $('#bf', api.el).onsubmit = (e) => {
        e.preventDefault();
        const mm = $('#b-m', api.el).value, dd = $('#b-d', api.el).value;
        const max = new Date(2000, +mm, 0).getDate();
        if (+dd > max) return toast(`Der ${dtf({ month: 'long' }).format(new Date(2000, +mm - 1, 1))} hat nur ${max} Tage`);
        const yy = $('#b-y', api.el).value;
        if (yy && mm === '02' && dd === '29' && !(+yy % 4 === 0 && (+yy % 100 !== 0 || +yy % 400 === 0))) return toast(`${yy} hatte keinen 29. Februar`);
        mutate('members', state.me, (x) => { const y = { ...x, birthday: `${mm}-${dd}` }; if (yy) y.birthYear = +yy; else delete y.birthYear; return y; });
        toast('🎂 Geburtstag gespeichert'); api.close();
      };
      $('#b-del', api.el)?.addEventListener('click', () => { mutate('members', state.me, (x) => { const y = { ...x }; delete y.birthday; delete y.birthYear; return y; }); toast('Geburtstag entfernt'); api.close(); });
    },
  });
}

/* ─── Abwesenheit ─────────────────────────────────────────────────────────── */
function awaySheet() {
  const a = me()?.away || null;
  openSheet({
    title: '🏝️ Abwesenheit',
    html: `<form id="af"><p class="small muted" style="margin-top:0">Während du weg bist, überspringen dich die Müll-Reihenfolge und reihum weitergegebene Aufgaben. Du bekommst keine Müll-Erinnerungen, und alle sehen, bis wann du weg bist.</p>
      <div class="grid-2">
        <div class="field"><label for="a-from">Von</label><input id="a-from" type="date" required value="${esc(a?.from || today())}"></div>
        <div class="field"><label for="a-to">Bis</label><input id="a-to" type="date" required value="${esc(a?.to || addDays(today(), 7))}"></div>
      </div>
      <div class="sheet-actions">${a ? '<button type="button" class="btn" id="a-del">Ich bin wieder da</button>' : ''}<button class="btn primary" type="submit">Speichern</button></div></form>`,
    onMount: (api) => {
      $('#af', api.el).onsubmit = (e) => {
        e.preventDefault();
        const from = $('#a-from', api.el).value, to = $('#a-to', api.el).value;
        if (!from || !to || to < from) return toast('Bitte ein gültiges Datum wählen (Bis nach Von)');
        mutate('members', state.me, (x) => ({ ...x, away: { from, to } }));
        toast(`🏝️ Abwesend vom ${fmt(from, { day: 'numeric', month: 'short' })} bis ${fmt(to, { day: 'numeric', month: 'short' })}`); api.close();
      };
      $('#a-del', api.el)?.addEventListener('click', () => { mutate('members', state.me, (x) => { const y = { ...x }; delete y.away; return y; }); toast('👋 Willkommen zurück!'); api.close(); });
    },
  });
}
const awayDesc = () => { const a = me()?.away; return a && a.to >= today() ? `${fmt(a.from, { day: 'numeric', month: 'short' })} bis ${fmt(a.to, { day: 'numeric', month: 'short' })} · Müll & reihum-Aufgaben überspringen dich` : 'Nicht eingetragen · Müll & reihum-Aufgaben überspringen dich dann'; };

/* ─── Paket-Hinweis ───────────────────────────────────────────────────────── */
const parcelN = (x) => Math.min(99, Math.max(1, Math.round(+x?.count || 1)));
const parcelWord = (n) => (n === 1 ? 'ein Paket' : `${n} Pakete`);
function parcel(id) {
  if (!id || id === state.me || !member(id)) return;
  let n = 1;
  openSheet({
    title: `📦 Paket für ${dn(id)}`,
    html: `<p class="muted" style="margin:0 0 14px">Wie viele Pakete hast du für ${esc(dn(id))} angenommen? ${esc(dn(id))} bekommt sofort Bescheid.</p>
      <div class="parcel-count" role="group" aria-label="Anzahl Pakete">
        <button type="button" class="icon-btn" data-pc="-1" aria-label="Weniger">−</button>
        <output id="pc-n" aria-live="polite">1</output>
        <button type="button" class="icon-btn" data-pc="1" aria-label="Mehr">+</button>
      </div>
      <div class="small muted center" id="pc-w" style="margin:6px 0 18px">Paket</div>
      <div class="sheet-actions"><button class="btn" data-close>Abbrechen</button><button class="btn primary" id="pc-ok">Bescheid geben</button></div>`,
    onMount: (api) => {
      const show = () => { $('#pc-n', api.el).textContent = n; $('#pc-w', api.el).textContent = n === 1 ? 'Paket' : 'Pakete'; };
      api.el.addEventListener('click', (e) => { const b = e.target.closest('[data-pc]'); if (!b) return; n = Math.min(20, Math.max(1, n + +b.dataset.pc)); haptic(6); show(); });
      $('#pc-ok', api.el).onclick = () => {
        api.close();
        addDoc('parcels', { for: id, by: state.me, count: n, createdAt: Date.now(), pickedUp: false });
        const w = parcelWord(n);
        sendDm(id, { text: `📦 Ich habe ${w} für dich angenommen. ${n === 1 ? 'Es liegt' : 'Sie liegen'} im Haus.`, parcel: true }, { pushBody: `📦 ${w[0].toUpperCase() + w.slice(1)} für dich angenommen, ${n === 1 ? 'es liegt' : 'sie liegen'} im Haus` });
        toast(`📦 ${dn(id)} weiß jetzt Bescheid`);
      };
    },
  });
}
/** Anzahl Pakete insgesamt (Einträge können mehrere Pakete enthalten) */
const parcelsTotal = (l) => l.reduce((n, x) => n + parcelN(x), 0);

/** Startseite: Pakete, die gerade im Haus liegen */
const parcelsOpen = () => state.parcels.filter((x) => !x.pickedUp && member(x.for)).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
function parcelsCard() {
  const open = parcelsOpen();
  const mine = parcelsTotal(open.filter((x) => x.for === state.me)), total = parcelsTotal(open);
  const row = (x) => `<div class="list-item parcel-item ${x.for === state.me ? 'mine' : ''}">${avatar(x.for, 34)}
      <div class="main"><div class="title">${x.for === state.me ? '<b>Für dich</b>' : `Für ${nameHtml(x.for, dn(x.for))}`}${parcelN(x) > 1 ? ` <span class="parcel-n">${parcelN(x)} Pakete</span>` : ''}</div>
        <div class="sub">angenommen von ${x.by === state.me ? 'dir' : esc(nameOf(x.by))} · ${relTime(x.createdAt)}</div></div>
      ${x.for === state.me || x.by === state.me ? `<button class="btn sm ${x.for === state.me ? 'primary' : ''}" data-act="parcel-done" data-id="${x.id}">Abgeholt</button>` : ''}
    </div>`;
  return `<h2 class="section-title">📦 Pakete im Haus${total ? ` · ${total}` : ''} <button class="link" data-act="parcel">Paket angenommen</button></h2>
    ${mine ? `<div class="parcel-alert">📦 Für dich ${mine === 1 ? 'liegt ein Paket' : `liegen ${mine} Pakete`} im Haus!</div>` : ''}
    ${open.length ? `<div class="list card tight">${showPart('parcels', open, 3).map(row).join('')}</div>${moreLess('parcels', open.length, 3)}`
      : '<button class="card empty shop-empty" data-act="parcel"><div class="big">📦</div>Gerade liegt kein Paket im Haus. <span class="link" style="color:var(--accent);font-weight:650">Paket angenommen?</span></button>'}`;
}

/** Paket-Hinweis ohne Umweg: Person auswählen → Bescheid geben (z. B. aus „Neues“) */
function parcelPicker() {
  const others = membersSorted().filter((m) => m.id !== state.me);
  if (!others.length) return toast('Es gibt noch keine anderen Mitbewohner:innen');
  openSheet({
    title: '📦 Für wen ist das Paket?',
    html: `<p class="small muted" style="margin-top:0">Tippe auf die Person. Sie bekommt sofort Bescheid, dass ihr Paket angenommen wurde und im Haus liegt.</p>
      <div class="list card tight">${others.map((m) => `<button class="list-item pick-row" data-parcel="${m.id}">${avatar(m.id, 32)}<span class="main title">${nameHtml(m.id, dn(m.id))}</span><span class="chev">${I.chev}</span></button>`).join('')}</div>`,
    onMount: (api) => api.body.addEventListener('click', (e) => {
      const b = e.target.closest('[data-parcel]');
      if (!b) return;
      api.close();
      setTimeout(() => parcel(b.dataset.parcel), 150);
    }),
  });
}

/* ─── Einkaufsliste ───────────────────────────────────────────────────────── */
/* Einträge: { text, by, done, list } – list leer = gemeinsame Hausliste, sonst die ID einer privaten Liste.
   Private Listen: { kind: 'list', members: [ids], createdBy } – nur die Mitglieder sehen sie. */
const isShopList = (x) => x.kind === 'list';
const privLists = () => state.shopping.filter((x) => isShopList(x) && (x.members || []).includes(state.me));
const shopList = (id) => (id ? state.shopping.find((x) => x.id === id && isShopList(x)) : null);
const shopItems = (list = null) => state.shopping.filter((x) => !isShopList(x) && (x.list || null) === (list || null));
const shopOpen = (list = null) => shopItems(list).filter((x) => !x.done).sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
const shopDone = (list = null) => shopItems(list).filter((x) => x.done).sort((a, b) => (b.doneAt || 0) - (a.doneAt || 0));
const listOthers = (l) => (l?.members || []).filter((id) => id !== state.me && member(id));
const listTitle = (l) => (listOthers(l).length ? `Mit ${listOthers(l).map((id) => dn(id)).join(', ')}` : 'Nur für mich');
/** Private Liste genau mit diesen Personen (falls vorhanden) */
const findPrivList = (ids) => { const key = [...new Set([state.me, ...ids])].sort().join(','); return privLists().find((l) => [...l.members].sort().join(',') === key) || null; };
const shopRow = (x) => `<div class="list-item shop-item ${x.done ? 'done' : ''}">
    <button class="check ${x.done ? 'on' : ''}" data-act="shop-toggle" data-id="${x.id}" aria-label="${x.done ? 'Wieder offen' : 'Besorgt'}">${I.check}</button>
    <div class="main"><div class="title">${esc(x.text)}</div><div class="sub">${x.done ? `✓ besorgt von ${x.doneBy === state.me ? 'dir' : esc(nameOf(x.doneBy))}` : `von ${x.by === state.me ? 'dir' : esc(nameOf(x.by))}`}</div></div>
    ${x.by === state.me || x.done ? `<button class="icon-btn" data-act="shop-del" data-id="${x.id}" aria-label="Entfernen">${I.close}</button>` : ''}
  </div>`;
function shoppingCard() {
  const open = shopOpen();
  const priv = privLists().sort((a, b) => shopOpen(b.id).length - shopOpen(a.id).length);
  return `<h2 class="section-title">Einkaufsliste <button class="link" data-act="shopping">Alle</button></h2>
    ${open.length ? `<div class="list card tight">${open.slice(0, 4).map(shopRow).join('')}${open.length > 4 ? `<button class="list-item more-row" data-act="shopping"><span class="main small muted">+ ${open.length - 4} weitere</span></button>` : ''}</div>`
      : `<button class="card empty shop-empty" data-act="shopping"><div class="big">🛒</div>Nichts zu besorgen. <span class="link" style="color:var(--accent);font-weight:650">Etwas hinzufügen</span></button>`}
    <div class="list card tight priv-lists">
      ${priv.map((l) => { const n = shopOpen(l.id).length; return `<button class="list-item" data-act="shopping" data-v="${l.id}"><span class="priv-ico">🔒</span><span class="main"><span class="title">${esc(listTitle(l))}</span><span class="sub">${n ? `${plural(n, 'Sache', 'Sachen')} zu besorgen` : 'Nichts zu besorgen'}</span></span><span class="av-stack">${(listOthers(l).length ? listOthers(l) : [state.me]).slice(0, 3).map((id) => avatar(id, 24)).join('')}</span></button>`; }).join('')}
      <button class="list-item priv-new" data-act="shop-private-new"><span class="priv-ico">${I.plus}</span><span class="main title">Private Einkaufsliste anlegen</span></button>
    </div>`;
}
/** Private Liste anlegen: Personen auswählen */
function privateListPicker() {
  const others = membersSorted().filter((m) => m.id !== state.me);
  openSheet({
    title: '🔒 Private Einkaufsliste',
    html: `<form id="pf"><p class="small muted" style="margin-top:0">Leg eine Liste nur für dich an oder wähle Personen aus. Nur ihr seht die Liste und bekommt Bescheid, wenn etwas dazukommt.</p>
      <div class="list card tight pick-list"><label class="list-item pick-row pick-solo"><input type="checkbox" value="" id="p-solo">${avatar(state.me, 32)}<span class="main title">Nur für mich<span class="sub" style="display:block">Deine eigene Liste, niemand sonst sieht sie</span></span></label></div>
      ${others.length ? '<div class="group-label" style="margin-top:12px">Oder gemeinsam mit</div>' : ''}
      <div class="list card tight pick-list">${others.map((m) => `<label class="list-item pick-row"><input type="checkbox" value="${m.id}">${avatar(m.id, 32)}<span class="main title">${nameHtml(m.id, dn(m.id))}</span></label>`).join('')}</div>
      <div class="sheet-actions"><button class="btn primary block" type="submit">Liste anlegen</button></div></form>`,
    onMount: (api) => {
      const solo = $('#p-solo', api.el), people = () => $$('#pf input:not(#p-solo)', api.el);
      // „Nur für mich“ und Personen schließen sich gegenseitig aus
      solo.addEventListener('change', () => { if (solo.checked) people().forEach((x) => { x.checked = false; }); });
      people().forEach((x) => x.addEventListener('change', () => { if (x.checked) solo.checked = false; }));
      $('#pf', api.el).onsubmit = (e) => {
        e.preventDefault();
        const ids = people().filter((x) => x.checked).map((x) => x.value);
        if (!ids.length && !solo.checked) return toast('Bitte „Nur für mich“ oder mindestens eine Person auswählen');
        api.close();
        setTimeout(() => openPrivateList(ids), 150);
      };
    },
  });
}
/** Private Liste mit diesen Personen öffnen (wird beim ersten Mal angelegt) */
function openPrivateList(ids) {
  let l = findPrivList(ids);
  if (!l) {
    const id = addDoc('shopping', { kind: 'list', members: [...new Set([state.me, ...ids])].sort(), createdBy: state.me, createdAt: Date.now() });
    l = shopList(id) || { id };
  }
  shoppingSheet(l.id);
}
function shoppingSheet(listId = null) {
  const lst = () => shopList(listId);
  const html = () => {
    if (listId && !lst()) return '<div class="empty"><div class="big">🗑️</div>Diese Liste wurde gelöscht.</div>';
    const open = shopOpen(listId), done = shopDone(listId), key = `shopdone-${listId || 'haus'}`;
    return `${open.length ? `<div class="list card tight">${open.map(shopRow).join('')}</div>` : '<div class="empty"><div class="big">🛒</div>Gerade fehlt nichts.</div>'}
      ${done.length ? `<div class="group-label" style="margin-top:16px">Besorgt · ${done.length}</div><div class="list card tight">${showPart(key, done, 10).map(shopRow).join('')}</div>${moreLess(key, done.length, 10)}
        <div class="center" style="margin-top:10px"><button class="btn sm" data-act="shop-clear" data-v="${listId || ''}">Besorgtes aufräumen</button></div>` : ''}
      ${listId ? `<div class="center" style="margin-top:14px"><button class="btn sm danger-soft" data-act="shop-list-del" data-v="${listId}">Private Liste löschen</button></div>` : ''}`;
  };
  const l0 = lst();
  openSheet({
    title: listId ? `🔒 ${l0 ? listTitle(l0) : 'Private Liste'}` : '🛒 Einkaufsliste',
    html: `${listId ? `<p class="small muted" style="margin:0 4px 12px">🔒 Privat · ${l0 && !listOthers(l0).length ? 'nur du siehst diese Liste.' : `nur ${esc(l0 ? [...listOthers(l0).map((id) => dn(id)), 'du'].join(', ') : 'ihr')} seht diese Liste.`}</p>` : ''}
      <form class="shop-add" id="sf"><input id="s-in" maxlength="80" placeholder="${listId ? 'Was fehlt? z. B. Kaffee, Milch …' : 'Was fehlt fürs Haus? z. B. Streusalz, Glühbirne …'}" autocomplete="off" enterkeyhint="done"><button class="btn primary" type="submit">${I.plus}</button></form>
      <div id="sl">${html()}</div>`,
    refresh: (api) => { const l = $('#sl', api.el); const h = html(); if (l._last !== h) { l._last = h; l.innerHTML = h; } },
    onMount: (api) => {
      $('#sf', api.el).onsubmit = (e) => {
        e.preventDefault();
        const inp = $('#s-in', api.el), text = inp.value.trim().slice(0, 80);
        if (!text) return;
        if (listId && !lst()) return toast('Diese Liste wurde gelöscht');
        if (shopOpen(listId).some((x) => x.text.toLowerCase() === text.toLowerCase())) { toast('Steht schon auf der Liste 👍'); inp.value = ''; return; }
        addDoc('shopping', { text, by: state.me, createdAt: Date.now(), done: false, ...(listId ? { list: listId } : {}) });
        if (listId && listOthers(lst()).length) emit('shopping', { title: `🔒 ${myName()} hat etwas auf eure private Einkaufsliste gesetzt`, body: text, to: listOthers(lst()), tab: 'home', tag: `shopping-${listId}` });
        else emit('shopping', { title: `🛒 ${myName()} hat etwas auf die Einkaufsliste gesetzt`, body: text, tab: 'home', tag: 'shopping' });
        inp.value = ''; haptic(8);
      };
    },
  });
}

/* ─── Verleih-Liste ───────────────────────────────────────────────────────── */
const loansOpen = () => state.loans.filter((x) => !x.returned).sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
const myLoans = () => loansOpen().filter((x) => x.owner === state.me || x.borrower === state.me);
function loanRow(x) {
  const days = Math.floor((Date.now() - (x.createdAt || Date.now())) / 864e5);
  const who = x.owner === state.me ? `Du → ${esc(nameOf(x.borrower))}` : x.borrower === state.me ? `${esc(nameOf(x.owner))} → dir` : `${esc(nameOf(x.owner))} → ${esc(nameOf(x.borrower))}`;
  return `<div class="list-item loan-item ${x.returned ? 'done' : ''}">
    <span class="loan-ico">${x.returned ? '✅' : '🔁'}</span>
    <div class="main"><div class="title">${esc(x.item)}</div><div class="sub">${who} · ${x.returned ? `zurück ${relTime(x.returnedAt)}` : days ? `seit ${plural(days, 'Tag', 'Tagen')}` : 'seit heute'}${!x.returned && days >= 7 ? ' · <span style="color:var(--danger)">schon über eine Woche</span>' : ''}</div></div>
    ${!x.returned && (x.owner === state.me || x.borrower === state.me) ? `<button class="btn sm" data-act="loan-back" data-id="${x.id}">Zurück</button>` : ''}
    ${x.returned && (x.owner === state.me || x.borrower === state.me) ? `<button class="icon-btn" data-act="loan-del" data-id="${x.id}" aria-label="Entfernen">${I.close}</button>` : ''}
  </div>`;
}
function loansSheet() {
  let dir = 'lent';
  const html = () => {
    const open = loansOpen(), back = state.loans.filter((x) => x.returned).sort((a, b) => (b.returnedAt || 0) - (a.returnedAt || 0));
    return `${open.length ? `<div class="group-label">Gerade verliehen · ${open.length}</div><div class="list card tight">${open.map(loanRow).join('')}</div>` : '<div class="empty"><div class="big">🔁</div>Gerade ist nichts verliehen.</div>'}
      ${back.length ? `<div class="group-label" style="margin-top:16px">Zurückgegeben</div><div class="list card tight">${showPart('loanback', back, 5).map(loanRow).join('')}</div>${moreLess('loanback', back.length, 5)}` : ''}`;
  };
  const others = membersSorted().filter((m) => m.id !== state.me);
  openSheet({
    title: '🔁 Verleih-Liste',
    html: `<form id="lf" class="card loan-form">
        ${segmented([['lent', 'Ich verleihe'], ['borrowed', 'Ich leihe mir']], dir, 'noop')}
        <div class="field"><label for="l-item">Was?</label><input id="l-item" maxlength="60" placeholder="z. B. Bohrmaschine, Leiter, Raclette …" required></div>
        <div class="field"><label for="l-who" id="l-wholabel">An wen?</label><select id="l-who">${others.map((m) => `<option value="${m.id}">${esc(m.emoji || '')} ${esc(dn(m.id))}</option>`).join('')}</select></div>
        <button class="btn primary block" type="submit" ${others.length ? '' : 'disabled'}>Eintragen</button>
        <p class="small muted" style="margin:8px 2px 0">Nach einer Woche erinnert die App automatisch ans Zurückgeben.</p>
      </form>
      <div id="ll" style="margin-top:16px">${html()}</div>`,
    refresh: (api) => { const l = $('#ll', api.el); const h = html(); if (l._last !== h) { l._last = h; l.innerHTML = h; } },
    onMount: (api) => {
      const f = $('#lf', api.el);
      f.addEventListener('click', (e) => {
        const b = e.target.closest('.seg [data-v]');
        if (!b) return;
        dir = b.dataset.v;
        $('#l-wholabel', f).textContent = dir === 'lent' ? 'An wen?' : 'Von wem?';
      });
      f.onsubmit = (e) => {
        e.preventDefault();
        const item = $('#l-item', f).value.trim().slice(0, 60), other = $('#l-who', f).value;
        if (!item || !other) return;
        const owner = dir === 'lent' ? state.me : other, borrower = dir === 'lent' ? other : state.me;
        addDoc('loans', { item, owner, borrower, by: state.me, createdAt: Date.now(), returned: false });
        emit('loan', { title: dir === 'lent' ? `🔁 ${myName()} hat dir etwas geliehen` : `🔁 ${myName()} hat sich etwas von dir geliehen`, body: item, to: [other], tab: 'house', tag: `loan-${item}` });
        $('#l-item', f).value = '';
        toast(dir === 'lent' ? `🔁 ${item} an ${dn(other)} verliehen` : `🔁 ${item} von ${dn(other)} geliehen`);
      };
    },
  });
}
/** Dauerhaft auf der Startseite: alles, was gerade verliehen ist */
/* ═══════════════════════════════════════════════════════════════════════════
   Mängelmelder: Kaputtes im Haus mit Foto melden, Status gemeldet → in Arbeit → erledigt.
   Eintrag: { title, place, desc, photo (kleines JPEG als data-URL, bleibt dauerhaft), status, by, createdAt, statusAt, statusBy }
   Status ändern darf die Hausverwaltung (Gründer:in); melden und eigene offene Meldungen löschen alle.
   ═══════════════════════════════════════════════════════════════════════════ */
const DEFECT_ST = { open: ['🆕', 'Gemeldet'], doing: ['🛠️', 'In Arbeit'], done: ['✅', 'Erledigt'] };
const defectsOpen = () => state.defects.filter((x) => x.status !== 'done').sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
const defectsAll = () => [...state.defects].sort((a, b) => (a.status === 'done') - (b.status === 'done') || (b.createdAt || 0) - (a.createdAt || 0));
const canManageDefects = () => !!state.me; // gesammelt fürs ganze Haus: jede:r darf den Stand aktualisieren
function defectRow(x) {
  const [ico, lbl] = DEFECT_ST[x.status];
  return `<button class="list-item defect-item ${x.status}" data-act="defect-open" data-id="${x.id}">
    ${x.photo ? `<img class="defect-thumb" src="${x.photo}" alt="">` : '<span class="defect-thumb ph">🔧</span>'}
    <div class="main"><div class="title">${esc(x.title)}</div><div class="sub">${x.place ? `${esc(x.place)} · ` : ''}${relTime(x.createdAt)}</div><span class="defect-st ${x.status}">${ico} ${lbl}</span></div>
    <span class="chev">${I.chev}</span></button>`;
}
/** Startseite: nur sichtbar, solange etwas offen ist */
/** Startseite (direkt über „Wünsche & Anregungen“): immer sichtbar, mit den offenen Meldungen */
function defectsCard() {
  const open = defectsOpen(), all = state.defects.length;
  return `<h2 class="section-title">🔧 Mängelmelder <button class="link" data-act="defects">Alle${all ? ` (${all})` : ''}</button></h2>
    <div class="card fb-card">
      <p class="small muted" style="margin:0 2px 10px">${open.length ? `${plural(open.length, 'offener Mangel', 'offene Mängel')} im Haus. Jede:r kann den Stand aktualisieren.` : 'Etwas ist kaputt oder funktioniert nicht? Hier melden, alle im Haus sehen es.'}</p>
      <div class="fb-actions"><button class="btn sm" data-act="defect-new">🔧 Mangel melden</button></div>
      ${open.length ? `<div class="list tight fb-list">${open.slice(0, 3).map(defectRow).join('')}</div>` : ''}
      ${open.length > 3 ? `<button class="link fb-more" data-act="defects">+ ${open.length - 3} weitere offene</button>` : ''}
    </div>`;
}
function defectsSheet() {
  const body = () => {
    const all = defectsAll();
    return all.length ? `<div class="list card tight">${all.map(defectRow).join('')}</div>`
      : '<div class="card empty"><div class="big">🔧</div>Keine Mängel gemeldet. Alles heil im Haus! 🎉</div>';
  };
  openSheet({
    title: '🔧 Mängelmelder',
    html: `<p class="small muted" style="margin:0 0 12px">Etwas ist kaputt oder funktioniert nicht? Melde es hier mit Foto. Alle Meldungen werden hier gesammelt, und jede:r im Haus kann den Stand aktualisieren.</p>
      <button class="btn primary block" data-act="defect-new" style="margin-bottom:14px">🔧 Mangel melden</button>
      <div id="dfl">${body()}</div>`,
    refresh: (api) => { $('#dfl', api.el).innerHTML = body(); },
  });
}
/** Foto für eine Meldung verkleinern (max. 1000 px, JPEG) → data-URL */
async function defectPhoto(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
    for (const [max, q] of [[1000, 0.72], [800, 0.6], [600, 0.5]]) {
      const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement('canvas');
      c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      const d = c.toDataURL('image/jpeg', q);
      if (d.length < 600_000) return d;
    }
    throw new Error('Foto zu groß');
  } finally { URL.revokeObjectURL(url); }
}
function defectSheet() {
  let photo = '';
  openSheet({
    title: '🔧 Mangel melden',
    html: `<form id="dff">
      <div class="field"><label for="df-t">Was ist kaputt?</label><input id="df-t" maxlength="80" required placeholder="z. B. Wasserhahn tropft, Flurlicht geht nicht"></div>
      <div class="field"><label for="df-p">Wo?</label><input id="df-p" maxlength="60" placeholder="z. B. Bad 1. OG, Treppenhaus, Keller"></div>
      <div class="field"><label for="df-d">Beschreibung</label><textarea id="df-d" maxlength="1000" placeholder="optional: seit wann, wie schlimm …"></textarea></div>
      <label class="btn block defect-photo-btn" id="df-pl">📷 Foto hinzufügen<input type="file" id="df-f" accept="image/*" hidden></label>
      <div id="df-prev" class="defect-prev" hidden></div>
      <div class="sheet-actions"><button class="btn primary" type="submit">Melden</button></div>
    </form>`,
    onMount: (api) => {
      const f = $('#dff', api.el);
      $('#df-f', f).onchange = async (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        try {
          photo = await defectPhoto(file);
          $('#df-prev', f).hidden = false;
          $('#df-prev', f).innerHTML = `<img src="${photo}" alt="Foto"><button type="button" class="icon-btn" data-df-x aria-label="Foto entfernen">✕</button>`;
          $('#df-pl', f).firstChild.textContent = '📷 Anderes Foto';
        } catch { toast('⚠️ Das Foto konnte nicht geladen werden'); }
      };
      f.addEventListener('click', (e) => { if (e.target.closest('[data-df-x]')) { photo = ''; $('#df-prev', f).hidden = true; $('#df-prev', f).innerHTML = ''; $('#df-f', f).value = ''; } });
      f.onsubmit = (e) => {
        e.preventDefault();
        const title = $('#df-t', f).value.trim();
        if (!title) return toast('Bitte kurz beschreiben, was kaputt ist');
        const place = $('#df-p', f).value.trim();
        addDoc('defects', { title, place, desc: $('#df-d', f).value.trim(), photo, status: 'open', by: state.me, createdAt: Date.now() });
        emit('defect', { title: `🔧 Neuer Mangel gemeldet`, body: `${title}${place ? ` · ${place}` : ''}`, to: null, tab: 'house', tag: `defect-${title}` });
        toast('🔧 Danke, der Mangel ist gemeldet'); haptic(10);
        api.close();
      };
    },
  });
}
function defectView(id) {
  const body = () => {
    const x = state.defects.find((y) => y.id === id);
    if (!x) return '<p class="muted">Diese Meldung gibt es nicht mehr.</p>';
    const steps = ['open', 'doing', 'done'];
    return `${x.photo ? `<img class="defect-img" src="${x.photo}" alt="Foto vom Mangel">` : ''}
      ${canManageDefects() ? '' : `<div class="defect-steps">${steps.map((k) => `<span class="${k === x.status ? 'on' : steps.indexOf(k) < steps.indexOf(x.status) ? 'past' : ''}">${DEFECT_ST[k][0]} ${DEFECT_ST[k][1]}</span>`).join('<i></i>')}</div>`}
      ${x.place ? `<p style="margin:10px 0 4px">📍 <b>${esc(x.place)}</b></p>` : ''}
      ${x.desc ? `<p class="small" style="white-space:pre-wrap;margin:6px 0">${esc(x.desc)}</p>` : ''}
      <p class="small muted">Gemeldet von ${x.by === state.me ? 'dir' : esc(nameOf(x.by))} · ${esc(fmtLong(iso(new Date(x.createdAt))))}${x.statusAt ? ` · zuletzt aktualisiert ${relTime(x.statusAt)}${x.statusBy ? ` von ${x.statusBy === state.me ? 'dir' : esc(nameOf(x.statusBy))}` : ''}` : ''}</p>
      ${canManageDefects() ? `<div class="field"><span class="label">Status ändern</span>${segmented(steps.map((k) => [k, `${DEFECT_ST[k][0]} ${DEFECT_ST[k][1]}`]), x.status, 'noop')}</div>` : ''}
      ${x.by === state.me || houseAdmin() === state.me ? `<div class="sheet-actions"><button class="btn danger-soft" data-df-del>${I.trash}Löschen</button></div>` : ''}`;
  };
  const x0 = state.defects.find((y) => y.id === id);
  if (!x0) return toast('Diese Meldung gibt es nicht mehr');
  openSheet({
    title: `🔧 ${x0.title}`,
    html: `<div id="dfv">${body()}</div>`,
    refresh: (api) => { $('#dfv', api.el).innerHTML = body(); },
    onMount: (api) => api.body.addEventListener('click', async (e) => {
      const x = state.defects.find((y) => y.id === id);
      if (!x) return;
      const seg = e.target.closest('.seg [data-v]');
      if (seg && canManageDefects() && seg.dataset.v !== x.status) {
        const st = seg.dataset.v;
        mutate('defects', id, (y) => ({ ...y, status: st, statusAt: Date.now(), statusBy: state.me }));
        haptic(8); toast(`${DEFECT_ST[st][0]} ${DEFECT_ST[st][1]}`);
        if (x.by !== state.me) emit('defect', { title: `${DEFECT_ST[st][0]} Dein Mangel: ${DEFECT_ST[st][1]}`, body: `${x.title} · aktualisiert von ${myName()}${st === 'done' ? ' · Danke fürs Melden!' : ''}`, to: [x.by], tab: 'house', tag: `defect-${id}` });
      }
      if (e.target.closest('[data-df-del]') && await confirmSheet(`„${x.title}“ löschen?`)) { removeDoc('defects', id); api.close(); }
    }),
  });
}

/* ═══════════════════════════════════════════════════════════════════════════
   Wetter (Open-Meteo, ohne Schlüssel) mit freundlichen Hinweisen fürs Haus:
   Glätte → Gehweg und Einfahrt streuen, Regen → Schirm, Sturm → Tonnen sichern, Hitze → trinken.
   Ort gilt fürs ganze Haus (state.house.weather = { name, lat, lon }), sonst nur auf diesem Gerät (LS wx.loc).
   ═══════════════════════════════════════════════════════════════════════════ */
const WX_CODES = {
  0: ['☀️', 'Sonnig', '🌙', 'Klar'], 1: ['🌤️', 'Überwiegend sonnig', '🌙', 'Überwiegend klar'], 2: ['⛅', 'Teils bewölkt', '☁️', 'Teils bewölkt'], 3: ['☁️', 'Bedeckt'],
  45: ['🌫️', 'Nebel'], 48: ['🌫️', 'Reifnebel'], 51: ['🌦️', 'Leichter Niesel'], 53: ['🌦️', 'Nieselregen'], 55: ['🌧️', 'Starker Niesel'],
  56: ['🌧️', 'Gefrierender Niesel'], 57: ['🌧️', 'Gefrierender Niesel'], 61: ['🌦️', 'Leichter Regen'], 63: ['🌧️', 'Regen'], 65: ['🌧️', 'Starker Regen'],
  66: ['🧊', 'Gefrierender Regen'], 67: ['🧊', 'Gefrierender Regen'], 71: ['🌨️', 'Leichter Schneefall'], 73: ['🌨️', 'Schneefall'], 75: ['❄️', 'Starker Schneefall'], 77: ['🌨️', 'Schneegriesel'],
  80: ['🌦️', 'Regenschauer'], 81: ['🌧️', 'Regenschauer'], 82: ['⛈️', 'Heftige Schauer'], 85: ['🌨️', 'Schneeschauer'], 86: ['❄️', 'Starke Schneeschauer'],
  95: ['⛈️', 'Gewitter'], 96: ['⛈️', 'Gewitter mit Hagel'], 99: ['⛈️', 'Gewitter mit Hagel'],
};
const wxCode = (c, day = true) => { const x = WX_CODES[c] || ['🌡️', 'Wetter']; return day || !x[2] ? [x[0], x[1]] : [x[2], x[3]]; };
const wxLoc = () => state.house?.weather || LS.get('wx.loc');
let wxBusy = false;
const WX_URL = 'https://api.open-meteo.com/v1/forecast';
async function wxLoad(force = false) {
  const loc = wxLoc();
  if (!loc || wxBusy) return;
  const c = LS.get('wx.data');
  const key = `7d:${(+loc.lat).toFixed(2)},${(+loc.lon).toFixed(2)}`; // 7d: alte 3-Tage-Daten sofort ersetzen
  if (!force && c?.key === key && Date.now() - c.t < 10 * 60e3) return; // höchstens 10 Minuten alt, damit immer das echte Wetter zu sehen ist
  if (!navigator.onLine) return;
  wxBusy = true;
  try {
    const q = new URLSearchParams({ latitude: loc.lat, longitude: loc.lon, timezone: 'Europe/Berlin', forecast_days: '8', past_days: '1',
      current: 'temperature_2m,apparent_temperature,weather_code,is_day,wind_speed_10m',
      hourly: 'temperature_2m,precipitation_probability,precipitation,snowfall,weather_code,wind_gusts_10m,is_day',
      daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,wind_gusts_10m_max,uv_index_max' });
    const r = await fetch(`${WX_URL}?${q}`);
    if (!r.ok) throw new Error(r.status);
    LS.set('wx.data', { key, t: Date.now(), d: await r.json() });
    render();
  } catch { /* offline oder Dienst weg: alter Stand bleibt */ } finally { wxBusy = false; }
}
/** Stunden ab jetzt als Liste [{ t (ms), temp, pp, pr, snow, code, gust, day }] */
function wxHours(d, from = Date.now(), n = 24) {
  const h = d?.hourly;
  if (!h?.time) return [];
  const out = [];
  for (let i = 0; i < h.time.length && out.length < n; i++) {
    const t = +new Date(h.time[i]);
    if (t + 3600e3 <= from) continue;
    out.push({ t, temp: h.temperature_2m[i], pp: h.precipitation_probability?.[i] ?? 0, pr: h.precipitation?.[i] ?? 0, snow: h.snowfall?.[i] ?? 0, code: h.weather_code[i], gust: h.wind_gusts_10m?.[i] ?? 0, day: h.is_day?.[i] !== 0 });
  }
  return out;
}
const hourOf = (t) => new Date(t).getHours();
/** Stunden zwischen zwei Zeitpunkten (auch zurückliegende, dank past_days) */
function wxRange(d, from, to) {
  const h = d?.hourly;
  if (!h?.time) return [];
  const out = [];
  for (let i = 0; i < h.time.length; i++) {
    const t = +new Date(h.time[i]);
    if (t + 3600e3 <= from || t > to) continue;
    out.push({ t, temp: h.temperature_2m[i], pp: h.precipitation_probability?.[i] ?? 0, pr: h.precipitation?.[i] ?? 0, snow: h.snowfall?.[i] ?? 0, code: h.weather_code[i], gust: h.wind_gusts_10m?.[i] ?? 0, day: h.is_day?.[i] !== 0 });
  }
  return out;
}
const WX_SNOW = [71, 73, 75, 77, 85, 86], WX_FREEZE = [56, 57, 66, 67];
const sum = (a) => a.reduce((x, y) => x + y, 0);
/** Freundliche Hinweise aus dem aktuellen Wetter, den letzten 12 Stunden und der Vorhersage (das Wichtigste zuerst) */
function wxHints(d, now = Date.now()) {
  const hrs = wxHours(d, now, 24), hints = [];
  if (!hrs.length) return hints;
  const H = new Date(now).getHours();
  const cur = d.current || {}, tNow = cur.temperature_2m ?? hrs[0].temp, codeNow = cur.weather_code ?? hrs[0].code;
  const past12 = wxRange(d, now - 12 * 3600e3, now - 1);
  const next18 = hrs.slice(0, 18), day = hrs.filter((x) => x.t < now + 14 * 3600e3 && hourOf(x.t) >= 6 && hourOf(x.t) <= 22);
  const evening = H >= 17;
  // ❄️ Schnee: fällt gerade, liegt noch (in den letzten 12 h gefallen und kalt) oder kommt bald
  const snowNow = WX_SNOW.includes(codeNow);
  const fell = sum(past12.map((x) => x.snow)), lying = snowNow || (fell >= 0.5 && tNow <= 2);
  const soon = next18.filter((x) => x.snow > 0), soonCm = sum(soon.map((x) => x.snow));
  if (lying) {
    const cm = Math.round(fell);
    hints.push(['❄️', 'Schnee schieben', `${snowNow ? 'Es schneit.' : `Es liegt Schnee${cm >= 1 ? ` (ca. ${cm} cm)` : ''}.`} Einfahrt und Gehweg müssen freigeschoben und gestreut werden.`, 'warn']);
  } else if (soonCm >= 0.2) {
    hints.push(['🌨️', 'Schnee im Anmarsch', `Es soll schneien${soonCm >= 1 ? ` (bis ${Math.round(soonCm)} cm)` : ''}. Einfahrt und Gehweg müssen dann freigeschoben werden, am besten den Schneeschieber schon bereitstellen.`, 'info']);
  }
  // 🧊 Eis: gefrierender Regen, oder es war nass und jetzt friert es
  const wetBefore = past12.some((x) => x.pr > 0.1 && !x.snow && x.temp > 0) || (fell > 0 && past12.some((x) => x.temp > 1));
  const iceNow = WX_FREEZE.includes(codeNow) || (tNow <= 0 && wetBefore);
  const slick = next18.filter((x) => x.temp <= 1 && (x.pr > 0 || WX_FREEZE.includes(x.code)) && !x.snow);
  const frost = next18.filter((x) => x.temp <= 0);
  if (iceNow) hints.push(['🧊', 'Eis an der Haustür', 'Der Weg zur Haustür und die Stufen müssen von Eis befreit und gestreut werden, damit niemand ausrutscht.', 'warn']);
  else if (slick.length) hints.push(['🧂', 'Glättegefahr', 'Es kann glatt werden. Gehweg, Einfahrt und der Weg zur Haustür müssen gestreut werden.', 'warn']);
  else if (frost.length && !lying) hints.push(['🥶', 'Frost', `Bis ${Math.round(Math.min(...frost.map((x) => x.temp)))} °C. Kurz prüfen, ob der Weg zur Haustür vereist ist, und das Eis bei Bedarf entfernen.`, 'info']);
  const thunder = next18.slice(0, 6).find((x) => x.code >= 95);
  if (codeNow >= 95 || thunder) hints.push(['⛈️', 'Gewitter', codeNow >= 95 ? 'Gerade gewittert es: Fenster zu und lieber drinnen bleiben.' : `Ab ca. ${hourOf(thunder.t)} Uhr können Gewitter kommen. Fenster schließen und Sachen draußen reinholen.`, 'warn']);
  const gust = Math.max(...next18.map((x) => x.gust));
  if (gust >= 60) hints.push(['🌬️', 'Sturmböen', `Bis ${Math.round(gust)} km/h: Mülltonnen, Fahrräder und Gartenmöbel sichern, Fenster zu.`, 'warn']);
  else if (gust >= 45) hints.push(['💨', 'Windig', 'Leichte Sachen draußen lieber reinholen.', 'info']);
  const wet = day.filter((x) => x.pp >= 50 && (x.pr > 0.1 || x.pp >= 70) && !x.snow && x.temp > 1);
  if (wxKind(codeNow) === 'rain' && tNow > 1 && !(wet.length && wet[0].t <= now + 3600e3)) hints.push(['☂️', 'Es regnet', 'Wer jetzt noch raus muss: Schirm nicht vergessen!', 'info']);
  else if (wet.length) {
    const t0 = wet[0].t;
    hints.push(['☂️', 'Regenschirm einpacken', t0 <= now + 3600e3 ? 'Es regnet gerade oder gleich, Schirm nicht vergessen!' : `${iso(new Date(t0)) !== iso(new Date(now)) ? 'Morgen ab' : 'Ab'} ca. ${hourOf(t0)} Uhr wird es nass.`, 'info']);
  }
  const dly = d?.daily, i0 = dly?.time?.indexOf(iso(new Date(now))) ?? -1;
  const tmax = i0 >= 0 ? dly.temperature_2m_max[i0] : null, uv = i0 >= 0 ? dly.uv_index_max?.[i0] : null;
  if (tmax != null && !evening) {
    if (tmax >= 30) hints.push(['🥵', 'Heiß heute', 'Viel trinken, morgens lüften und tagsüber Rollläden runter.', 'warn']);
    else if (tmax >= 26) hints.push(['🧃', 'Warm heute', 'Genug trinken nicht vergessen!', 'info']);
    if (uv >= 6) hints.push(['🧴', 'Starke Sonne', `UV-Index ${Math.round(uv)}: Sonnencreme lohnt sich.`, 'info']);
  }
  if (!hints.length && !evening && tmax != null && tmax >= 15 && day.every((x) => x.pp < 25)) hints.push(['🧺', 'Schönes Wetter', 'Perfekt zum Lüften oder Wäsche draußen trocknen.', 'good']);
  return hints;
}
/* Himmel wie in einer Wetter-App: Farbverlauf nach Wetterlage und Tageszeit, dazu bewegte Sonne, Sterne,
   Wolken, Regen, Schnee, Nebel oder Blitze. Die Animationen laufen über die Uhrzeit weiter (negative
   Verzögerung), damit beim Neuzeichnen der Startseite nichts springt. */
function wxKind(code) {
  if ([0, 1].includes(code)) return 'clear';
  if (code === 2) return 'partly';
  if (code === 3) return 'cloudy';
  if ([45, 48].includes(code)) return 'fog';
  if (WX_SNOW.includes(code)) return 'snow';
  if (code >= 95) return 'storm';
  if (code >= 51) return 'rain';
  return 'cloudy';
}
const rnd01 = (i, k) => { const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return x - Math.floor(x); };
const fxDelay = (dur, i) => `${-(((Date.now() / 1000) + rnd01(i, 9) * dur) % dur).toFixed(2)}s`;
/** Platzhalter im HTML (immer gleicher Text → die Startseite bleibt beim Neuzeichnen stehen);
 *  die bewegten Teile füllt hydrateFx() erst danach ein */
const wxFx = (kind, night, heavy) => `<span class="sky-fx" aria-hidden="true" data-fx="${kind}|${night ? 1 : 0}|${heavy ? 1 : 0}"></span>`;
// Animationen nur laufen lassen, solange der Himmel zu sehen ist (spart Akku und hält das Scrollen flüssig)
const fxSeen = 'IntersectionObserver' in window
  ? new IntersectionObserver((es) => es.forEach((e) => e.target.classList.toggle('fx-off', !e.isIntersecting)))
  : null;
function hydrateFx(root = document) {
  for (const el of root.querySelectorAll('.sky-fx[data-fx]:empty')) {
    const [kind, night, heavy] = el.dataset.fx.split('|');
    el.innerHTML = wxFxInner(kind, night === '1', heavy === '1');
    fxSeen?.observe(el);
  }
}
function wxFxInner(kind, night, heavy) {
  let h = '';
  if (kind === 'clear' || kind === 'partly') {
    if (night) {
      h += `<span class="fx-stars">${Array.from({ length: 26 }, (_, i) => `<i style="left:${(rnd01(i, 1) * 100).toFixed(1)}%;top:${(rnd01(i, 2) * 70).toFixed(1)}%;--s:${(1 + rnd01(i, 3) * 1.6).toFixed(1)}px;animation-delay:${fxDelay(4, i)}"></i>`).join('')}</span><i class="fx-moon"></i>`;
    } else h += '<i class="fx-sun"></i>';
  }
  const clouds = { partly: 2, cloudy: 4, rain: 4, snow: 3, storm: 4, fog: 2 }[kind] || 0;
  for (let i = 0; i < clouds; i++) {
    const dur = 70 + rnd01(i, 4) * 60;
    h += `<i class="fx-cloud" style="top:${(-14 + rnd01(i, 5) * 46).toFixed(0)}%;--w:${(150 + rnd01(i, 6) * 140).toFixed(0)}px;--o:${(0.35 + rnd01(i, 7) * 0.4).toFixed(2)};animation-duration:${dur.toFixed(0)}s;animation-delay:${fxDelay(dur, i)}"></i>`;
  }
  if (kind === 'fog') h += '<i class="fx-fog"></i><i class="fx-fog b"></i>';
  if (kind === 'rain' || kind === 'storm') {
    const n = heavy || kind === 'storm' ? 46 : 26;
    h += `<span class="fx-rain">${Array.from({ length: n }, (_, i) => { const dur = 0.55 + rnd01(i, 8) * 0.35; return `<i style="left:${(rnd01(i, 1) * 104 - 2).toFixed(1)}%;--l:${(12 + rnd01(i, 2) * 14).toFixed(0)}px;opacity:${(0.35 + rnd01(i, 3) * 0.5).toFixed(2)};animation-duration:${dur.toFixed(2)}s;animation-delay:${fxDelay(dur, i)}"></i>`; }).join('')}</span>`;
  }
  if (kind === 'snow') {
    const n = heavy ? 48 : 30;
    h += `<span class="fx-snow">${Array.from({ length: n }, (_, i) => { const dur = 6 + rnd01(i, 8) * 6; return `<i style="left:${(rnd01(i, 1) * 100).toFixed(1)}%;--s:${(2.5 + rnd01(i, 2) * 4).toFixed(1)}px;--x:${(rnd01(i, 3) * 40 - 20).toFixed(0)}px;opacity:${(0.55 + rnd01(i, 4) * 0.45).toFixed(2)};animation-duration:${dur.toFixed(1)}s;animation-delay:${fxDelay(dur, i)}"></i>`; }).join('')}</span>`;
  }
  if (kind === 'storm') h += '<i class="fx-flash"></i>';
  return h;
}
const wxSkyCls = (code, isDay) => `wx-sky sky-${wxKind(code)} ${isDay ? 'day' : 'night'}`;
function wxSkyHead(d, loc, big = false) {
  const cur = d.current, isDay = cur.is_day !== 0, [, txt] = wxCode(cur.weather_code, isDay);
  const i0 = d.daily?.time?.indexOf(today()) ?? -1;
  const hl = i0 >= 0 ? `H:${Math.round(d.daily.temperature_2m_max[i0])}° T:${Math.round(d.daily.temperature_2m_min[i0])}°` : '';
  const hrs = wxHours(d, Date.now(), big ? 12 : 6);
  const strip = hrs.map((x, i) => `<div><span>${i === 0 ? 'Jetzt' : String(hourOf(x.t)).padStart(2, '0')}</span><span class="wx-si">${wxCode(i === 0 ? cur.weather_code : x.code, i === 0 ? isDay : x.day)[0]}</span>${x.pp >= 30 && i ? `<span class="wx-spp">${Math.round(x.pp / 10) * 10}%</span>` : ''}<b>${Math.round(i === 0 ? cur.temperature_2m : x.temp)}°</b></div>`).join('');
  return `${wxFx(wxKind(cur.weather_code), !isDay, [65, 67, 75, 82, 86].includes(cur.weather_code))}
    <div class="wx-head">
      <div class="wx-hl-l"><div class="wx-loc">${esc(loc.name)} <svg viewBox="0 0 24 24" width="11" height="11" fill="currentColor" aria-hidden="true"><path d="M21 3 3 10.5l7.5 3 3 7.5z"/></svg></div><div class="wx-big">${Math.round(cur.temperature_2m)}°</div></div>
      <div class="wx-hl-r"><div class="wx-cond">${txt}</div><div class="wx-hlt">${big ? `Gefühlt ${Math.round(cur.apparent_temperature)}° · ` : ''}${hl}</div></div>
    </div>
    <div class="wx-strip ${big ? 'big' : ''}">${strip}</div>`;
}
/** Wenn es nichts zu tun gibt: ein ruhiger Gruß passend zu Tageszeit und Wetter (mit Ausblick auf den Morgen) */
function wxCalm(d, now = Date.now()) {
  const H = new Date(now).getHours(), cur = d.current || {};
  const cond = wxCode(cur.weather_code, cur.is_day !== 0)[1];
  const raining = wxKind(cur.weather_code) === 'rain';
  const t = Math.round(cur.temperature_2m);
  const morning = wxHours(d, now, 24).find((x) => hourOf(x.t) === 7 && x.t > now);
  const outlook = morning ? ` ${H < 5 ? 'Heute früh' : 'Morgen früh'}: ${Math.round(morning.temp)}°, ${wxCode(morning.code, true)[1]}.` : '';
  const ok = raining ? 'Nichts zu streuen.' : 'Nichts zu streuen, kein Schirm nötig.';
  if (H >= 22 || H < 5) return ['🌙', 'Ruhige Nacht', `Draußen ${t}° · ${cond}. ${ok}${outlook} Schlaft gut!`, 'night'];
  if (H >= 17) return ['🌆', 'Entspannter Abend', `Draußen ${t}° · ${cond}. ${ok}${outlook} Schönen Abend euch!`, 'eve'];
  if (H < 11) return ['☕', 'Entspannter Morgen', `Draußen ${t}° · ${cond}. ${ok} Guten Start in den Tag!`, 'day'];
  return ['😊', 'Alles entspannt', `Draußen ${t}° · ${cond}. ${ok} Schönen Tag euch!`, 'day'];
}
function weatherCard() {
  const loc = wxLoc();
  if (!loc) {
    if (LS.get('wx.skip')) return '';
    return `<div class="card wx-setup"><span class="wx-ico">🌤️</span><div class="main"><b>Wetter für euer Haus</b><div class="small muted">Mit Hinweisen, ob Schnee geschoben, gestreut oder ein Schirm gebraucht wird.</div>
      <div class="wx-setup-btns"><button class="btn sm primary" data-act="weather">Ort festlegen</button><button class="btn sm ghost" data-wx-skip>Nein danke</button></div></div></div>`;
  }
  wxLoad();
  const d = LS.get('wx.data')?.d;
  if (!d?.current) return `<button class="wx-card wx-sky sky-partly day" data-act="weather">${wxFx('partly', false)}<div class="wx-head"><div class="wx-hl-l"><div class="wx-loc">${esc(loc.name)}</div><div class="wx-big">--°</div></div><div class="wx-hl-r"><div class="wx-cond">Wetter wird geladen …</div></div></div></button>`;
  const hints = wxHints(d);
  return `<button class="wx-card ${wxSkyCls(d.current.weather_code, d.current.is_day !== 0)}" data-act="weather" aria-label="Wetter in ${esc(loc.name)}">
    ${wxSkyHead(d, loc)}
    ${hints.length ? `<div class="wx-hints">${hints.slice(0, 2).map(([e, t, b, k]) => `<div class="wx-tip ${k}"><span class="wx-tip-ico">${e}</span><div><b>${esc(t)}</b><div class="wx-tip-txt">${esc(b)}</div></div></div>`).join('')}${hints.length > 2 ? `<div class="wx-more">+ ${plural(hints.length - 2, 'weiterer Hinweis', 'weitere Hinweise')}</div>` : ''}</div>` : ''}
  </button>`;
}
function weatherSheet() {
  const body = () => {
    const loc = wxLoc(), d = LS.get('wx.data')?.d;
    const where = `<div class="field"><span class="label">Ort ${state.house?.weather ? '(fürs ganze Haus)' : ''}</span>
      <form id="wx-f" class="wx-search"><input id="wx-q" placeholder="Stadt oder PLZ, z. B. Leipzig" value="" autocomplete="off"><button class="btn sm primary">Suchen</button></form>
      <div id="wx-res"></div>
      <button class="btn sm ghost" data-wx-geo style="margin-top:8px">📍 Meinen Standort verwenden</button></div>`;
    if (!loc) return `<p class="small muted" style="margin:0 0 10px">Wo steht euer Haus? Der Ort gilt dann für alle im Haus.</p>${where}`;
    if (!d?.current) return `<p>📍 <b>${esc(loc.name)}</b></p><p class="muted">Wetter wird geladen …</p>${where}`;
    const hints = wxHints(d);
    const dl = d.daily || {}, days = (dl.time || []).map((t, i) => ({ t, code: dl.weather_code[i], max: dl.temperature_2m_max[i], min: dl.temperature_2m_min[i], pp: dl.precipitation_probability_max?.[i] })).filter((x) => x.t >= today());
    return `<div class="wx-card wx-sheet-sky ${wxSkyCls(d.current.weather_code, d.current.is_day !== 0)}">${wxSkyHead(d, loc, true)}</div>
      <div class="wx-notes">${(hints.length ? hints : [wxCalm(d)]).map(([e, t, b]) => `<div class="card wx-note"><span class="wx-note-ico">${e}</span><div><b>${esc(t)}</b><div class="small muted">${esc(b)}</div></div></div>`).join('')}</div>
      <h3 class="wx-h">Nächste 7 Tage</h3>
      <div class="list card tight">${days.map((x) => `<div class="list-item wx-day"><span class="wx-ico">${wxCode(x.code)[0]}</span><div class="main"><div class="title">${x.t === today() ? 'Heute' : esc(fmtDay(x.t))}</div><div class="sub">${wxCode(x.code)[1]}${x.pp >= 20 ? ` · 💧 ${x.pp}%` : ''}</div></div><b>${Math.round(x.max)}° <span class="muted">${Math.round(x.min)}°</span></b></div>`).join('')}</div>
      <details class="wx-change"><summary>Ort ändern</summary>${where}</details>
      <p class="small muted" style="margin-top:12px">Wetterdaten: Open-Meteo.com</p>`;
  };
  const setLoc = async (loc) => {
    LS.del('wx.data'); LS.del('wx.skip');
    LS.set('wx.loc', loc);
    state.house = { ...(state.house || {}), weather: loc };
    try { await store.setHouse(state.house); } catch { /* bleibt dann nur auf diesem Gerät */ }
    toast(`📍 Wetter für ${loc.name}`); haptic(8);
    await wxLoad(true); render();
  };
  openSheet({
    title: '🌤️ Wetter',
    html: `<div id="wxb">${body()}</div>`,
    refresh: (api) => {
      if (api.el.contains(document.activeElement) && document.activeElement.id === 'wx-q') return;
      const h = body(), box = $('#wxb', api.el);
      if (h === box._h) return; // unverändert → nichts neu aufbauen
      box._h = h; box.innerHTML = h; hydrateFx(box);
    },
    onMount: (api) => {
      hydrateFx(api.el);
      wxLoad();
      api.body.addEventListener('submit', async (e) => {
        if (e.target.id !== 'wx-f') return;
        e.preventDefault();
        const q = $('#wx-q', api.el).value.trim(), res = $('#wx-res', api.el);
        if (q.length < 2) return;
        res.innerHTML = '<p class="small muted">Suche …</p>';
        try {
          const r = await fetch(`https://geocoding-api.open-meteo.com/v1/search?${new URLSearchParams({ name: q, count: '6', language: 'de', format: 'json' })}`);
          const j = await r.json();
          const list = (j.results || []).map((x) => ({ name: x.name, lat: x.latitude, lon: x.longitude, sub: [x.postcodes?.[0], x.admin1, x.country_code !== 'DE' ? x.country : ''].filter(Boolean).join(', ') }));
          res.innerHTML = list.length ? `<div class="list card tight" style="margin-top:8px">${list.map((x, i) => `<button type="button" class="list-item" data-wx-pick="${i}"><div class="main"><div class="title">${esc(x.name)}</div><div class="sub">${esc(x.sub)}</div></div></button>`).join('')}</div>` : '<p class="small muted">Nichts gefunden. Probier es mit einer anderen Schreibweise.</p>';
          res._list = list;
        } catch { res.innerHTML = '<p class="small muted">Gerade keine Verbindung. Versuch es gleich nochmal.</p>'; }
      });
      api.body.addEventListener('click', (e) => {
        const pick = e.target.closest('[data-wx-pick]');
        if (pick) { const x = $('#wx-res', api.el)._list?.[+pick.dataset.wxPick]; if (x) setLoc({ name: x.name, lat: +x.lat.toFixed(3), lon: +x.lon.toFixed(3) }); }
        if (e.target.closest('[data-wx-geo]')) {
          if (!navigator.geolocation) return toast('Standort ist auf diesem Gerät nicht verfügbar');
          navigator.geolocation.getCurrentPosition((p) => setLoc({ name: 'Unser Haus', lat: +p.coords.latitude.toFixed(3), lon: +p.coords.longitude.toFixed(3) }),
            () => toast('Standort nicht freigegeben. Such einfach nach eurer Stadt.'), { timeout: 10000, maximumAge: 600000 });
        }
      });
    },
  });
}
document.addEventListener('click', (e) => { if (e.target.closest('[data-wx-skip]')) { e.stopPropagation(); LS.set('wx.skip', 1); render(); } }, true);
setInterval(() => { if (document.visibilityState === 'visible' && state.tab === 'home') wxLoad(); }, 5 * 60e3);
document.addEventListener('visibilitychange', () => { if (!document.hidden) wxLoad(); });

function loansCard() {
  const open = loansOpen();
  return `<h2 class="section-title">🔁 Verliehen <button class="link" data-act="loans">${open.length ? 'Alle' : 'Eintragen'}</button></h2>
    ${open.length ? `<div class="list card tight">${showPart('homeloans', open, 3).map(loanRow).join('')}</div>${moreLess('homeloans', open.length, 3)}`
      : '<button class="card empty shop-empty" data-act="loans"><div class="big">🔁</div>Gerade ist nichts verliehen. <span class="link" style="color:var(--accent);font-weight:650">Etwas eintragen</span></button>'}`;
}
function loansHint() {
  const mine = myLoans();
  if (!mine.length) return '';
  const owe = mine.filter((x) => x.borrower === state.me);
  return `<button class="card loan-hint" data-act="loans"><span class="loan-ico">🔁</span><span class="main"><b>${owe.length ? `Du hast ${plural(owe.length, 'Sache', 'Sachen')} geliehen` : `Du hast ${plural(mine.length, 'Sache', 'Sachen')} verliehen`}</b>
    <span class="small muted">${esc(mine.slice(0, 3).map((x) => x.item).join(', '))}${mine.length > 3 ? ' …' : ''}</span></span><span class="chev">${I.chev}</span></button>`;
}

/* ─── Wochen-Champion ─────────────────────────────────────────────────────── */
function weekRange(offset = 0) {
  const mon = addDays(weekStart(today()), offset * 7);
  return { from: parseISO(mon).getTime(), to: parseISO(addDays(mon, 7)).getTime() };
}
/** Wochenrückblick dauerhaft auf der Startseite: diese Woche (ab Montag) und Vergleich zur Vorwoche */
function weekStats(offset) {
  const r = weekRange(offset), tasks = tasksRaw || state.tasks;
  const sum = (o) => Object.values(o).reduce((a, b) => a + b, 0);
  return {
    tasks: sum(weekPoints({ tasks, bins: [], ...r })),
    bins: sum(weekPoints({ tasks: [], bins: state.trash, ...r })),
    posts: state.feed.filter((p) => (p.createdAt || 0) >= r.from && (p.createdAt || 0) < r.to).length,
  };
}
function weekReviewCard() {
  const now = weekStats(0), prev = weekStats(-1);
  const mon = weekStart(today());
  const trend = (a, b) => (a > b ? `<span class="wr-trend up">▲ ${a - b}</span>` : a < b ? `<span class="wr-trend down">▼ ${b - a}</span>` : '<span class="wr-trend">± 0</span>');
  const tile = (ico, n, label, p) => `<div class="wr-tile"><div class="wr-ico">${ico}</div><div class="wr-n">${n}</div><div class="wr-l">${label}</div>${trend(n, p)}</div>`;
  return `<h2 class="section-title">📊 Wochenrückblick</h2>
    <div class="card wr-card">
      <div class="small muted wr-head">Diese Woche · seit ${esc(fmt(mon, { weekday: 'long', day: 'numeric', month: 'short' }))}</div>
      <div class="wr-tiles">
        ${tile('✅', now.tasks, now.tasks === 1 ? 'Aufgabe' : 'Aufgaben', prev.tasks)}
        ${tile('🗑️', now.bins, now.bins === 1 ? 'Tonne' : 'Tonnen', prev.bins)}
        ${tile('📌', now.posts, now.posts === 1 ? 'Beitrag' : 'Beiträge', prev.posts)}
      </div>
      <div class="small muted wr-foot">Vorwoche: ${prev.tasks} ${prev.tasks === 1 ? 'Aufgabe' : 'Aufgaben'} · ${prev.bins} ${prev.bins === 1 ? 'Tonne' : 'Tonnen'} · ${prev.posts} ${prev.posts === 1 ? 'Beitrag' : 'Beiträge'}</div>
    </div>`;
}
function championCard() {
  const pts = weekPoints({ tasks: tasksRaw || state.tasks, bins: state.trash, ...weekRange(0) });
  const rank = Object.entries(pts).filter(([id]) => member(id)).sort((a, b) => b[1] - a[1]);
  const last = Object.entries(weekPoints({ tasks: tasksRaw || state.tasks, bins: state.trash, ...weekRange(-1) })).filter(([id]) => member(id)).sort((a, b) => b[1] - a[1])[0];
  const medal = ['🥇', '🥈', '🥉'];
  return `<h2 class="section-title">🏆 Wochen-Champion</h2>
    <div class="card champ-card">
      ${rank.length ? rank.slice(0, 3).map(([id, n]) => { const place = rank.findIndex((r) => r[1] === n); /* Gleichstand → gleiche Medaille */
          return `<div class="champ-row"><span class="champ-medal">${medal[place] || ''}</span><span class="champ-av">${avatar(id, 34)}</span><span class="main">${nameHtml(id, id === state.me ? 'Du' : dn(id))}</span><b>${plural(n, 'Punkt', 'Punkte')}</b></div>`; }).join('')
        : '<div class="small muted center" style="padding:6px 0">Diese Woche ist noch alles offen. Wer erledigt die erste Aufgabe? 💪</div>'}
      <div class="small muted champ-foot">1 Punkt je erledigter Aufgabe und rausgestellter Tonne · zählt ab Montag${last ? ` · Letzte Woche: 🏆 ${esc(last[0] === state.me ? 'Du' : nameOf(last[0]))} (${last[1]})` : ''}</div>
    </div>`;
}

/* ═══════════════════════════════════════════════════════════════════════════
   Termine: gemeinsame und persönliche Termine (eigener Reiter)
   Eintrag: { title, date, time?, endTime?, location?, notes?, shared, by, members?, remind?, createdAt }
   Frühere Ereignisse aus dem Social Hub (Feed-Typ „event“) erscheinen hier als gemeinsame Termine.
   Gemeinsame Termine haben Zu- und Absagen (rsvp: { uid: 'yes' | 'maybe' | 'no' }).
   ═══════════════════════════════════════════════════════════════════════════ */
const REMIND = [['', 'Keine Erinnerung'], ['15m', '15 Minuten vorher'], ['1h', '1 Stunde vorher'], ['1d', 'Am Vortag um 18 Uhr']];
const apptVisible = (a) => a.shared || (a.members?.length ? a.members : [a.by]).includes(state.me);
/** Alle sichtbaren Termine als einheitliche Einträge */
function calItems() {
  const appts = state.appointments.filter((a) => a.date && apptVisible(a)).map((a) => ({ kind: 'appt', id: a.id, a, title: a.title, date: a.date, time: a.time || '', endTime: a.endTime || '', location: a.location || '', shared: !!a.shared, rsvp: a.shared ? a.rsvp || {} : null }));
  for (const p of state.feed) {
    const e = p.type === 'event' && p.event;
    if (e?.date) appts.push({ kind: 'event', id: p.id, title: e.title, date: e.date, time: e.time || '', endTime: e.endTime || '', location: e.location || '', shared: true, rsvp: e.rsvp || {} });
  }
  const f = state.apptFilter || 'all';
  return appts.filter((x) => f === 'all' || (f === 'shared' ? x.shared : !x.shared))
    .sort((a, b) => (a.date + (a.time || '00:00')).localeCompare(b.date + (b.time || '00:00')));
}
const apptTag = (x) => (x.shared ? '<span class="appt-tag sh">👥 Gemeinsam</span>' : '<span class="appt-tag pr">🔒 Persönlich</span>');
const apptWhen = (x) => `${x.time ? `${x.time}${x.endTime ? `–${x.endTime}` : ''} Uhr` : 'Ganztägig'}${x.location ? ` · ${x.location}` : ''}`;
function apptRow(x) {
  const d = parseISO(x.date);
  const yes = Object.keys(x.rsvp || {}).filter((k) => x.rsvp[k] === 'yes');
  return `<button class="list-item appt-item ${x.shared ? '' : 'mine'}" data-act="${x.kind === 'event' ? 'appt-ev' : 'appt-open'}" data-id="${x.id}">
    <div class="date-block appt-date"><div class="m">${esc(fmt(x.date, { month: 'short' }).replace('.', ''))}</div><div class="d">${d.getDate()}</div></div>
    <div class="main"><div class="title">${esc(x.title)}</div><div class="sub">${esc(fmt(x.date, { weekday: 'short' }))} · ${esc(apptWhen(x))}</div>${apptTag(x)}</div>
    ${yes.length ? `<span class="av-stack">${yes.slice(0, 3).map((id) => avatar(id, 22)).join('')}</span>` : ''}
    <span class="chev">${I.chev}</span></button>`;
}
/** Startseite: nächste Termine (gemeinsame + eigene), immer sichtbar */
function apptHomeCard() {
  const all = upcomingAll(99);
  return `<h2 class="section-title">Termine <button class="link" data-act="tab" data-v="termine">Kalender</button></h2>
    ${all.length ? `<div class="list card tight">${showPart('home-appts', all, 3).map(apptRow).join('')}</div>${moreLess('home-appts', all.length, 3)}`
      : `<div class="card empty"><div class="big">📅</div>Keine anstehenden Termine.<br><button class="btn sm primary" style="margin-top:12px" data-act="appt-new">Termin eintragen</button></div>`}`;
}
/** Nächste Termine (für die Startseite) */
const upcomingAll = (n = 3) => { const f = state.apptFilter; state.apptFilter = 'all'; const l = calItems().filter((x) => x.date >= today()); state.apptFilter = f; return l.slice(0, n); };

function termineView() {
  const t0 = today(), items = calItems();
  const cm = state.apptMonth || t0.slice(0, 7);
  const first = parseISO(cm + '-01');
  const startOffset = (first.getDay() + 6) % 7;
  const gridStart = addDays(iso(first), -startOffset);
  const monthEnd = iso(new Date(first.getFullYear(), first.getMonth() + 1, 0));
  const gridDays = Math.ceil((startOffset + parseISO(monthEnd).getDate()) / 7) * 7;
  const cells = [];
  for (let i = 0; i < gridDays; i++) {
    const d = addDays(gridStart, i);
    const day = items.filter((x) => x.date === d);
    const dots = day.slice(0, 4).map((x) => (x.shared ? 'var(--accent)' : '#b06cff'));
    cells.push(`<div class="cal-day ${d.slice(0, 7) !== cm ? 'out' : ''} ${d === t0 ? 'today' : ''} ${dots.length ? 'has' : ''}" data-act="appt-day" data-v="${d}" role="button" aria-label="${esc(fmtLong(d))}">
      <span>${parseISO(d).getDate()}</span><span class="dots">${dots.map((c) => `<i style="--c:${c}"></i>`).join('')}</span></div>`);
  }
  const up = items.filter((x) => x.date >= t0), past = items.filter((x) => x.date < t0).reverse();
  const w = addDays(t0, 7);
  const groups = [
    ['Heute', up.filter((x) => x.date === t0)],
    ['Morgen', up.filter((x) => x.date === addDays(t0, 1))],
    ['Nächste 7 Tage', up.filter((x) => x.date > addDays(t0, 1) && x.date <= w)],
    ['Später', up.filter((x) => x.date > w)],
  ].filter(([, l]) => l.length);
  return `${header('Gemeinsam & persönlich', 'Termine')}
    ${segmented([['all', 'Alle'], ['shared', 'Gemeinsam'], ['mine', 'Persönlich']], state.apptFilter || 'all', 'appt-filter')}
    <button class="btn primary block appt-new" data-act="appt-new">${I.plus}Termin eintragen</button>
    <div class="card cal appt-cal">
      <div class="cal-head">
        <button class="icon-btn" data-act="appt-move" data-v="-1" aria-label="Vorheriger Monat">${I.left}</button>
        <strong>${esc(dtf({ month: 'long', year: 'numeric' }).format(first))}</strong>
        <button class="icon-btn" data-act="appt-move" data-v="1" aria-label="Nächster Monat">${I.chev}</button>
      </div>
      <div class="cal-grid">${['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'].map((x) => `<div class="wd">${x}</div>`).join('')}${cells.join('')}</div>
      <div class="small muted appt-legend"><span><i style="--c:var(--accent)"></i> Gemeinsam</span><span><i style="--c:#b06cff"></i> Persönlich</span> · Tag antippen zum Eintragen</div>
    </div>
    ${groups.length ? groups.map(([label, l]) => `<div class="group-label">${label} · ${l.length}</div><div class="list card tight">${showPart(`appt-${label}`, l, 8).map(apptRow).join('')}</div>${moreLess(`appt-${label}`, l.length, 8)}`).join('')
      : `<div class="card empty"><div class="big">📅</div>Keine anstehenden Termine.<br><button class="btn sm primary" style="margin-top:12px" data-act="appt-new">Termin eintragen</button></div>`}
    ${past.length ? `<div class="group-label" style="margin-top:18px">Vergangen · ${past.length}</div><div class="list card tight appt-past">${showPart('appt-past', past, 3).map(apptRow).join('')}</div>${moreLess('appt-past', past.length, 3)}` : ''}`;
}

/** Einmalig: alle Pakete, die bis zum 14.12.2026 angenommen wurden, sind abgeholt (still, ohne Mitteilung) */
const PARCELS_CLEARED_UNTIL = 1797208400000;
function clearOldParcels(list) {
  for (const x of list) if (!x.pickedUp && (x.createdAt || 0) <= PARCELS_CLEARED_UNTIL) mutate('parcels', x.id, (y) => ({ ...y, pickedUp: true, pickedAt: y.pickedAt || Date.now() }));
}
/** Frühere Ereignisse aus dem Social Hub einmalig in echte gemeinsame Termine umwandeln.
    Feste id „ev-…“, damit mehrere Geräte gleichzeitig keine Doppelten anlegen. */
const migratedEvents = new Set();
function migrateEvents(list) {
  for (const p of list) {
    const e = p.type === 'event' && p.event;
    if (!e?.date || migratedEvents.has(p.id)) continue;
    migratedEvents.add(p.id);
    addDoc('appointments', { id: `ev-${p.id}`, title: e.title || 'Termin', date: e.date, time: e.time || '', endTime: e.endTime || '', location: e.location || '',
      notes: e.desc || p.text || '', shared: true, members: [], by: p.by, createdAt: p.createdAt || Date.now(), rsvp: e.rsvp || {}, remind: '', reminded: true });
    removeDoc('feed', p.id);
  }
}
/** Zu- und Absagen für einen gemeinsamen Termin */
function apptRsvpHtml(a) {
  const r = a.rsvp || {};
  const btn = (v, label, emoji) => {
    const list = Object.keys(r).filter((k) => r[k] === v);
    return `<button type="button" class="${v} ${r[state.me] === v ? 'on' : ''}" data-act="appt-rsvp" data-id="${a.id}" data-v="${v}"><span>${emoji} ${label}</span>${list.length ? `<span class="av-stack">${list.slice(0, 4).map((id) => avatar(id, 20)).join('')}</span>` : '<span class="small muted">–</span>'}</button>`;
  };
  return `<div class="rsvp appt-rsvp">${btn('yes', 'Dabei', '✅')}${btn('maybe', 'Vielleicht', '🤔')}${btn('no', 'Nicht dabei', '❌')}</div>`;
}
function apptRsvp(id, v) {
  haptic(10);
  mutate('appointments', id, (a) => {
    const r = { ...(a.rsvp || {}) };
    if (r[state.me] === v) delete r[state.me]; else r[state.me] = v;
    return { ...a, rsvp: r };
  });
}
/** Termin anlegen oder bearbeiten (fremde gemeinsame Termine: ansehen und zu- oder absagen) */
function apptSheet(id = null, preset = {}) {
  const a = id ? state.appointments.find((x) => x.id === id) : null;
  if (id && !a) return toast('Diesen Termin gibt es nicht mehr');
  const mine = !a || a.by === state.me;
  const v = a || { title: '', date: preset.date || today(), time: '', endTime: '', location: '', notes: '', shared: preset.shared ?? true, remind: '1h' };
  if (!mine) {
    return openSheet({
      title: `📅 ${a.title}`,
      html: `<div class="appt-view">
        <p><b>${esc(fmtLong(a.date))}</b><br>${esc(apptWhen({ ...a, time: a.time || '', endTime: a.endTime || '' }))}</p>
        ${a.notes ? `<p class="small" style="white-space:pre-wrap">${esc(a.notes)}</p>` : ''}
        <p class="small muted">${a.shared ? '👥 Gemeinsamer Termin' : '🔒 Persönlicher Termin'} · eingetragen von ${esc(nameOf(a.by))}</p>
        ${a.shared ? `<div id="ap-rsvp">${apptRsvpHtml(a)}</div>` : ''}
        <div class="sheet-actions"><button class="btn" data-ics>${I.cal}Zu meinem Kalender</button></div></div>`,
      refresh: (api) => { const n = state.appointments.find((x) => x.id === a.id), el = $('#ap-rsvp', api.el); if (n && el) el.innerHTML = apptRsvpHtml(n); },
      onMount: (api) => { $('[data-ics]', api.el).onclick = () => apptIcs(a); },
    });
  }
  openSheet({
    title: a ? 'Termin bearbeiten' : '📅 Neuer Termin',
    html: `<form id="af2">
      ${a?.shared ? `<div id="ap-rsvp" style="margin:-4px 0 14px">${apptRsvpHtml(a)}</div>` : ''}
      <div class="field"><label for="ap-t">Titel</label><input id="ap-t" maxlength="100" required placeholder="z. B. Grillabend, Hausversammlung, Zahnarzt" value="${esc(v.title)}"></div>
      <div class="field"><span class="label">Für wen?</span>${segmented([['shared', '👥 Gemeinsam'], ['mine', '🔒 Persönlich']], v.shared ? 'shared' : 'mine', 'noop')}
        <p class="small muted ap-hint" style="margin:6px 4px 0">${v.shared ? 'Alle im Haus sehen den Termin, bekommen Bescheid und können zu- oder absagen.' : 'Nur du siehst diesen Termin.'}</p></div>
      <div class="field"><label for="ap-d">Datum</label><input id="ap-d" type="date" required value="${esc(v.date)}"></div>
      ${toggle('ap-all', 'Ganztägig', !v.time)}
      <div class="grid-2" id="ap-times" ${v.time ? '' : 'hidden'}>
        <div class="field"><label for="ap-s">Beginn</label><input id="ap-s" type="time" value="${esc(v.time || '')}"></div>
        <div class="field"><label for="ap-e">Ende</label><input id="ap-e" type="time" value="${esc(v.endTime || '')}"></div>
      </div>
      <div class="field"><label for="ap-l">Ort</label><input id="ap-l" maxlength="100" placeholder="optional" value="${esc(v.location || '')}"></div>
      <div class="field"><label for="ap-n">Notizen</label><textarea id="ap-n" maxlength="1000" placeholder="optional">${esc(v.notes || '')}</textarea></div>
      <div class="field"><label for="ap-r">Erinnerung</label><select id="ap-r">${REMIND.map(([k, l]) => `<option value="${k}" ${(v.remind || '') === k ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
      <div class="sheet-actions">${a ? `<button type="button" class="btn danger-soft" id="ap-del">${I.trash}Löschen</button><button type="button" class="btn" id="ap-ics">${I.cal}Kalender</button>` : ''}<button class="btn primary" type="submit">Speichern</button></div>
    </form>`,
    refresh: (api) => { const n = a && state.appointments.find((x) => x.id === a.id), el = $('#ap-rsvp', api.el); if (n && el) el.innerHTML = apptRsvpHtml(n); },
    onMount: (api) => {
      const f = $('#af2', api.el);
      let shared = !!v.shared;
      f.addEventListener('click', (e) => {
        const b = e.target.closest('.seg [data-v]');
        if (!b) return;
        shared = b.dataset.v === 'shared';
        $('.ap-hint', f).textContent = shared ? 'Alle im Haus sehen den Termin, bekommen Bescheid und können zu- oder absagen.' : 'Nur du siehst diesen Termin.';
      });
      $('#ap-all', f).onchange = (e) => { $('#ap-times', f).hidden = e.target.checked; if (!e.target.checked && !$('#ap-s', f).value) $('#ap-s', f).value = '18:00'; };
      f.onsubmit = (e) => {
        e.preventDefault();
        const title = $('#ap-t', f).value.trim(), date = $('#ap-d', f).value, all = $('#ap-all', f).checked;
        const time = all ? '' : $('#ap-s', f).value, endTime = all ? '' : $('#ap-e', f).value;
        if (!title || !date) return toast('Bitte Titel und Datum angeben');
        if (endTime && time && endTime < time) return toast('Das Ende liegt vor dem Beginn');
        const data = { title, date, time, endTime, location: $('#ap-l', f).value.trim(), notes: $('#ap-n', f).value.trim(), shared, remind: $('#ap-r', f).value, reminded: false, members: shared ? [] : [state.me] };
        if (a) mutate('appointments', a.id, (x) => ({ ...x, ...data, editedAt: Date.now() }));
        else {
          addDoc('appointments', { ...data, by: state.me, createdAt: Date.now(), ...(shared ? { rsvp: { [state.me]: 'yes' } } : {}) });
          if (shared) emit('appointment', { title: `📅 Neuer Termin: ${title}`, body: `${fmtDay(date)}${time ? `, ${time} Uhr` : ''}${data.location ? ` · ${data.location}` : ''}`, tab: 'termine', tag: `appt-${date}-${title}` });
        }
        toast(a ? 'Termin gespeichert' : `📅 ${title} eingetragen`);
        api.close();
      };
      $('#ap-del', f)?.addEventListener('click', async () => { if (await confirmSheet(`„${a.title}“ löschen?`)) { removeDoc('appointments', a.id); api.close(); } });
      $('#ap-ics', f)?.addEventListener('click', () => apptIcs(a));
    },
  });
}
function apptIcs(a) {
  download(`${(a.title || 'termin').replace(/[^\wäöüÄÖÜß -]/g, '').slice(0, 40) || 'termin'}.ics`,
    buildICS([{ uid: a.id, title: a.title, date: a.date, time: a.time, endTime: a.endTime, location: a.location, desc: a.notes, alarm: a.time ? '-PT1H' : '-PT6H' }]), 'text/calendar');
}
/** Tag im Kalender angetippt: Termine des Tages + neuen eintragen */
function apptDaySheet(date) {
  const body = () => {
    const l = calItems().filter((x) => x.date === date);
    return l.length ? `<div class="list card tight">${l.map(apptRow).join('')}</div>` : '<p class="muted center" style="margin:4px 0 0">An diesem Tag ist noch nichts eingetragen.</p>';
  };
  openSheet({
    title: fmtLong(date),
    html: `<div id="apd">${body()}</div>
      <div class="row" style="gap:8px;margin-top:12px"><button class="btn block primary" data-new="shared">👥 Gemeinsamer Termin</button><button class="btn block" data-new="mine">🔒 Persönlicher Termin</button></div>`,
    refresh: (api) => { $('#apd', api.el).innerHTML = body(); },
    onMount: (api) => api.body.addEventListener('click', (e) => {
      const b = e.target.closest('[data-new]');
      if (b) { api.close(); setTimeout(() => apptSheet(null, { date, shared: b.dataset.new === 'shared' }), 150); }
    }),
  });
}


/** „Wofür ist die App hilfreich?“ – Überblick über Nutzen und Funktionen */
function aboutSheet() {
  const sec = (icon, title, text, items) => `<div class="about-sec card"><h3>${icon} ${title}</h3><p>${text}</p>${items ? `<ul>${items.map((x) => `<li>${x}</li>`).join('')}</ul>` : ''}</div>`;
  openSheet({
    title: '💡 Wofür ist die App hilfreich?',
    html: `<div class="about">
      <p class="about-lead">Das Vermietertagebuch ist das gemeinsame digitale Zuhause eurer Hausgemeinschaft. Statt Zettel im Treppenhaus, verstreuter Chats und vergessener Absprachen habt ihr alles an einem Ort, für alle sichtbar und immer aktuell.</p>
      ${sec('🤝', 'Gemeinsam statt nebeneinander', 'Alle wissen, was ansteht und wer sich kümmert. Das verhindert Missverständnisse und sorgt für ein faires Miteinander.')}
      ${sec('✅', 'Aufgaben fair verteilen', 'Aufgaben anlegen, jemandem zuteilen, wiederholen lassen und abhaken. So bleibt nichts liegen und niemand macht alles allein.', ['Wiederkehrende Aufgaben, auch reihum', 'Fälligkeiten und Erinnerungen', 'Private Aufgaben direkt aus dem Chat'])}
      ${sec('🗑️', 'Nie wieder die Mülltonne vergessen', 'Die App weiß, wann welche Tonne abgeholt wird und wer dran ist, und erinnert rechtzeitig per Mitteilung.', ['Abholtermine, Reihenfolge und Abfallkalender der Stadt', 'Erinnerung am Vorabend oder am Abholtag', 'Reiter „Erledigt“ mit allen rausgestellten Tonnen'])}
      ${sec('🛒', 'Alltag leichter machen', 'Die kleinen Dinge im Haus einfach regeln.', ['Gemeinsame Einkaufsliste fürs Haus und private Einkaufslisten', '📦 Pakete im Haus: wer ein Paket angenommen hat und für wen', '🔁 Verleih-Liste mit Erinnerung ans Zurückgeben', '🏝️ Abwesenheit: im Urlaub übernehmen automatisch die anderen'])}
      ${sec('💬', 'Social Hub für alle', 'Neuigkeiten teilen, Fotos, Videos und GIFs posten und Umfragen starten.', ['Kommentare mit Antworten, Likes, Reaktionen, Stickern und GIFs', 'Umfragen für alle im Haus', 'Mit @Name oder @everyone jemanden markieren'])}
      ${sec('🔒', 'Private Chats', 'Mit einzelnen Mitbewohner:innen direkt schreiben, Sprachnachrichten, Fotos, Videos, eigene Sticker und GIFs senden. Über den Plus-Knopf auch Aufgaben, private Einkaufslisten und Paket-Hinweise.')}
      ${sec('🎉', 'Gute Stimmung', 'Kleine Extras, die das Miteinander schöner machen.', ['🎂 Geburtstage mit Countdown, Erinnerung und Konfetti', '🏆 Wochen-Champion und 📊 Wochenrückblick', '👋 Anstupsen'])}
      ${sec('🔔', 'Immer informiert', 'Push-Mitteilungen zu allem, was im Haus passiert, auch wenn die App geschlossen ist. Jede:r stellt selbst ein, was ankommen soll.')}
      ${sec('💡', 'Mitgestalten', 'Unter „Wünsche & Anregungen“ meldet ihr Bugs und Ideen. So wird die App Schritt für Schritt genau so, wie ihr sie braucht. Was neu ist, steht unter „Neues“.')}
      ${sec('🛡️', 'Privatsphäre und Ordnung', 'Profile lassen sich mit einer PIN schützen, der Online-Status kann ausgeblendet werden und Fotos und Videos werden nach 4 Wochen automatisch gelöscht, damit nichts unnötig gespeichert bleibt.')}
      <p class="small muted center" style="margin:14px 0 4px">Kurz gesagt: weniger Chaos, mehr Miteinander. 💜</p>
    </div>`,
  });
}

function postMenu(id) {
  const p = state.feed.find((x) => x.id === id);
  if (!p) return;
  const mine = p.author === state.me;
  openSheet({
    title: 'Optionen',
    html: `<div class="menu-list">
      <button data-m="pin">${I.pinned}<span>${p.pinned ? 'Nicht mehr anheften' : 'Oben anheften'}</span></button>
      ${p.type === 'event' ? `<button data-m="cal">${I.cal}<span>Zu meinem Kalender hinzufügen</span></button>` : ''}
      ${mine && p.type === 'poll' ? `<button data-m="close">${I.chart}<span>${p.poll.closed ? 'Umfrage wieder öffnen' : 'Umfrage beenden'}</span></button>` : ''}
      ${mine && p.type !== 'draw' ? `<button data-m="edit">${I.pen}<span>Bearbeiten</span></button>` : ''}
      ${mine ? `<button data-m="del" class="danger">${I.trash}<span>Löschen</span></button>` : ''}
    </div>`,
    onMount: (api) => api.body.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-m]');
      if (!b) return;
      const m = b.dataset.m;
      api.close();
      if (m === 'pin') mutate('feed', id, (x) => ({ ...x, pinned: !x.pinned }));
      if (m === 'close') mutate('feed', id, (x) => ({ ...x, poll: { ...x.poll, closed: !x.poll.closed } }));
      if (m === 'edit') setTimeout(() => composeSheet(p.type, p), 150);
      if (m === 'cal') {
        const ev = p.event;
        download(`${ev.title.replace(/[^\wäöüÄÖÜß -]/g, '').slice(0, 40) || 'ereignis'}.ics`,
          buildICS([{ uid: p.id, title: ev.title, date: ev.date, time: ev.time, endTime: ev.endTime, location: ev.location, desc: ev.desc, alarm: ev.time ? '-PT1H' : '-PT6H' }]), 'text/calendar');
      }
      if (m === 'del' && await confirmSheet('Diesen Beitrag wirklich löschen?')) {
        if (p.voice?.audioId) { if (player.id === id) stopVoice(); store.remove('audio', p.voice.audioId).catch(() => {}); }
        (p.media || []).forEach((m) => removeMedia(store, m));
        (p.comments || []).forEach((c) => c.gif && removeMedia(store, c.gif));
        removeDoc('feed', id);
      }
    }),
  });
}

/* ═══════════════════════════════════════════════════════════════════════════
   Müll-Erinnerungen (Push)
   – Cloud + VAPID-Schlüssel: echte Push-Mitteilungen, auch wenn die App zu ist
     (Versand per GitHub Action, siehe scripts/send-reminders.mjs)
   – Sonst: Mitteilungen, solange die App geöffnet ist
   ═══════════════════════════════════════════════════════════════════════════ */
const vapidKey = () => VAPID_PUBLIC_KEY || LS.get('vapid');
// Standard: Mitteilungen an – wer sie nicht möchte, schaltet sie selbst aus
const notifyPrefs = () => ({ ...DEFAULT_PREFS, ...LS.get('notify', {}) });
const hasNotif = () => typeof Notification !== 'undefined' && 'serviceWorker' in navigator;
const isIOS = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isStandalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const canServerPush = () => store?.mode === 'cloud' && !!vapidKey() && 'PushManager' in window;
const nameForPush = (id) => member(id)?.name || 'Jemand';

function b64uToBytes(b64) {
  const pad4 = '='.repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad4).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}
async function subId(endpoint) {
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(endpoint));
  return [...new Uint8Array(h)].slice(0, 12).map((b) => b.toString(16).padStart(2, '0')).join('');
}

function notifyCard() {
  if (!state.trash.length) return '';
  const pr = notifyPrefs();
  const on = pr.enabled && hasNotif() && Notification.permission === 'granted';
  return `<button class="card notify-card" data-act="notify">
    <span class="bell ${on ? 'on' : ''}">${I.bell}</span>
    <span class="main"><b>${on ? (pr.trash === false ? 'Müll-Erinnerungen sind aus' : 'Erinnerungen sind an') : 'Erinnerungen einschalten'}</b>
      <span class="small muted">${on
        ? `${pr.dayBefore ? 'Am Vorabend' : 'Am Abholtag'} um ${pr.hour} Uhr${pr.mode === 'mine' ? ' · nur wenn du dran bist' : ''}${pr.followUp ? ` · Nachfassen um ${pr.followHour} Uhr` : ''}`
        : 'Push-Mitteilung, wann welche Tonne raus muss'}</span></span>
    <span class="chev">${I.chev}</span></button>`;
}

/** Betriebssystem & Browser erkennen (für passende Hilfetexte) */
function browserInfo() {
  const ua = navigator.userAgent;
  const os = isIOS() ? (/iPad|Macintosh/.test(ua) ? 'iPadOS' : 'iOS') : /Android/.test(ua) ? 'Android' : /Windows/.test(ua) ? 'Windows' : /Mac/.test(ua) ? 'macOS' : 'Linux';
  const b = /OPR\/|OPT\/|OPX\/|Opera/.test(ua) ? 'Opera' : /SamsungBrowser/.test(ua) ? 'Samsung Internet' : /EdgA?\//.test(ua) ? 'Edge'
    : /Firefox|FxiOS/.test(ua) ? 'Firefox' : /CriOS|Chrome\//.test(ua) ? 'Chrome' : /Safari/.test(ua) ? 'Safari' : 'Browser';
  return { os, b };
}
/** So erlaubt man Mitteilungen nachträglich – je nach Gerät und Browser */
function permissionHelp() {
  const { os, b } = browserInfo();
  if (os === 'iOS' || os === 'iPadOS') return '<b>Einstellungen</b> → <b>Mitteilungen</b> → <b>Vermietertagebuch</b> → „Mitteilungen erlauben“ einschalten.';
  if (os === 'Android') {
    if (b === 'Opera') return 'In Opera: <b>Einstellungen</b> → <b>Website-Einstellungen</b> → <b>Benachrichtigungen</b> → diese Seite erlauben. Klappt es dort nicht, die App bitte in <b>Chrome</b> öffnen und dort installieren (⋮ → „App installieren“).';
    if (b === 'Samsung Internet') return 'In Samsung Internet: <b>≡</b> → <b>Einstellungen</b> → <b>Websites und Downloads</b> → <b>Benachrichtigungen</b> → diese Seite erlauben.';
    if (b === 'Firefox') return 'In Firefox: auf das <b>Schloss</b> links neben der Adresse tippen → <b>Benachrichtigungen</b> → erlauben.';
    return 'In Chrome: links neben der Adresse auf das <b>Einstellungs-Symbol</b> tippen → <b>Berechtigungen</b> → <b>Benachrichtigungen</b> → „Zulassen“. Als installierte App: Android-<b>Einstellungen</b> → <b>Apps</b> → <b>Vermietertagebuch</b> → <b>Benachrichtigungen</b> → an.';
  }
  if (b === 'Safari') return 'In Safari: <b>Safari</b> → <b>Einstellungen</b> → <b>Websites</b> → <b>Mitteilungen</b> → diese Seite auf „Erlauben“.';
  if (b === 'Firefox') return 'In Firefox: auf das <b>Schloss</b> links neben der Adresse klicken → Berechtigungen → <b>Benachrichtigungen</b> erlauben.';
  return `In ${b}: auf das <b>Schloss-/Regler-Symbol</b> links neben der Adresse klicken → <b>Benachrichtigungen</b> → „Zulassen“. Danach die Seite neu laden.`;
}
/** Technische Übersicht – hilft beim Fehlersuchen (z. B. Screenshot schicken) */
async function pushDiagnose() {
  const { os, b } = browserInfo();
  let subOk = false, server = null, host = '';
  try {
    const sub = await (await navigator.serviceWorker?.getRegistration())?.pushManager?.getSubscription();
    subOk = !!sub;
    if (sub) { host = new URL(sub.endpoint).host; if (store?.mode === 'cloud') server = !!(await store.get('subs', await subId(sub.endpoint)).catch(() => null)); }
  } catch { /* egal */ }
  const row = (k, v, ok) => `<div class="diag-row"><span>${k}</span><b class="${ok === true ? 'ok' : ok === false ? 'bad' : ''}">${v}</b></div>`;
  const perm = typeof Notification === 'undefined' ? 'nicht vorhanden' : { granted: 'erlaubt', denied: 'blockiert', default: 'noch nicht gefragt' }[Notification.permission];
  return [
    row('Gerät / Browser', `${os} · ${b}${isStandalone() ? ' · als App' : ''}`),
    row('Mitteilungen', perm, typeof Notification !== 'undefined' ? Notification.permission === 'granted' : false),
    row('Push-Technik', 'PushManager' in window && 'serviceWorker' in navigator ? 'vorhanden' : 'fehlt', 'PushManager' in window),
    row('Push-Abo dieses Geräts', subOk ? `aktiv · ${esc(host)}` : 'keins', subOk),
    server == null ? '' : row('Beim Server angemeldet', server ? 'ja' : 'nein', server),
    row('Zustellung', PUSH_WORKER_URL ? 'sofort' : 'alle 5 Minuten'),
    LS.get('pushError') ? row('Letzter Fehler', esc(LS.get('pushError')), false) : '',
  ].join('');
}

/** Nur für den Gründer: welche Geräte sind je Person beim Server für Mitteilungen angemeldet? */
function uaKind(ua = '') {
  const os = /iPhone|iPad|Macintosh.*Mobile/.test(ua) ? 'iPhone/iPad' : /Android/.test(ua) ? 'Android' : /Windows/.test(ua) ? 'Windows-PC' : /Mac/.test(ua) ? 'Mac' : 'Gerät';
  const model = (ua.match(/Android [\d.]+; ([^;)]+)/) || [])[1];
  const b = /SamsungBrowser/.test(ua) ? 'Samsung Internet' : /EdgA?\//.test(ua) ? 'Edge' : /Firefox|FxiOS/.test(ua) ? 'Firefox' : /CriOS|Chrome\//.test(ua) ? 'Chrome' : 'Safari';
  return `${os}${model && model !== 'K' ? ` (${model.trim()})` : ''} · ${b}`;
}
function deviceOverview() {
  return new Promise((resolve) => {
    let done = false, un = null;
    const fin = (html) => { if (done) return; done = true; try { un?.(); } catch { /* egal */ } resolve(html); };
    setTimeout(() => fin('<p class="small muted">Konnte die Geräte gerade nicht laden.</p>'), 8000);
    un = store.subscribe('subs', (list, meta) => {
      if (meta?.fromCache && !list.length) return;
      const ago = (t) => { const d = Math.floor((Date.now() - (t || 0)) / 864e5); return d <= 0 ? 'heute' : d === 1 ? 'gestern' : `vor ${d} Tagen`; };
      fin(state.members.map((m) => {
        const subs = list.filter((x) => x.memberId === m.id);
        return `<div class="dev-person"><div class="dev-name">${avatar(m.id, 24)} ${nameHtml(m.id, dn(m.id))} ${subs.length ? '' : '<span class="dev-none">kein Gerät angemeldet</span>'}</div>
          ${subs.map((x) => `<div class="small muted dev-row">${x.prefs?.enabled === false ? '🔕' : '🔔'} ${esc(uaKind(x.device))} · zuletzt ${ago(x.updatedAt)}</div>`).join('')}</div>`;
      }).join(''));
    });
  });
}

function pushStatus() {
  const { os, b } = browserInfo();
  if (isSamsungInternet()) {
    return `<div class="banner">🌐 <span><b>Tipp für Samsung:</b> In Samsung Internet kommen Mitteilungen oft verspätet oder gar nicht an. Nutze die App am besten in <b>Chrome</b>.</span><button type="button" class="btn sm primary" data-act="samsung-chrome">So geht's</button></div>`;
  }
  if (os === 'Android' && b === 'Opera') {
    return `<div class="banner">🧭 <span><b>Tipp für Opera:</b> Push-Mitteilungen funktionieren in Opera auf Android oft nicht zuverlässig. Am besten den Einladungslink in <b>Chrome</b> öffnen und die App dort installieren (⋮ → „App installieren“).</span></div>`;
  }
  if (isIOS() && !isStandalone()) {
    return `<div class="banner">📱 <span>Auf iPhone/iPad gibt es Mitteilungen nur, wenn die App auf dem Home-Bildschirm ist: <b>Teilen</b> → <b>„Zum Home-Bildschirm“</b>, dann die App von dort öffnen (ab iOS 16.4).</span></div>`;
  }
  if (!hasNotif()) return '<div class="banner">⚠️ <span>Dieser Browser unterstützt leider keine Mitteilungen.</span></div>';
  if (Notification.permission === 'denied') return `<div class="banner">🔕 <span>Mitteilungen sind für diese App blockiert. So erlaubst du sie: ${permissionHelp()}</span></div>`;
  if (store?.mode !== 'cloud') return '<div class="banner">☁️ <span>Im lokalen Modus erinnert die App nur, solange sie geöffnet ist. Für echte Push-Mitteilungen bitte die Synchronisierung einrichten.</span></div>';
  if (!vapidKey()) return '<div class="banner">🛠️ <span>Der Push-Versand ist noch nicht eingerichtet (README → „Push“). Bis dahin erinnert die App, solange sie geöffnet ist.</span></div>';
  return LS.get('pushActive') ? '<div class="banner" style="background:color-mix(in srgb,var(--success) 16%,transparent)">✅ <span>Push ist auf diesem Gerät aktiv – auch wenn die App geschlossen ist.</span></div>'
    : `<div class="banner push-off">⚠️ <span><b>Auf diesem Gerät kommen noch keine Mitteilungen an.</b> Tippe auf „Jetzt aktivieren“ und erlaube die Mitteilungen.</span><button type="button" class="btn sm primary" data-act="push-setup">Jetzt aktivieren</button></div>`;
}
/** Soll die Startseite daran erinnern, dass auf diesem Gerät Push noch fehlt? */
function pushMissing() {
  if (store?.mode !== 'cloud' || !vapidKey() || !hasNotif() || !('PushManager' in window) || !state.me) return false;
  if (isIOS() && !isStandalone()) return false; // im Safari-Tab gibt es keine Mitteilungen
  if (!notifyPrefs().enabled || LS.get('pushActive')) return false;
  return true;
}
function pushSetupCard() {
  if (!pushMissing()) return '';
  const blocked = Notification.permission === 'denied';
  return `<button class="card push-setup-card" data-act="${blocked ? 'notify' : 'push-setup'}"><span class="bell">${I.bell}</span>
    <span class="main"><b>Mitteilungen auf diesem Gerät noch nicht aktiv</b>
      <span class="small muted">${blocked ? 'Sie sind blockiert. Tippe hier, um zu sehen, wie du sie erlaubst.' : 'Sonst verpasst du Nachrichten, Aufgaben und den Müll. Tippe hier, um sie einzuschalten.'}</span></span>
    <span class="btn sm primary">${blocked ? 'Anleitung' : 'Jetzt aktivieren'}</span></button>`;
}

/* ─── Samsung Internet → Chrome empfehlen (Mitteilungen dort zuverlässiger) ─── */
const isSamsungInternet = () => /SamsungBrowser/i.test(navigator.userAgent) && /Android/i.test(navigator.userAgent);
/** Öffnet die App (mit Haus-Code) direkt in Chrome */
const chromeIntent = () => { const u = new URL(inviteLink()); return `intent://${u.host}${u.pathname}${u.search}#Intent;scheme=https;package=com.android.chrome;end`; };
function samsungChromeCard() {
  if (!isSamsungInternet() || Date.now() < (LS.get('samsungHintUntil') || 0)) return '';
  return `<div class="card samsung-card">
    <div class="sc-head"><span class="sc-emo" aria-hidden="true">🌐</span><span class="main"><b>Für zuverlässige Mitteilungen bitte Chrome verwenden</b>
      <span class="small muted">Du nutzt gerade Samsung Internet. Dort kommen Mitteilungen oft verspätet oder gar nicht an. In Chrome klappt es zuverlässig.</span></span></div>
    <div class="row sc-btns"><button class="btn sm" data-act="samsung-later">Später</button><button class="btn sm primary" data-act="samsung-chrome">So geht's</button></div>
  </div>`;
}
function samsungChromeSheet() {
  openSheet({
    title: '🌐 App in Chrome nutzen',
    html: `<p style="margin-top:0">Auf Samsung-Handys kommen Mitteilungen über <b>Chrome</b> viel zuverlässiger an als über Samsung Internet. So wechselst du, deine Daten bleiben alle erhalten:</p>
      <ol class="small sc-steps">
        <li>Tippe unten auf <b>„In Chrome öffnen“</b>. Die App öffnet sich direkt in eurem Haus.</li>
        <li>Wähle dort dein Profil (falls du eine PIN hast, gib sie ein).</li>
        <li>In Chrome: <b>⋮ → „App installieren“</b> bzw. „Zum Startbildschirm hinzufügen“.</li>
        <li>Die neue App vom Startbildschirm öffnen und <b>Mitteilungen erlauben</b>. Unter Haus → Mitteilungen → <b>Test</b> kannst du prüfen, ob alles ankommt.</li>
        <li>Die alte App aus Samsung Internet vom Startbildschirm <b>entfernen</b>, damit du nicht zwei Versionen hast.</li>
      </ol>
      <p class="small muted">Kein Chrome auf dem Handy? Im Galaxy Store oder Play Store „Google Chrome“ installieren. Klappt das Öffnen nicht, kopiere den Link und füge ihn in Chrome ein.</p>
      <div class="sheet-actions"><button class="btn" id="sc-copy">${I.copy}Link kopieren</button><a class="btn primary" href="${esc(chromeIntent())}">In Chrome öffnen</a></div>`,
    onMount: (api) => {
      $('#sc-copy', api.el).onclick = async () => { try { await navigator.clipboard.writeText(inviteLink()); toast('🔗 Link kopiert, jetzt in Chrome einfügen'); } catch { prompt('Link für Chrome:', inviteLink()); } };
    },
  });
}

/** Android/Samsung: Energiesparen hält Mitteilungen zurück → Anleitung zum Freigeben */
/** Kurzbeschreibung der Mitteilungs-Einstellungen (Bereich Haus) */
function notifyDesc() {
  const pr = notifyPrefs();
  if (!pr.enabled) return 'Aus';
  if (store?.mode === 'cloud' && hasNotif() && !LS.get('pushActive')) return '⚠️ Auf diesem Gerät noch nicht aktiv – antippen';
  const off = EVENT_TYPES.filter(([k]) => pr.events?.[k] === false).length;
  const bin = pr.trash === false ? 'Müll aus' : `Müll ${pr.dayBefore ? 'am Vorabend' : 'am Abholtag'} um ${pr.hour} Uhr`;
  return `An · ${off ? `${EVENT_TYPES.length - off} von ${EVENT_TYPES.length} Arten` : 'alle Arten'} · ${bin}`;
}

function androidPushHint() {
  if (!/Android/i.test(navigator.userAgent)) return '';
  const samsung = /SamsungBrowser|SM-|Samsung/i.test(navigator.userAgent) || /samsung/i.test(navigator.userAgentData?.platform || '');
  const app = /SamsungBrowser/i.test(navigator.userAgent) ? 'Samsung Internet' : 'Chrome';
  return `<details class="card android-hint" ${LS.get('androidHintSeen') ? '' : 'open'}>
    <summary>📱 Mitteilungen kommen nicht an? ${samsung ? '(Samsung)' : '(Android)'}</summary>
    <p class="small">Android und besonders Samsung schicken Apps im Hintergrund schlafen, dann kommen Mitteilungen erst spät oder gar nicht an. So erlaubst du sie dauerhaft:</p>
    <ol class="small">
      <li><b>Einstellungen → Apps → Vermietertagebuch</b> (falls nicht vorhanden: <b>${app}</b>) → <b>Benachrichtigungen</b> → einschalten, auch alle Kategorien darunter.</li>
      <li>Dort weiter zu <b>Akku</b> → <b>„Nicht eingeschränkt“</b> wählen.</li>
      <li>Das Gleiche auch für <b>${app}</b> selbst: <b>Einstellungen → Apps → ${app} → Benachrichtigungen</b> einschalten. Viele Handys zeigen die Mitteilungen der App über ${app} an.</li>
      <li>In <b>${app}</b>: ${app === 'Chrome' ? '<b>⋮ → Einstellungen → Benachrichtigungen</b>' : '<b>☰ → Einstellungen → Websites und Downloads → Benachrichtigungen</b>'} → <b>nicoxlp.github.io</b> muss <b>erlaubt</b> sein.</li>
      <li>„Nicht stören“ und der <b>Energiesparmodus</b> können Mitteilungen ebenfalls zurückhalten.</li>
      ${samsung ? `<li><b>Einstellungen → Akku → Hintergrundnutzungslimits</b>: Vermietertagebuch und ${app} aus <b>„Inaktive Apps“</b> und <b>„Apps im Tiefschlaf“</b> entfernen und unter <b>„Nie inaktive Apps“</b> hinzufügen.</li>` : ''}
      <li>Danach hier unten auf <b>Test</b> tippen: Die App meldet das Gerät neu an und schickt eine echte Test-Mitteilung über den Server.</li>
    </ol>
  </details>`;
}

function notifySheet() {
  const pr = notifyPrefs();
  const hours = (sel, from, to) => Array.from({ length: to - from + 1 }, (_, i) => from + i)
    .map((h) => `<option value="${h}" ${h === sel ? 'selected' : ''}>${pad(h)}:00 Uhr</option>`).join('');
  openSheet({
    title: 'Mitteilungen',
    html: `${pushStatus()}${androidPushHint()}
      <form id="nf">
        ${toggle('n-on', '🔔 Mitteilungen auf diesem Gerät', pr.enabled || !LS.get('notify'))}
        <div class="label" style="margin:16px 4px 8px">Neuigkeiten aus dem Haus</div>
        ${EVENT_TYPES.slice(0, 2).map(([k, l]) => toggle(`n-ev-${k}`, l, pr.events?.[k] !== false)).join('')}
        <div id="n-ev-more" hidden>${EVENT_TYPES.slice(2).map(([k, l]) => toggle(`n-ev-${k}`, l, pr.events?.[k] !== false)).join('')}</div>
        <div class="more-less"><button type="button" class="btn sm" id="n-ev-btn">Mehr anzeigen (${EVENT_TYPES.length - 2})</button></div>
        <p class="small muted" style="margin:0 4px 6px">Kommen nach etwa 5–15 Minuten an. Für eigene Aktionen bekommst du keine Mitteilung.</p>
        <div class="label" style="margin:18px 4px 8px">Müll-Erinnerungen</div>
        ${toggle('n-trash', '🗑️ An die Tonnen erinnern', pr.trash !== false)}
        <div class="field"><span class="label">Wann erinnern?</span><div id="n-when">${segmented([['1', 'Am Vorabend'], ['0', 'Am Abholtag']], pr.dayBefore ? '1' : '0', 'noop')}</div></div>
        <div class="field"><label for="n-hour">Uhrzeit</label><select id="n-hour">${hours(pr.hour, 5, 22)}</select></div>
        <div class="field"><span class="label">Wofür?</span><div id="n-mode">${segmented([['all', 'Alle meine Tonnen'], ['mine', 'Nur wenn ich dran bin']], pr.mode, 'noop')}</div>
          <p class="small muted" style="margin:2px 4px 0">„Meine Tonnen“ = alle, die für dich oder das ganze Haus gelten.</p></div>
        ${toggle('n-follow', '⏰ Nachfassen, wenn noch niemand „rausgestellt“ bestätigt hat', pr.followUp)}
        <div class="field" id="n-fh-wrap" ${pr.followUp ? '' : 'hidden'}><label for="n-fh">Nachfassen um</label><select id="n-fh">${hours(pr.followHour, 6, 23)}</select></div>
        <details class="diag"><summary>🔧 Technische Details (bei Problemen)</summary><div id="n-diag" class="small"></div></details>
        ${isFounder(state.me) && store?.mode === 'cloud' ? '<details class="diag" id="n-devs"><summary>📋 Angemeldete Geräte im Haus (nur für dich)</summary><div class="small" id="n-devs-list">⏳ Lade …</div></details>' : ''}
        <p class="small diag-out" id="n-test-out" hidden></p>
        <div class="sheet-actions">
          <button type="button" class="btn" id="n-test">${I.bell}Test</button>
          <button class="btn primary" type="submit">Speichern</button>
        </div>
      </form>`,
    onMount: (api) => {
      const f = $('#nf', api.el);
      const val = { when: pr.dayBefore ? '1' : '0', mode: pr.mode };
      f.addEventListener('click', (e) => {
        const b = e.target.closest('.seg button');
        if (!b) return;
        e.stopPropagation();
        const seg = b.parentElement;
        const i = $$('button', seg).indexOf(b);
        seg.style.setProperty('--i', i);
        $$('button', seg).forEach((x) => x.classList.toggle('on', x === b));
        val[seg.parentElement.id === 'n-when' ? 'when' : 'mode'] = b.dataset.v;
      });
      $('#n-follow', f).onchange = (e) => { $('#n-fh-wrap', f).hidden = !e.target.checked; };
      $('#n-ev-btn', f).onclick = (e) => {
        const box = $('#n-ev-more', f), open = box.hidden;
        box.hidden = !open;
        e.currentTarget.classList.toggle('ghost', open);
        e.currentTarget.textContent = open ? 'Weniger anzeigen' : `Mehr anzeigen (${EVENT_TYPES.length - 2})`;
        if (!open) e.currentTarget.scrollIntoView({ block: 'center', behavior: 'smooth' });
      };
      pushDiagnose().then((h) => { const d = $('#n-diag', f); if (d) d.innerHTML = h; });
      $('#n-devs', f)?.addEventListener('toggle', (e) => { if (e.target.open) deviceOverview().then((h) => { const d = $('#n-devs-list', f); if (d) d.innerHTML = h; }); });
      $('#n-test', f).onclick = async () => {
        if (!hasNotif()) return toast('Mitteilungen werden hier nicht unterstützt');
        if ((await Notification.requestPermission()) !== 'granted') return toast('🔕 Mitteilungen wurden nicht erlaubt');
        const reg = await navigator.serviceWorker.ready;
        const out = $('#n-test-out', f);
        if (store?.mode !== 'cloud' || !PUSH_WORKER_URL || !store.idToken) {
          reg.showNotification('🗑️ Gelber Sack rausstellen', { body: 'Morgen ist Abholung. Du bist dran! 💪 (Test)', icon: 'icons/icon-192.png', badge: 'icons/icon-192.png', tag: 'test' });
          return;
        }
        out.hidden = false; out.innerHTML = '⏳ Melde dieses Gerät beim Server an und schicke eine Test-Mitteilung …';
        let step = 'Anmelden';
        try {
          await syncPushSub(true);
          LS.del('pushError');
          step = 'Senden';
          const res = await fetch(`${PUSH_WORKER_URL.replace(/\/$/, '')}/notify`, {
            method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await store.idToken()}` },
            body: JSON.stringify({ hid: state.hid, event: { pref: 'test', actor: 'push-test', to: [state.me], title: '🔔 Test-Mitteilung', body: 'Wenn du das liest, kommen Mitteilungen auf diesem Gerät an. 🎉', tab: 'home', tag: `test-${Date.now()}` } }),
          });
          const r = await res.json().catch(() => ({}));
          if (!res.ok) throw new Error(`Server antwortet ${res.status}${r.error ? ` (${r.error})` : ''}`);
          out.innerHTML = r.sent
            ? `✅ Der Server hat die Test-Mitteilung an <b>${plural(r.sent, 'Gerät', 'Geräte')}</b> von dir geschickt${r.failed ? `, ${r.failed} fehlgeschlagen` : ''}.<br>Kommt sie in den nächsten Sekunden <b>hier nicht</b> an, blockiert das Handy sie. Dann bitte die Schritte unter „Mitteilungen kommen nicht an?“ durchgehen, besonders die Benachrichtigungen für <b>Chrome</b> bzw. <b>Samsung Internet</b> selbst.`
            : `⚠️ Der Server hat kein angemeldetes Gerät von dir gefunden${r.failed ? ` (${r.failed} fehlgeschlagen)` : ''}${r.removed ? `, ${r.removed} abgelaufene Anmeldung entfernt` : ''}. Bitte die App einmal ganz schließen, neu öffnen und den Test wiederholen.`;
          pushDiagnose().then((h) => { const d = $('#n-diag', f); if (d) d.innerHTML = h; });
        } catch (err) {
          const msg = `${err?.name || 'Fehler'}: ${err?.message || err}`.slice(0, 160);
          LS.set('pushError', msg);
          out.innerHTML = `❌ ${step} hat nicht geklappt: <code>${esc(msg)}</code>${/push service|AbortError|registration/i.test(msg) ? '<br>Das Handy lässt keine Push-Anmeldung zu. Meist hilft: Chrome bzw. Samsung Internet aktualisieren, Google Play-Dienste aktualisieren, „Daten sparen“/Energiesparmodus aus, dann erneut versuchen.' : ''}`;
        }
      };
      f.onsubmit = async (e) => {
        e.preventDefault();
        const prefs = {
          enabled: $('#n-on', f).checked,
          trash: $('#n-trash', f).checked,
          events: Object.fromEntries(EVENT_TYPES.map(([k]) => [k, $(`#n-ev-${k}`, f).checked])),
          dayBefore: val.when === '1',
          hour: +$('#n-hour', f).value,
          mode: val.mode,
          followUp: $('#n-follow', f).checked,
          followHour: +$('#n-fh', f).value,
        };
        if (prefs.followUp && prefs.followHour <= prefs.hour) prefs.followHour = Math.min(23, prefs.hour + 3);
        const btn = e.submitter;
        if (btn) btn.disabled = true;
        const ok = await savePushPrefs(prefs);
        if (btn) btn.disabled = false;
        if (ok) { api.close(); render(); }
      };
    },
  });
}

async function savePushPrefs(prefs) {
  LS.set('notify', prefs);
  backupPushPrefs(prefs);
  if (!prefs.enabled) {
    await unsubscribePush();
    toast('🔕 Mitteilungen aus');
    return true;
  }
  if (!hasNotif()) { toast(isIOS() ? 'Bitte erst zum Home-Bildschirm hinzufügen 📱' : 'Mitteilungen werden hier nicht unterstützt', 4000); return false; }
  let perm = Notification.permission;
  if (perm !== 'granted') {
    try {
      // ältere Browser kennen nur die Rückruf-Variante
      perm = await new Promise((res) => { const p = Notification.requestPermission(res); if (p?.then) p.then(res); });
    } catch { perm = Notification.permission; }
  }
  if (perm !== 'granted') {
    LS.set('pushError', perm === 'denied' ? 'Erlaubnis abgelehnt/blockiert' : 'Erlaubnis-Abfrage nicht beantwortet');
    showPushHelp(perm);
    return false;
  }
  try {
    const active = await syncPushSub(true);
    LS.del('pushError');
    toast(active ? '🔔 Push-Mitteilungen aktiv!' : '🔔 Erinnerungen aktiv (solange die App offen ist)', 3500);
  } catch (e) {
    console.error(e);
    const msg = `${e?.name || 'Fehler'}: ${e?.message || e}`.slice(0, 160);
    LS.set('pushError', msg);
    const { b } = browserInfo();
    const noService = /push service|AbortError|not supported|NotSupported|registration/i.test(msg);
    openSheet({
      title: 'Push klappt hier noch nicht',
      html: `<p style="margin-top:0">${noService
        ? `Dieser Browser (${esc(b)}) konnte keine Verbindung zu seinem Push-Dienst herstellen. Das passiert z. B. in Opera oder in Browsern ohne Google-Dienste.`
        : 'Beim Einrichten der Push-Mitteilungen ist ein Fehler aufgetreten.'}</p>
        <p class="muted small">Am zuverlässigsten: <b>Chrome</b> auf Android, <b>Safari</b> (Home-Bildschirm-App) auf iPhone/iPad, Chrome/Edge/Firefox/Safari am Computer.</p>
        <p class="small muted">Technische Meldung: <code>${esc(msg)}</code></p>
        <div class="sheet-actions"><button class="btn primary" data-close>Okay</button></div>`,
    });
  }
  checkLocalReminders();
  return true;
}

function showPushHelp(perm) {
  openSheet({
    title: perm === 'denied' ? 'Mitteilungen sind blockiert' : 'Erlaubnis fehlt noch',
    html: `<p style="margin-top:0">${perm === 'denied'
      ? 'Mitteilungen wurden für diese App abgelehnt. Der Browser fragt dann nicht noch einmal – du kannst sie aber jederzeit selbst erlauben:'
      : 'Die Abfrage wurde geschlossen oder vom Browser still blockiert (in Chrome erscheint dann eine durchgestrichene Glocke 🔕 in der Adresszeile). So erlaubst du Mitteilungen:'}</p>
      <div class="banner" style="background:var(--fill)"><span>${permissionHelp()}</span></div>
      <p class="small muted">Danach hier noch einmal „Speichern“ tippen.</p>
      <div class="sheet-actions"><button class="btn primary" data-close>Verstanden</button></div>`,
  });
}

/* Einstellungen je Profil in der Cloud sichern → nach Neuinstallation (z. B. App neu zum
   Home-Bildschirm hinzugefügt) werden sie automatisch übernommen. */
function backupPushPrefs(prefs) {
  if (store?.mode !== 'cloud' || !state.me) return;
  store.set('notifyPrefs', state.me, { prefs, updatedAt: Date.now() }).catch(() => {});
}
/** Nach dem Start / Profilwahl: Mitteilungen ohne Zutun wieder einrichten.
 *  – gespeicherte Einstellungen des Profils übernehmen
 *  – Erlaubnis schon da (z. B. Android) → Push-Abo still neu anlegen
 *  – sonst einmal freundlich um die Erlaubnis bitten (das System verlangt dafür ein Antippen) */
let pushEnsured = false;
async function ensurePush() {
  if (!state.me || !hasNotif()) return;
  if (!LS.get('notify') && store?.mode === 'cloud') {
    const saved = await store.get('notifyPrefs', state.me).catch(() => null);
    if (saved?.prefs) LS.set('notify', saved.prefs);
  }
  const prefs = notifyPrefs();
  if (!prefs.enabled) return;
  if (Notification.permission === 'granted') {
    await syncPushSub(true).catch((e) => console.warn('Push-Sync', e));
    if (!LS.get('notify')) LS.set('notify', prefs);
    // einmal je Gerät/Profil sichern, damit es nach einer Neuinstallation wiederhergestellt werden kann
    if (LS.get('prefsBackedUp') !== state.me) { backupPushPrefs(prefs); LS.set('prefsBackedUp', state.me); }
    return;
  }
  if (Notification.permission !== 'default' || pushEnsured) return;
  if (isIOS() && !isStandalone()) return; // in Safari selbst gibt es keine Mitteilungen
  if (Date.now() - (LS.get('pushAskedAt') || 0) < 3 * 864e5) return; // „Später“ → in 3 Tagen erneut
  pushEnsured = true;
  setTimeout(() => {
    if (sheets.length) { pushEnsured = false; return; } // nicht über ein offenes Fenster legen
    openSheet({
      title: '🔔 Mitteilungen einschalten',
      html: `<p style="margin-top:0">Damit du keine Aufgaben, Tonnen und Nachrichten verpasst, sind Mitteilungen bei dir schon eingeschaltet. Dein Gerät möchte nur noch einmal kurz deine Erlaubnis.</p>
        <div class="sheet-actions"><button class="btn" data-close id="pa-later">Später</button><button class="btn primary" id="pa-ok">Erlauben</button></div>`,
      onMount(api) {
        $('#pa-later', api.el).onclick = () => LS.set('pushAskedAt', Date.now());
        $('#pa-ok', api.el).onclick = async () => {
          api.close();
          if (!(await savePushPrefs({ ...notifyPrefs(), enabled: true }))) LS.set('pushAskedAt', Date.now());
          render();
        };
      },
    });
  }, 1200);
}

/** Push-Abo beim Server (Firestore „subs“) anlegen/aktualisieren. Gibt true zurück, wenn Server-Push aktiv ist. */
async function syncPushSub(create = false) {
  const prefs = notifyPrefs();
  if (!prefs.enabled || !hasNotif() || Notification.permission !== 'granted' || !canServerPush() || !state.me) {
    LS.set('pushActive', false);
    return false;
  }
  const reg = await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (!sub && create) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64uToBytes(vapidKey()) });
  if (!sub) { LS.set('pushActive', false); return false; }
  const id = await subId(sub.endpoint);
  const old = await store.get('subs', id).catch(() => null);
  await store.set('subs', id, {
    ...(old || {}),
    memberId: state.me,
    subscription: sub.toJSON(),
    prefs,
    tz: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Berlin',
    device: navigator.userAgent.slice(0, 140),
    updatedAt: Date.now(),
    sent: old?.sent || [],
  });
  LS.set('pushActive', true);
  return true;
}
async function unsubscribePush() {
  LS.set('pushActive', false);
  try {
    const reg = await navigator.serviceWorker?.ready;
    const sub = await reg?.pushManager?.getSubscription();
    if (!sub) return;
    if (store?.mode === 'cloud') await store.remove('subs', await subId(sub.endpoint)).catch(() => {});
    await sub.unsubscribe();
  } catch (e) { console.error(e); }
}

/** Erinnerungen direkt aus der geöffneten App (wenn kein Server-Push aktiv ist) */
async function checkLocalReminders() {
  const prefs = notifyPrefs();
  if (!state.ready || !state.me || !prefs.enabled || LS.get('pushActive') || !hasNotif() || Notification.permission !== 'granted') return;
  const sent = LS.get('sentLocal', []);
  const due = dueReminders({ bins: state.trash, memberId: state.me, memberIds: memberIds(), prefs, date: today(), hour: new Date().getHours(), sent });
  if (!due.length) return;
  LS.set('sentLocal', [...due.map((r) => r.key), ...sent].slice(0, 120));
  const reg = await navigator.serviceWorker.ready;
  for (const r of due) {
    const t = reminderText(r, { memberId: state.me, nameOf: nameForPush, today: today() });
    reg.showNotification(t.title, {
      body: t.body, tag: `${r.bin.id}:${r.date}`, icon: 'icons/icon-192.png', badge: 'icons/icon-192.png',
      data: { url: './?tab=trash', bin: r.bin.id, date: r.date },
      actions: [{ action: 'done', title: '✓ Rausgestellt' }],
    });
  }
}

/** Bestätigung aus einer Mitteilung heraus (nie versehentlich zurücknehmen) */
function confirmFromNotification(binId, date) {
  const bin = state.trash.find((b) => b.id === binId);
  if (!bin) return;
  state.tab = 'trash';
  renderNow(true);
  if (doneInfo(bin, date)) return toast(`✓ ${bin.name} wurde schon von ${nameOf(doneInfo(bin, date).by)} bestätigt`);
  toggleBinDone(binId, date);
}

/* ═══════════════════════════════════════════════════════════════════════════
   Sheets: Mitglieder & Haus
   ═══════════════════════════════════════════════════════════════════════════ */
function memberForm(v, submitLabel) {
  return `<form id="mf">
    <div class="profile-photo">
      <div id="prev">${previewAv(v)}</div>
      <div class="row" style="justify-content:center;gap:8px;flex-wrap:wrap">
        <label class="btn sm attach-btn">${I.photo}${v.photo ? 'Foto ändern' : 'Profilbild wählen'}<input type="file" id="m-photo" accept="image/*" hidden></label>
        <button type="button" class="btn sm danger" id="m-photo-del" ${v.photo ? '' : 'hidden'}>Entfernen</button>
      </div>
    </div>
    <div class="field"><label for="m-name">Name</label><input id="m-name" required maxlength="30" placeholder="Dein Name" value="${esc(v.name)}" autofocus></div>
    <div class="field"><label for="m-floor">Stockwerk</label><select id="m-floor"><option value="">– keine Angabe –</option>${FLOORS.map(([k, l]) => `<option value="${k}" ${v.floor === k ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
    <div class="field"><span class="label">Emoji</span><div class="emoji-pick" id="m-emo">${MEMBER_EMOJIS.map((e) => `<button type="button" class="${e === v.emoji ? 'on' : ''}" data-e="${e}">${e}</button>`).join('')}</div></div>
    <div class="field"><span class="label">Farbe</span><div class="swatches" id="m-col">${MEMBER_COLORS.map((c) => `<button type="button" class="swatch ${c === v.color ? 'on' : ''}" style="--c:${c}" data-c="${c}" aria-label="Farbe ${c}"></button>`).join('')}</div></div>
    <div class="sheet-actions">${v.id && v.id !== state.me && state.members.length > 1 ? '<button type="button" class="btn danger" id="m-del">Entfernen</button>' : ''}<button class="btn primary" type="submit">${submitLabel}</button></div>
  </form>`;
}
const previewAv = (v) => (v.photo
  ? `<span class="av photo" style="--s:96px;--c:${esc(v.color)}"><img src="${esc(v.photo)}" alt=""></span>`
  : `<span class="av" style="--s:96px;--c:${esc(v.color)}">${esc(v.emoji)}</span>`);
function bindMemberForm(root, v, onSubmit) {
  const f = $('#mf', root);
  f.addEventListener('click', (e) => {
    const em = e.target.closest('[data-e]');
    if (em) { v.emoji = em.dataset.e; $$('#m-emo button', f).forEach((x) => x.classList.toggle('on', x === em)); }
    const c = e.target.closest('[data-c]');
    if (c) { v.color = c.dataset.c; $$('#m-col button', f).forEach((x) => x.classList.toggle('on', x === c)); }
    if (em || c) $('#prev', f).innerHTML = previewAv(v);
  });
  const photoIn = $('#m-photo', f);
  const delBtn = $('#m-photo-del', f);
  const syncPhotoUI = () => {
    $('#prev', f).innerHTML = previewAv(v);
    delBtn.hidden = !v.photo;
    photoIn.parentElement.childNodes[1].textContent = v.photo ? 'Foto ändern' : 'Profilbild wählen';
  };
  photoIn.onchange = async () => {
    const file = photoIn.files[0];
    photoIn.value = '';
    if (!file) return;
    const photo = await cropPhoto(file);
    if (photo) { v.photo = photo; syncPhotoUI(); }
  };
  delBtn.onclick = () => { v.photo = null; syncPhotoUI(); };
  f.onsubmit = (e) => {
    e.preventDefault();
    v.name = $('#m-name', f).value.trim();
    v.floor = $('#m-floor', f).value || null;
    if (v.name) onSubmit(v);
  };
  return f;
}
/** Profilbild zuschneiden: verschieben (Finger/Maus), zoomen (Regler, zwei Finger, Mausrad).
 *  Liefert ein quadratisches JPEG (320 px) als Data-URL oder null. */
function cropPhoto(file) {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onerror = () => { URL.revokeObjectURL(url); toast('⚠️ Dieses Bild kann nicht geöffnet werden'); resolve(null); };
    img.onload = () => {
      let done = false;
      const finish = (val) => { if (done) return; done = true; URL.revokeObjectURL(url); resolve(val); };
      openSheet({
        title: 'Profilbild zuschneiden',
        html: `<p class="small muted center" style="margin:0 0 12px">Verschieben mit dem Finger, zoomen mit dem Regler oder zwei Fingern.</p>
          <div class="crop-stage" id="cs"><img id="ci" alt="" draggable="false"><div class="crop-mask"></div></div>
          <div class="crop-zoom">${I.photo}<input type="range" id="cz" min="1" max="4" step="0.01" value="1" aria-label="Zoom"></div>
          <div class="sheet-actions"><button type="button" class="btn" data-close>Abbrechen</button><button type="button" class="btn primary" id="cok">Übernehmen</button></div>`,
        onClose: () => finish(null),
        onMount: (api) => {
          const stage = $('#cs', api.el), el = $('#ci', api.el), zoomIn = $('#cz', api.el);
          el.src = url;
          const W = img.naturalWidth, H = img.naturalHeight;
          let S = stage.clientWidth || 280;
          let z = 1, ox = 0, oy = 0;
          const base = () => S / Math.min(W, H);
          const clamp = () => {
            const dw = W * base() * z, dh = H * base() * z;
            ox = Math.max(-(dw - S) / 2, Math.min((dw - S) / 2, ox));
            oy = Math.max(-(dh - S) / 2, Math.min((dh - S) / 2, oy));
          };
          const draw = () => {
            clamp();
            const dw = W * base() * z, dh = H * base() * z;
            el.style.width = `${dw}px`;
            el.style.height = `${dh}px`;
            el.style.transform = `translate3d(${(S - dw) / 2 + ox}px, ${(S - dh) / 2 + oy}px, 0)`;
          };
          const setZoom = (nz) => { z = Math.max(1, Math.min(4, nz)); zoomIn.value = z; draw(); };
          new ResizeObserver(() => { S = stage.clientWidth || S; draw(); }).observe(stage);
          draw();
          zoomIn.oninput = () => setZoom(+zoomIn.value);
          stage.addEventListener('wheel', (e) => { e.preventDefault(); setZoom(z * (e.deltaY < 0 ? 1.08 : 1 / 1.08)); }, { passive: false });
          const pts = new Map();
          let pinch = null;
          stage.addEventListener('pointerdown', (e) => {
            stage.setPointerCapture(e.pointerId);
            pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
            if (pts.size === 2) {
              const [a, b] = [...pts.values()];
              pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), z };
            }
          });
          stage.addEventListener('pointermove', (e) => {
            const prev = pts.get(e.pointerId);
            if (!prev) return;
            const cur = { x: e.clientX, y: e.clientY };
            pts.set(e.pointerId, cur);
            if (pts.size === 2 && pinch) {
              const [a, b] = [...pts.values()];
              setZoom(pinch.z * (Math.hypot(a.x - b.x, a.y - b.y) / pinch.d));
            } else if (pts.size === 1) {
              ox += cur.x - prev.x; oy += cur.y - prev.y; draw();
            }
          });
          const up = (e) => { pts.delete(e.pointerId); if (pts.size < 2) pinch = null; };
          stage.addEventListener('pointerup', up);
          stage.addEventListener('pointercancel', up);
          $('#cok', api.el).onclick = () => {
            const k = base() * z;
            const dw = W * k, dh = H * k;
            const left = (S - dw) / 2 + ox, top = (S - dh) / 2 + oy;
            const c = document.createElement('canvas');
            c.width = c.height = 320;
            const ctx = c.getContext('2d');
            ctx.imageSmoothingQuality = 'high';
            ctx.drawImage(img, -left / k, -top / k, S / k, S / k, 0, 0, 320, 320);
            finish(c.toDataURL('image/jpeg', 0.86));
            api.close();
          };
        },
      });
    };
    img.src = url;
  });
}

const randomMember = () => {
  const used = new Set(state.members.map((m) => m.color));
  return {
    name: '',
    emoji: MEMBER_EMOJIS[Math.floor(Math.random() * MEMBER_EMOJIS.length)],
    color: MEMBER_COLORS.find((c) => !used.has(c)) || MEMBER_COLORS[0],
  };
};

function memberSheet(id, { asMe = false } = {}) {
  const m = id ? member(id) : null;
  const v = m ? { ...m } : randomMember();
  const other = !!m && m.id !== state.me; // fremde Profile: nur ansehen (nicht bearbeiten)
  openSheet({
    title: m ? (m.id === state.me ? 'Mein Profil' : dn(m.id)) : asMe ? 'Wer bist du?' : 'Mitglied hinzufügen',
    html: `${other ? `<div class="profile-view">
        ${avatar(m.id, 96)}
        <div class="pv-name">${nameHtml(m.id, dn(m.id))}</div>
        ${isFounder(m.id) ? '<div class="founder-line">👑 Gründer der App</div>' : ''}
        ${nickOf(m.id) ? `<div class="small muted">${esc(m.name)}</div>` : ''}
        <div class="small muted">${[m.floor ? `🏠 ${esc(floorName(m.floor))}` : '', presenceText(m.id)].filter(Boolean).join(' · ')}</div>
      </div>
      <div class="row" style="gap:8px;margin-bottom:8px"><button type="button" class="btn block primary" id="m-dm">${I.dm}Nachricht</button><button type="button" class="btn block" id="m-task">${I.tasks}Aufgabe</button></div>
      <div class="row" style="gap:8px;margin-bottom:14px"><button type="button" class="btn block poke-wide" id="m-poke">👋 Anstupsen</button><button type="button" class="btn block" id="m-parcel">📦 Paket angenommen</button></div>
      ${bdayOf(m) || isAway(m, today()) ? `<p class="small muted center" style="margin:-4px 0 14px">${[bdayOf(m) ? `🎂 ${esc(bdayLabel(bdayOf(m)))}${bdayYear(m) ? ` (${ageAtNext(m) - (daysToBday(m) === 0 ? 0 : 1)} Jahre)` : ''}` : '', isAway(m, today()) ? `🏝️ Abwesend bis ${esc(fmt(m.away.to, { day: 'numeric', month: 'long' }))}` : ''].filter(Boolean).join(' · ')}</p>` : ''}
      <div class="field nick-field"><label for="m-nick">🏷️ Dein Spitzname für ${esc(m.name)}</label><input id="m-nick" maxlength="30" placeholder="z. B. Schatz, Flocke …" value="${esc(nickOf(m.id))}">
        <p class="small muted" style="margin:6px 4px 0">Nur du siehst ihn – überall in der App statt „${esc(m.name)}“.</p></div>
      ${hasPin(m.id) && houseAdmin() === state.me ? '<button type="button" class="btn block sm" id="m-pinreset" style="margin-bottom:8px">🔓 PIN zurücksetzen</button>' : ''}
      <button type="button" class="btn block sm danger-soft" id="m-del">${I.door}Aus dem Haus entfernen</button>` : ''}${!m && !asMe ? '<p class="small muted" style="margin-top:0">Für Personen ohne eigenes Gerät – sie können trotzdem Aufgaben und Müll-Dienste bekommen.</p>' : ''}${other ? '' : memberForm(v, m ? 'Speichern' : 'Hinzufügen')}`,
    onMount: (api) => {
      const f = other ? api.el : bindMemberForm(api.el, v, (val) => {
        if (m) mutate('members', m.id, (cur) => ({ ...cur, name: val.name, emoji: val.emoji, color: val.color, photo: val.photo || null, floor: val.floor }));
        else {
          const nid = addDoc('members', { name: val.name, emoji: val.emoji, color: val.color, photo: val.photo || null, floor: val.floor, createdAt: Date.now() });
          if (asMe) { state.me = nid; LS.set('me', nid); }
        }
        toast(m ? 'Gespeichert' : `👋 Willkommen, ${val.name}!`);
        api.close();
      });
      $('#m-dm', api.el)?.addEventListener('click', () => { api.close(); chatSheet(m.id); });
      $('#m-poke', api.el)?.addEventListener('click', () => poke(m.id));
      $('#m-parcel', api.el)?.addEventListener('click', () => { api.close(); parcel(m.id); });
      $('#m-task', api.el)?.addEventListener('click', () => { api.close(); taskSheet(null, { assignee: m.id, title: `Aufgabe für ${dn(m.id)}` }); });
      const nickIn = $('#m-nick', api.el);
      nickIn?.addEventListener('change', () => {
        const val = nickIn.value.trim().slice(0, 30);
        if (val === nickOf(m.id)) return;
        mutate('members', state.me, (x) => { const n = { ...(x.nick || {}) }; if (val) n[m.id] = val; else delete n[m.id]; return { ...x, nick: n }; });
        $('.sheet-head h2', api.el).textContent = val || m.name;
        $('.pv-name', api.el).textContent = val || m.name;
        toast(val ? `🏷️ ${m.name} heißt für dich jetzt „${val}“` : 'Spitzname entfernt');
      });
      nickIn?.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); nickIn.blur(); } });
      $('#m-pinreset', api.el)?.addEventListener('click', async () => {
        if (await confirmSheet(`PIN von ${m.name} zurücksetzen? Das Profil ist danach nicht mehr geschützt, ${m.name} kann eine neue PIN festlegen.`, 'Zurücksetzen')) {
          mutate('members', m.id, (x) => { const n = { ...x }; delete n.pin; return n; });
          toast(`🔓 PIN von ${m.name} zurückgesetzt`);
          $('#m-pinreset', api.el)?.remove();
        }
      });
      $('#m-del', f)?.addEventListener('click', async () => {
        if (await confirmSheet(`${m.name} aus dem Haus entfernen? Zugewiesene Aufgaben werden „für alle“.`)) {
          state.tasks.filter((t) => t.assignee === m.id).forEach((t) => mutate('tasks', t.id, (x) => ({ ...x, assignee: null })));
          removeDoc('members', m.id);
          api.close();
        }
      });
    },
  });
}

function inviteLink() {
  const u = new URL(location.href.split('?')[0].split('#')[0]);
  u.searchParams.set('haus', state.hid);
  if (!FIREBASE_CONFIG && LS.get('fbconfig')) u.searchParams.set('cfg', b64e(JSON.stringify(LS.get('fbconfig'))));
  if (!VAPID_PUBLIC_KEY && LS.get('vapid')) u.searchParams.set('vk', LS.get('vapid'));
  return u.toString();
}

function parseConfig(text) {
  const t = text.trim();
  try { return JSON.parse(t); } catch { /* weiter */ }
  const obj = {};
  for (const m of t.matchAll(/(\w+)\s*:\s*["'`]([^"'`]+)["'`]/g)) obj[m[1]] = m[2];
  return obj.apiKey && obj.projectId ? obj : null;
}

function cloudSheet() {
  const cfg = cloudConfig();
  openSheet({
    title: 'Synchronisierung',
    html: `${store?.mode === 'cloud'
      ? `<div class="banner" style="background:color-mix(in srgb,var(--success) 16%,transparent)">✅ <span>Verbunden mit Firebase-Projekt <b>${esc(cfg?.projectId)}</b>. Alle Geräte mit dem Haus-Code sehen dieselben Daten.</span></div>`
      : `<p class="muted" style="margin-top:0">Damit alle im Haus dieselben Aufgaben, Beiträge und den Müllplan sehen, braucht die App einen kostenlosen Firebase-Speicher. Das richtet eine Person einmal ein (ca. 5 Minuten, Anleitung in der README).</p>`}
      ${FIREBASE_CONFIG ? '<p class="small muted">Die Konfiguration ist fest in <code>js/config.js</code> hinterlegt.</p>' : `
      <div class="field"><label for="cfg">Firebase-Konfiguration einfügen</label>
        <textarea id="cfg" style="min-height:150px;font-family:ui-monospace,monospace;font-size:13px" placeholder='{ "apiKey": "…", "authDomain": "…", "projectId": "…", "appId": "…" }'>${cfg ? esc(JSON.stringify(cfg, null, 2)) : ''}</textarea></div>
      ${VAPID_PUBLIC_KEY ? '' : `<div class="field"><label for="vk">VAPID Public Key (optional, für Push)</label><input id="vk" autocomplete="off" spellcheck="false" style="font-family:ui-monospace,monospace;font-size:13px" placeholder="BP…" value="${esc(LS.get('vapid') || '')}"></div>`}
      <div class="sheet-actions">
        ${cfg ? '<button class="btn danger" id="cfg-off">Trennen</button>' : ''}
        <button class="btn primary" id="cfg-save">${store?.mode === 'cloud' ? 'Aktualisieren' : 'Verbinden & Daten hochladen'}</button>
      </div>`}`,
    onMount: (api) => {
      $('#cfg-save', api.el)?.addEventListener('click', async (e) => {
        const c = parseConfig($('#cfg', api.el).value);
        if (!c) return toast('Das sieht nicht nach einer Firebase-Konfiguration aus');
        const vk = $('#vk', api.el)?.value.trim();
        if (vk) LS.set('vapid', vk); else if ($('#vk', api.el)) LS.del('vapid');
        e.target.disabled = true;
        e.target.textContent = 'Verbinde …';
        try {
          if (!state.ready) {
            // Noch kein Haus offen (Willkommensbildschirm): nur Verbindung testen und speichern
            await createStore('verbindungstest', c);
            LS.set('fbconfig', c);
            toast('✓ Verbunden! Jetzt Haus anlegen oder beitreten.');
            setTimeout(() => location.reload(), 900);
            return;
          }
          const cloud = await createStore(state.hid, c);
          if (!(await cloud.getHouse())) {
            // Lokale Daten in die Cloud übernehmen
            await cloud.setHouse(state.house || { name: 'Unser Haus', createdAt: Date.now() });
            const local = readLocal(state.hid);
            for (const col of [...COLLECTIONS, 'audio', 'chunks', 'stickers']) for (const doc of Object.values(local[col] || {})) await cloud.set(col, doc.id, doc);
          }
          LS.set('fbconfig', c);
          toast('✓ Verbunden!');
          setTimeout(() => location.reload(), 600);
        } catch (err) {
          console.error(err);
          toast('⚠️ Verbindung fehlgeschlagen – Konfiguration & Firestore-Regeln prüfen', 4500);
          e.target.disabled = false;
          e.target.textContent = 'Erneut versuchen';
        }
      });
      $('#cfg-off', api.el)?.addEventListener('click', async () => {
        if (await confirmSheet('Synchronisierung auf diesem Gerät trennen? Die App nutzt dann wieder lokale Daten.', 'Trennen')) {
          LS.del('fbconfig'); location.reload();
        }
      });
    },
  });
}

function exportData() {
  const data = { app: 'vermietertagebuch', version: 1, exportedAt: new Date().toISOString(), hid: state.hid, house: state.house };
  COLLECTIONS.forEach((c) => { data[c] = state[c]; });
  download(`vermietertagebuch-${today()}.json`, JSON.stringify(data, null, 2), 'application/json');
}
function importData() {
  const inp = document.createElement('input');
  inp.type = 'file';
  inp.accept = '.json,application/json';
  inp.onchange = async () => {
    try {
      const data = JSON.parse(await inp.files[0].text());
      if (data.app !== 'vermietertagebuch') throw new Error('falsches Format');
      if (!(await confirmSheet('Backup einspielen? Vorhandene Einträge mit gleicher ID werden überschrieben.', 'Einspielen', false))) return;
      for (const c of COLLECTIONS) for (const d of data[c] || []) await store.set(c, d.id, d);
      toast('✓ Backup wiederhergestellt');
    } catch (e) { console.error(e); toast('⚠️ Datei konnte nicht gelesen werden'); }
  };
  inp.click();
}

/* ═══════════════════════════════════════════════════════════════════════════
   Aktionen (Event-Delegation)
   ═══════════════════════════════════════════════════════════════════════════ */
const ACTIONS = {
  tab: (d) => switchTab(d.v),
  noop: () => {},
  profile: () => memberSheet(state.me),
  add: () => onFab(),
  dms: () => dmListSheet(),
  vpdiag: () => { if (houseAdmin() !== state.me) return; toggleViewportDiag(); renderNow(false); toast(LS.get('vpdiag', false) ? '🔧 Diagnose an – oben links erscheinen Messwerte' : 'Diagnose aus'); },
  'dm-open': (d) => chatSheet(d.id),
  'goto-tasks': (d) => { state.taskView = 'open'; state.taskPerson = d.v; switchTab('tasks'); },
  'goto-person': (d) => { state.taskView = 'open'; state.taskPerson = d.id === state.me ? 'mine' : d.id; switchTab('tasks'); },
  'goto-feed': (d) => { state.feedFilter = d.v; switchTab('board'); },
  'fb-new': (d) => fbSheet(d.v),
  'fb-open': (d) => fbSheet(null, d.id),
  'fb-list': () => fbListSheet(),
  'task-toggle': (d) => toggleTask(d.id),
  'task-edit': (d) => taskSheet(d.id),
  'task-nudge': (d) => nudgeTask(d.id),
  'task-new': () => taskSheet(),
  'task-view': (d) => { state.taskView = d.v; renderNow(false); },
  'task-person': (d) => { state.taskPerson = d.v; renderNow(false); },
  'tasks-clear': async () => {
    const done = state.tasks.filter((t) => t.done);
    if (done.length && await confirmSheet(`${plural(done.length, 'erledigte Aufgabe', 'erledigte Aufgaben')} endgültig löschen?`)) done.forEach((t) => removeDoc('tasks', t.id));
  },
  'bin-done': (d) => toggleBinDone(d.id, d.date),
  'bin-scope': (d) => { state.binScope = d.v; LS.set('binScope', d.v); renderNow(false); },
  'bin-view': (d) => { state.binView = d.v; LS.set('binView', d.v); renderNow(false); },
  notify: () => notifySheet(),
  'samsung-chrome': () => samsungChromeSheet(),
  'game-new': (d) => gamePicker(d.id),
  'game-open': (d) => gameSheet(d.id),
  'samsung-later': () => { LS.set('samsungHintUntil', Date.now() + 3 * 864e5); renderNow(false); },
  'push-setup': async (d, el) => {
    if (el) el.disabled = true;
    const ok = await savePushPrefs({ ...notifyPrefs(), enabled: true });
    if (el) el.disabled = false;
    if (ok) { sheets.forEach((x) => x.el.querySelector('.push-off') && x.close()); }
    render();
  },
  about: () => aboutSheet(),
  poke: (d) => poke(d.id),
  'appt-new': () => apptSheet(),
  'appt-open': (d) => apptSheet(d.id),
  defects: () => defectsSheet(),
  weather: () => weatherSheet(),
  'defect-new': () => defectSheet(),
  'defect-open': (d) => defectView(d.id),
  'appt-ev': (d) => commentsSheet(d.id),
  'appt-rsvp': (d) => apptRsvp(d.id, d.v),
  'appt-day': (d) => apptDaySheet(d.v),
  'appt-filter': (d) => { state.apptFilter = d.v; renderNow(false); },
  'appt-move': (d) => { const cm = parseISO((state.apptMonth || today().slice(0, 7)) + '-01'); cm.setMonth(cm.getMonth() + +d.v); state.apptMonth = iso(cm).slice(0, 7); renderNow(false); },
  parcel: (d) => (d.id ? parcel(d.id) : parcelPicker()),
  'parcel-done': (d) => {
    const x = state.parcels.find((y) => y.id === d.id); if (!x) return;
    haptic(10);
    mutate('parcels', d.id, (y) => ({ ...y, pickedUp: true, pickedAt: Date.now(), pickedBy: state.me }));
    if (x.for === state.me && x.by !== state.me) emit('parcel', { title: `✅ ${myName()} hat ${parcelN(x) > 1 ? 'die Pakete' : 'das Paket'} abgeholt`, body: 'Danke fürs Annehmen 🙏', to: [x.by], tab: 'home', tag: `parcel-${x.id}` });
    toast(parcelN(x) > 1 ? '✅ Pakete abgeholt' : '✅ Paket abgeholt');
  },
  shopping: (d) => shoppingSheet(d.v || null),
  'shop-private-new': () => privateListPicker(),
  'shop-private': (d) => openPrivateList([d.id]),
  'shop-list-del': async (d) => {
    if (!(await confirmSheet('Private Einkaufsliste mit allen Einträgen löschen?', 'Löschen'))) return;
    shopItems(d.v).forEach((x) => removeDoc('shopping', x.id));
    removeDoc('shopping', d.v);
    sheets.at(-1)?.close?.();
  },
  'shop-toggle': (d) => {
    const x = state.shopping.find((y) => y.id === d.id); if (!x) return;
    haptic(10);
    mutate('shopping', d.id, (y) => ({ ...y, done: !y.done, doneBy: y.done ? null : state.me, doneAt: y.done ? null : Date.now() }));
  },
  'shop-del': (d) => removeDoc('shopping', d.id),
  'shop-clear': async (d) => { if (await confirmSheet('Alles Besorgte von der Liste entfernen?', 'Aufräumen')) shopDone(d.v || null).forEach((x) => removeDoc('shopping', x.id)); },
  loans: () => loansSheet(),
  'loan-back': (d) => {
    const x = state.loans.find((y) => y.id === d.id); if (!x) return;
    mutate('loans', d.id, (y) => ({ ...y, returned: true, returnedAt: Date.now() }));
    const other = x.owner === state.me ? x.borrower : x.owner;
    emit('loan', { title: `✅ ${x.item} ist zurück`, body: `${myName()} hat es als zurückgegeben markiert`, to: [other], tab: 'house', tag: `loan-${x.id}` });
    toast(`✅ ${x.item} ist zurück`);
  },
  'loan-del': (d) => removeDoc('loans', d.id),
  'bday-set': () => birthdaySheet(),
  'away-set': () => awaySheet(),
  'bin-new': () => binSheet(),
  'bin-edit': (d) => binSheet(d.id),
  'ics-import': () => icsImport(),
  'ics-export': () => icsExport(),
  'cal-move': (d) => {
    const cm = parseISO((state.calMonth || today().slice(0, 7)) + '-01');
    cm.setMonth(cm.getMonth() + +d.v);
    state.calMonth = iso(cm).slice(0, 7);
    renderNow(false);
  },
  'cal-day': (d) => {
    const body = () => {
    const ps = pickups(d.v, d.v, state.binScope);
    const ev = state.feed.filter((p) => p.type === 'event' && p.event?.date === d.v);
    if (!ps.length && !ev.length) return '<p class="muted center" style="margin:4px 0 0">An diesem Tag ist noch nichts eingetragen.</p>';
    return `<div class="list card tight">${ps.map((p) => `<div class="list-item">${binIcon(p.bin)}<div class="main"><div class="title">${esc(p.bin.name)}</div><div class="sub bin-who">${binWhoHtml(p)}</div></div></div><div class="confirm-row">${confirmBox(p)}</div>`).join('')}
        ${ev.map((p) => `<div class="list-item"><span class="bin-icon" style="--c:#ff3b30">${I.cal}</span><div class="main"><div class="title">${esc(p.event.title)}</div><div class="sub">${p.event.time ? `${esc(p.event.time)} Uhr` : 'Ganztägig'}${p.event.location ? ` · ${esc(p.event.location)}` : ''}</div></div></div>`).join('')}</div>`;
    };
    openSheet({
      title: fmtLong(d.v),
      html: `<div id="cd">${body()}</div>
        <div class="menu-list" style="margin-top:12px">
          <button data-day-act="bin">${I.trash}<span>Tonne ab diesem Tag anlegen<span class="desc">z. B. Restmüll alle 2 Wochen ab ${esc(fmt(d.v, { day: 'numeric', month: 'long' }))}</span></span></button>
          <button data-day-act="appt">${I.cal}<span>Termin an diesem Tag<span class="desc">Grillabend, Handwerker, Geburtstag …</span></span></button>
        </div>`,
      refresh: (api) => { $('#cd', api.el).innerHTML = body(); },
      onMount: (api) => api.body.addEventListener('click', (e) => {
        const b = e.target.closest('[data-day-act]');
        if (!b) return;
        api.close();
        setTimeout(() => (b.dataset.dayAct === 'bin' ? binSheet(null, { start: d.v }) : apptSheet(null, { date: d.v })), 150);
      }),
    });
  },
  'feed-filter': (d) => { state.feedFilter = d.v; renderNow(false); },
  'show-more': (d) => { SHOWN.set(d.k, Math.max(+d.s, SHOWN.get(d.k) || +d.s) + +d.s); renderNow(false); },
  'show-less': (d, el) => {
    const top = el.closest('.sheet-body, .dm-list, #clist') ? null : el.getBoundingClientRect().top;
    SHOWN.delete(d.k); renderNow(false);
    if (top != null) requestAnimationFrame(() => { const b = document.querySelector(`[data-act="show-more"][data-k="${CSS.escape(d.k)}"]`); b?.scrollIntoView({ block: 'center' }); });
  },
  'text-toggle': (d) => { OPEN_TEXT.has(d.k) ? OPEN_TEXT.delete(d.k) : OPEN_TEXT.add(d.k); renderNow(false); },
  compose: (d) => (d.v === 'draw' ? mmDrawSheet() : composeSheet(d.v)),
  'mm-guess': (d) => mmGuessSheet(d.id),
  'mm-view': (d) => mmGuessSheet(d.id),
  'mm-reveal': (d) => mmReveal(d.id),
  like: (d) => toggleLike(d.id),
  react: (d) => react(d.id, d.e),
  'react-pick': (d) => reactSheet(d.id),
  'voice-play': (d) => playVoice(d.id),
  'media-open': (d) => openViewer(d.id, +d.i),
  comments: (d) => commentsSheet(d.id),
  'post-menu': (d) => postMenu(d.id),
  vote: (d) => vote(d.id, d.opt),
  rsvp: (d) => rsvp(d.id, d.v),
  'member-new': () => memberSheet(null),
  'member-edit': (d) => memberSheet(d.id),
  theme: (d) => { LS.set('theme', d.v); applyTheme(); renderNow(false); },
  palette: (d) => { const pal = PALETTES[d.v]; if (pal && !paletteAvailable(pal)) { if (paletteSoon(pal)) { haptic(8); toast(`🎆 ${pal.name} ist ab ${fmtFrom(pal.from)} verfügbar`); } return; } LS.set('palette', d.v); applyPalette(); haptic(8); renderNow(false); },
  cloud: () => cloudSheet(),
  'copy-invite': async () => {
    try { await navigator.clipboard.writeText(inviteLink()); toast('🔗 Einladungslink kopiert'); } catch { prompt('Einladungslink:', inviteLink()); }
  },
  'share-invite': async () => {
    try { await navigator.share({ title: 'Vermietertagebuch', text: `Komm in unser Haus „${state.house?.name || ''}“ im Vermietertagebuch 🏠`, url: inviteLink() }); } catch { /* abgebrochen */ }
  },
  'house-rename': () => {
    openSheet({
      title: 'Haus umbenennen',
      html: `<form id="hf"><div class="field"><label for="h-name">Name</label><input id="h-name" maxlength="40" value="${esc(state.house?.name || '')}" autofocus></div><div class="sheet-actions"><button class="btn primary">Speichern</button></div></form>`,
      onMount: (api) => {
        $('#hf', api.el).onsubmit = async (e) => {
          e.preventDefault();
          const name = $('#h-name', api.el).value.trim();
          if (!name) return;
          state.house = { ...(state.house || {}), name };
          await store.setHouse(state.house);
          render(); api.close();
        };
      },
    });
  },
  export: () => exportData(),
  import: () => importData(),
  'switch-user': () => whoAreYou(true),
  leave: async () => {
    if (await confirmSheet('Haus auf diesem Gerät verlassen? Die Daten bleiben für alle anderen erhalten. Du kannst mit dem Code jederzeit zurück.', 'Verlassen')) {
      LS.del('house'); LS.del('me'); location.reload();
    }
  },
};
document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]');
  if (!el || el.closest('form#f')) return;
  const fn = ACTIONS[el.dataset.act];
  if (fn) { e.preventDefault(); fn(el.dataset, el, e); }
});

/* ═══════════════════════════════════════════════════════════════════════════
   Onboarding
   ═══════════════════════════════════════════════════════════════════════════ */
/* ─── Farbschemata ────────────────────────────────────────────────────────
   accent/accent2: Akzentfarben (hell, dunkel), light/dark: die vier Hintergrund-Farbflecken */
const PALETTES = {
  indigo: { name: 'Indigo', accent: ['#0a7cff', '#3d9bff'], accent2: ['#5e5ce6', '#7d7aff'],
    light: ['#7cc4ff', '#ffb1d6', '#b9a7ff', '#ffd89a'], dark: ['#1f5fd1', '#a8326e', '#5a3fd1', '#b8701a'] },
  ocean: { name: 'Ozean', accent: ['#0891b2', '#22c3e6'], accent2: ['#0f766e', '#2dd4bf'],
    light: ['#7dd3fc', '#99f6e4', '#a5b4fc', '#bae6fd'], dark: ['#0c4a6e', '#115e59', '#1e3a8a', '#155e75'] },
  sunset: { name: 'Sonnenuntergang', accent: ['#ea580c', '#fb8c3c'], accent2: ['#db2777', '#f472b6'],
    light: ['#fdba74', '#f9a8d4', '#fca5a5', '#fde68a'], dark: ['#9a3412', '#9d174d', '#7f1d1d', '#92400e'] },
  forest: { name: 'Wald', accent: ['#16a34a', '#34d36e'], accent2: ['#65a30d', '#a3e635'],
    light: ['#86efac', '#d9f99d', '#a7f3d0', '#fde68a'], dark: ['#14532d', '#3f6212', '#065f46', '#713f12'] },
  rose: { name: 'Rosé', accent: ['#e11d74', '#f472b6'], accent2: ['#a855f7', '#c084fc'],
    light: ['#fbcfe8', '#f5d0fe', '#fecdd3', '#ddd6fe'], dark: ['#831843', '#701a75', '#881337', '#4c1d95'] },
  graphite: { name: 'Graphit', accent: ['#3f3f46', '#d4d4d8'], accent2: ['#52525b', '#a1a1aa'],
    light: ['#d4d4d8', '#e4e4e7', '#cbd5e1', '#e7e5e4'], dark: ['#27272a', '#3f3f46', '#1e293b', '#292524'] },
  // Sonder-Farbschema Weihnachten – nur bis einschließlich 26.12.2026, ab dem 27.12.2026 automatisch weg
  xmas: { name: 'Weihnachten', until: '2026-12-27', badge: 'bis 26.12.', accent: ['#c8202f', '#ff5a64'], accent2: ['#1d7f45', '#3fcf7c'],
    light: ['#ffb0b5', '#b7e4c4', '#ffe2a0', '#f6cfd4'], dark: ['#8c1b28', '#1b5a37', '#7f6116', '#5e1a28'], badgeBg: 'linear-gradient(90deg, #e23b45, #2fa35f)' },
  // Sonder-Farbschema Silvester – vom 27.12.2026 bis einschließlich 1.1.2027
  silvester: { name: 'Silvester', from: '2026-12-27', until: '2027-01-02', badge: 'bis 1.1.', accent: ['#a4700f', '#f5c451'], accent2: ['#db2777', '#f472b6'],
    // Regenbogen: Rot, Gelb, Violett, Grün in den Ecken + weicher Regenbogen-Schleier (CSS html.pal-silvester)
    light: ['#ff8a8a', '#ffd166', '#a78bfa', '#6ee7b7'], dark: ['#b4233c', '#b7791f', '#5b3fd6', '#0f8a6a'],
    swatch: ['linear-gradient(135deg, #f9a8d4, #67e8f9 55%, #fcd34d)', 'linear-gradient(135deg, #9d174d, #0e7490 55%, #a16207)'], // bisheriges Symbol in der Auswahl
    badgeBg: 'linear-gradient(90deg, #ff5f6d, #ffb347, #ffe66d, #6ee7a8, #4cc9f0, #7b6cff, #d66bff)' },
};
/** Ist ein Farbschema heute verfügbar? (zeitlich begrenzte verschwinden ab ihrem Enddatum) */
const paletteAvailable = (p) => !!p && (!p.from || today() >= p.from) && (!p.until || today() < p.until);
/** Erscheint bald: schon sichtbar (ausgegraut), aber noch nicht wählbar */
const paletteSoon = (p) => !!p?.from && today() < p.from;
const fmtFrom = (d) => `${+d.slice(8, 10)}.${+d.slice(5, 7)}.`;
/** Relative Leuchtdichte (WCAG) einer Hex-Farbe */
function luminance(hex) {
  const m = String(hex).replace('#', '').match(/^([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i);
  if (!m) return 0.2;
  const [r, g, b] = m.slice(1).map((x) => { const c = parseInt(x, 16) / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
const contrast = (a, b) => { const x = luminance(a), y = luminance(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
const darken = (hex, t) => '#' + String(hex).replace('#', '').match(/../g).map((x) => Math.round(parseInt(x, 16) * (1 - t)).toString(16).padStart(2, '0')).join('');
/** Knopf-Farben: möglichst weiße Schrift (Knopf dafür etwas dunkler), sonst dunkle Schrift – immer Kontrast ≥ 4,5:1 */
function buttonColors(hex) {
  if (!/^#[0-9a-f]{6}$/i.test(hex)) return { bg: hex, fg: '#ffffff' };
  for (let t = 0; t <= 0.3; t += 0.02) {
    const bg = t ? darken(hex, t) : hex;
    if (contrast(bg, '#ffffff') >= 4.5) return { bg, fg: '#ffffff' };
  }
  return { bg: hex, fg: '#111216' };
}
const isDark = () => {
  const t = LS.get('theme', 'auto');
  return t === 'dark' || (t === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
};
function applyPalette() {
  let key = LS.get('palette', 'indigo');
  // Abgelaufenes Sonder-Farbschema → zurück auf Indigo
  if (!PALETTES[key] || !paletteAvailable(PALETTES[key])) {
    // Wer Weihnachten hatte, bekommt ab dem 27.12. automatisch Silvester, danach wieder Indigo
    key = key === 'xmas' && paletteAvailable(PALETTES.silvester) ? 'silvester' : 'indigo';
    LS.set('palette', key); LS.del('accentCustom');
  } // abgelaufen oder entfernt (z. B. GTA VI, eigene Farbe)
  const custom = LS.get('accentCustom', null);
  const p = PALETTES[key] || PALETTES.indigo;
  const d = isDark() ? 1 : 0;
  const st = document.documentElement.style;
  const accent = key === 'custom' && custom ? custom : p.accent[d];
  st.setProperty('--accent', accent);
  // Knöpfe & Akzentflächen: gut lesbare Schrift, Fläche bei Bedarf leicht abgedunkelt
  const btn = buttonColors(accent);
  st.setProperty('--accent-btn', btn.bg);
  st.setProperty('--on-accent', btn.fg);
  st.setProperty('--accent-2', key === 'custom' && custom ? `color-mix(in srgb, ${custom} 70%, #7d7aff)` : p.accent2[d]);
  const blobs = key === 'custom' && custom
    ? [custom, `color-mix(in srgb, ${custom} 55%, ${d ? '#000' : '#fff'})`, `color-mix(in srgb, ${custom} 60%, #ff7ab6)`, `color-mix(in srgb, ${custom} 50%, #ffd27a)`]
    : p[d ? 'dark' : 'light'];
  blobs.forEach((c, i) => st.setProperty(`--blob-${i + 1}`, c));
  document.documentElement.classList.toggle('pal-silvester', key === 'silvester'); // Konfetti im Hintergrund
  // Für die Startanimation merken (wird beim nächsten Start sofort im HTML genutzt)
  LS.set('splash', { accent: btn.bg, fg: btn.fg, blobs: blobs.slice(0, 3), until: p.until || null }); // Sonderfarben: Startbildschirm ignoriert sie nach Ablauf
}
/** Winterzeit: Weihnachtsmützen auf den Profilbildern – ab dem 27.12.2026 automatisch wieder weg */
const XMAS_UNTIL = '2026-12-27';
const syncSeason = () => document.documentElement.classList.toggle('xmas', today() < XMAS_UNTIL);
/* ─── Leiser Schneefall auf der Startseite (Winterzeit, bis einschließlich 26.12.2026) ───
   Bewusst unaufdringlich: wenige kleine, sehr durchsichtige Flocken, die langsam vor den Kacheln
   rieseln (nicht anklickbar). Davor statt dahinter, weil das Milchglas der Kacheln sonst bei jedem Bild
   neu berechnet werden müsste. Läuft nur auf der Startseite und nur, solange die App sichtbar ist. */
// Schnee: die Ebenen legt index.html an (schon für die Startanimation), hier nur ein- und ausschalten
function syncSnow() {
  const want = today() < XMAS_UNTIL && !matchMedia('(prefers-reduced-motion: reduce)').matches;
  const el = document.getElementById('snow') || (want ? window.vtSnow?.() : null);
  if (el) el.hidden = !want;
  syncFireworks();
}
/* ─── Silvester-Feuerwerk (27.12.2026 bis 1.1.2027) ───────────────────────────────────────────────
   Wie der Schneefall: eine durchsichtige Ebene über dem Inhalt, die nichts abfängt. Damit alles lesbar
   bleibt: wenige, kleine und halbtransparente Raketen, vor allem im oberen Bereich. Gezeichnet wird nur,
   solange gerade etwas leuchtet; dazwischen ruht die Ebene komplett (spart Akku). */
// Das Feuerwerk selbst steht in index.html (läuft dort schon während der Startanimation)
const makeFireworks = (host, opts) => window.vtMakeFireworks(host, opts);

const NYE_FROM = '2026-12-27', NYE_UNTIL = '2027-01-02';
const NEW_YEAR = new Date(2027, 0, 1, 0, 0, 0).getTime(); // Mitternacht nach Ortszeit
const isNye = () => today() >= NYE_FROM && today() < NYE_UNTIL;
let fireworks = null;
function syncFireworks() {
  const want = isNye() && !matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!want) { fireworks?.stop(); const el = document.getElementById('fw'); if (el) el.hidden = true; return; }
  let el = document.getElementById('fw');
  if (!el) { el = document.createElement('div'); el.id = 'fw'; el.setAttribute('aria-hidden', 'true'); document.body.appendChild(el); }
  el.hidden = false;
  fireworks ||= window.vtFw || makeFireworks(el, { paused: () => document.documentElement.classList.contains('sheet-open'), light: () => !isDark() });
  if (!fireworks.running) fireworks.start();
}
/** Countdown-Kachel auf der Startseite (27.–31.12.), am 1.1. ein Neujahrsgruß */
function nyeParts(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  return { d: Math.floor(s / 86400), h: Math.floor((s % 86400) / 3600), m: Math.floor((s % 3600) / 60), s: s % 60 };
}
const pad2 = (n) => String(n).padStart(2, '0');
function nyeCard() {
  if (!isNye()) return '';
  const left = NEW_YEAR - Date.now();
  if (left <= 0) return `<div class="card nye-card happy"><div class="nye-emo" aria-hidden="true">🎉🥂🎆</div><div class="nye-title">Frohes neues Jahr 2027!</div><p class="nye-sub">Auf ein tolles Jahr zusammen im Haus 💛</p></div>`;
  const p = nyeParts(left);
  // Stunden/Minuten/Sekunden füllt nyeTick() direkt nach dem Zeichnen (und jede Sekunde) ein → das HTML bleibt
  // über den Tag gleich und die Startseite wird nicht bei jeder Kleinigkeit komplett neu aufgebaut
  const unit = (k, v, l) => `<div class="nye-u"><b data-u="${k}">${k === 'd' ? v : ''}</b><span>${l}</span></div>`;
  return `<div class="card nye-card" role="timer" aria-label="Countdown bis 2027">
    <div class="nye-title">🎆 Countdown bis 2027</div>
    <div class="nye-cd" id="nye-cd">${unit('d', p.d, p.d === 1 ? 'Tag' : 'Tage')}${unit('h', p.h, 'Std')}${unit('m', p.m, 'Min')}${unit('s', p.s, 'Sek')}</div>
    <p class="nye-sub">${p.d ? 'Silvester naht! Wer feiert mit? 🥂' : 'Heute ist Silvester! Guten Rutsch 🥂'}</p>
  </div>`;
}
let nyeCheered = false;
setInterval(() => {
  if (!isNye() && Date.now() < NEW_YEAR) return;
  const left = NEW_YEAR - Date.now();
  if (left <= 0 && !nyeCheered && left > -60000) { // genau um Mitternacht (App offen)
    nyeCheered = true;
    fireworks?.celebrate(15000); haptic([30, 60, 30, 60, 60]);
    toast('🎉 Frohes neues Jahr 2027!', 6000);
    render();
    return;
  }
  nyeTick();
}, 1000);
function nyeTick() {
  const cd = document.getElementById('nye-cd'), left = NEW_YEAR - Date.now();
  if (!cd || left <= 0) return;
  const p = nyeParts(left);
  for (const k of ['d', 'h', 'm', 's']) { const b = cd.querySelector(`[data-u="${k}"]`); const v = k === 'd' ? String(p[k]) : pad2(p[k]); if (b && b.textContent !== v) b.textContent = v; }
  const card = cd.closest('.nye-card');
  card?.classList.toggle('final', left < 60000);
}
function applyTheme() {
  syncSeason();
  const t = LS.get('theme', 'auto');
  if (t === 'auto') document.documentElement.removeAttribute('data-theme');
  else document.documentElement.dataset.theme = t;
  applyPalette();
}
function paletteHtml() {
  const cur = LS.get('palette', 'indigo');
  const d = isDark() ? 1 : 0;
  // Kommende Farbschemata schon zeigen, aber erst ab ihrem Startdatum auswählbar
  return `<div class="palettes">${Object.entries(PALETTES).filter(([, p]) => paletteAvailable(p) || paletteSoon(p)).map(([k, p]) => { const soon = !paletteAvailable(p), badge = soon ? `ab ${fmtFrom(p.from)}` : p.badge; return `
    <button class="palette ${cur === k ? 'on' : ''} ${p.until ? 'limited' : ''} ${soon ? 'soon' : ''}" data-act="palette" data-v="${k}" ${soon ? 'aria-disabled="true"' : ''} aria-label="Farbschema ${p.name}${soon ? ` (ab ${fmtFrom(p.from)} verfügbar)` : p.until ? ` (nur ${p.badge})` : ''}">${badge ? `<b class="pal-badge" style="${p.badgeBg ? `background:${p.badgeBg}` : ''}">${badge}</b>` : ''}
      <span class="pal-swatch" style="background:${p.swatch?.[d] || `linear-gradient(135deg, ${p[d ? 'dark' : 'light'][0]}, ${p[d ? 'dark' : 'light'][1]} 55%, ${p[d ? 'dark' : 'light'][2]})`}"><i style="background:${p.accent[d]}"></i></span>
      <span>${p.name}</span></button>`; }).join('')}
  </div>`;
}

const LOGO = `<div class="logo"><img src="icons/icon-192.png?v=4" alt=""></div>`;

function showWelcome() {
  $('#dock').hidden = true;
  const hasCloud = !!cloudConfig();
  $('#view').innerHTML = `<div class="welcome"><div class="card center">
    ${LOGO}
    <h1>Vermietertagebuch</h1>
    <p class="muted" style="margin:0 0 22px">Aufgaben, Müllabfuhr, Social Hub, Umfragen und Termine für eure ganze Hausgemeinschaft.</p>
    <form id="new" style="text-align:left">
      <div class="field"><label for="w-name">Wie heißt euer Haus?</label><input id="w-name" maxlength="40" placeholder="z. B. Villa Kunterbunt" required></div>
      <button class="btn primary block">${I.sparkle}Neues Haus anlegen</button>
    </form>
    <div class="divider">oder</div>
    <form id="join" style="text-align:left">
      <div class="field"><label for="w-code">Haus-Code</label><input id="w-code" placeholder="XXXXX-XXXXX" autocapitalize="characters" autocomplete="off" required style="text-transform:uppercase;letter-spacing:.08em"></div>
      <button class="btn block">${I.door}Beitreten</button>
    </form>
    ${hasCloud ? '' : `<p class="small muted" style="margin:18px 0 0">Zum Beitreten auf mehreren Geräten wird die Synchronisierung benötigt. Am einfachsten: den Einladungslink öffnen. <button class="link" style="color:var(--accent);font-weight:650" id="w-cloud">Selbst einrichten</button></p>`}
  </div></div>`;
  $('#new').onsubmit = async (e) => {
    e.preventDefault();
    const name = $('#w-name').value.trim();
    const hid = genCode();
    e.submitter && (e.submitter.disabled = true);
    try {
      await connect(hid, { create: { name, createdAt: Date.now() } });
    } catch (err) {
      console.error(err);
      toast('⚠️ Konnte das Haus nicht anlegen');
      e.submitter && (e.submitter.disabled = false);
    }
  };
  $('#join').onsubmit = async (e) => {
    e.preventDefault();
    const hid = normCode($('#w-code').value);
    if (!cloudConfig()) return toast('Bitte zuerst die Synchronisierung einrichten oder den Einladungslink nutzen', 4000);
    try { await connect(hid); } catch (err) { console.error(err); toast('⚠️ Verbindung fehlgeschlagen'); }
  };
  $('#w-cloud')?.addEventListener('click', () => cloudSheet());
}

/* ─── Profil-PIN: schützt ein Profil davor, dass andere es aus Versehen öffnen ──────────────────
   Gespeichert wird nie die PIN selbst, sondern nur ein gesalzener PBKDF2-Hash im Profil. */
const pinBytes = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
const pinB64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
async function pinHash(pin, saltB64, iter = 120000) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
  return pinB64(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: pinBytes(saltB64), iterations: iter }, key, 256));
}
async function pinMake(pin) {
  const salt = pinB64(crypto.getRandomValues(new Uint8Array(16)));
  return { salt, hash: await pinHash(pin, salt), iter: 120000, len: pin.length, at: Date.now() };
}
async function pinCheck(m, pin) {
  if (!m?.pin?.hash) return true;
  try { return (await pinHash(pin, m.pin.salt, m.pin.iter || 120000)) === m.pin.hash; } catch { return false; }
}
const hasPin = (id) => !!member(id)?.pin?.hash;

/** PIN-Eingabe mit Ziffernfeld. mode: 'check' (prüft gegen Profil `id`) oder 'new' (gibt die gewählte PIN zurück) */
function pinSheet({ id = null, mode = 'check', title, sub = '' }) {
  return new Promise((resolve) => {
    let val = '', done = false, busy = false;
    const need = mode === 'check' ? member(id)?.pin?.len || 0 : 0; // bekannte Länge → sofort prüfen
    const lockKey = `pinLock_${id}`;
    let onKey = () => {};
    const s = openSheet({
      title,
      html: `<div class="pin-box">
          ${id && mode === 'check' ? `<div class="pin-av">${avatar(id, 64)}</div>` : ''}
          ${sub ? `<p class="small muted center pin-sub">${esc(sub)}</p>` : ''}
          <div class="pin-dots" id="pin-dots" aria-live="polite"></div>
          <p class="small center pin-msg" id="pin-msg"></p>
          <div class="pin-keys" id="pin-keys">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => `<button type="button" data-k="${n}">${n}</button>`).join('')}
            ${mode === 'check' && id !== state.me ? '<button type="button" class="pin-aux" data-forgot>Vergessen?</button>' : '<span></span>'}
            <button type="button" data-k="0">0</button>
            <button type="button" class="pin-aux" data-k="del" aria-label="Löschen">⌫</button></div>
          ${need ? '' : '<div class="sheet-actions"><button class="btn primary block" type="button" id="pin-ok" disabled>Weiter</button></div>'}
        </div>`,
      onClose: () => { document.removeEventListener('keydown', onKey); if (!done) resolve(null); },
      onMount: (api) => {
        const dots = $('#pin-dots', api.el), msg = $('#pin-msg', api.el), ok = $('#pin-ok', api.el);
        const draw = () => {
          const n = need || Math.max(4, val.length);
          dots.innerHTML = Array.from({ length: n }, (_, i) => `<i class="${i < val.length ? 'on' : ''}"></i>`).join('');
          if (ok) ok.disabled = val.length < 4;
        };
        const fail = (t) => { msg.textContent = t; msg.classList.add('err'); dots.classList.remove('shake'); void dots.offsetWidth; dots.classList.add('shake'); haptic(30); val = ''; draw(); };
        const submit = async () => {
          if (busy) return;
          if (mode === 'new') { done = true; resolve(val); api.close(); return; }
          const lock = LS.get(lockKey, null);
          if (lock && lock.until > Date.now()) return fail(`Zu viele Versuche – bitte ${Math.ceil((lock.until - Date.now()) / 1000)} s warten`);
          busy = true; msg.textContent = ''; msg.classList.remove('err');
          const good = await pinCheck(member(id), val);
          busy = false;
          if (good) { LS.del(lockKey); done = true; haptic(12); resolve(true); api.close(); return; }
          const tries = (lock?.tries || 0) + 1;
          LS.set(lockKey, tries >= 5 ? { tries: 0, until: Date.now() + 30_000 } : { tries, until: 0 });
          fail(tries >= 5 ? 'Zu viele Versuche – bitte 30 s warten' : 'Falsche PIN – versuch es nochmal');
        };
        const press = (k) => {
          if (busy) return;
          if (k === 'del') val = val.slice(0, -1);
          else if (val.length < 8) val += k;
          msg.textContent = ''; msg.classList.remove('err');
          draw(); haptic(5);
          if (need && val.length === need) submit();
        };
        $('#pin-keys', api.el).addEventListener('click', (e) => {
          if (e.target.closest('[data-forgot]')) {
            const adm = houseAdmin();
            return toast(adm && adm !== id ? `🔑 ${dn(adm)} kann die PIN unter „Haus“ im Profil von ${dn(id)} zurücksetzen` : '🔑 Die Hausverwaltung kann die PIN zurücksetzen', 5000);
          }
          const b = e.target.closest('[data-k]'); if (b) press(b.dataset.k);
        });
        ok?.addEventListener('click', submit);
        onKey = (e) => {
          if (sheets.at(-1) !== api) return;
          if (/^[0-9]$/.test(e.key)) { e.preventDefault(); press(e.key); } else if (e.key === 'Backspace') { e.preventDefault(); press('del'); } else if (e.key === 'Enter' && val.length >= 4) { e.preventDefault(); submit(); }
        };
        document.addEventListener('keydown', onKey);
        draw();
      },
    });
    void s;
  });
}

/** Eigene PIN festlegen, ändern oder entfernen (unter „Profil wechseln“) */
async function pinSetup() {
  const me = state.me;
  if (!me || !member(me)) return;
  if (hasPin(me) && !(await pinSheet({ id: me, title: '🔒 Aktuelle PIN', sub: 'Bestätige zuerst deine aktuelle PIN' }))) return;
  const a = await pinSheet({ mode: 'new', title: hasPin(me) ? '🔒 Neue PIN wählen' : '🔒 PIN festlegen', sub: 'Wähle 4 bis 8 Ziffern, die du dir gut merken kannst' });
  if (!a) return;
  const b = await pinSheet({ mode: 'new', title: '🔒 PIN wiederholen', sub: 'Gib deine neue PIN zur Sicherheit nochmal ein' });
  if (!b) return;
  if (a !== b) return toast('Die PINs stimmen nicht überein – bitte nochmal', 3500);
  const pin = await pinMake(a);
  mutate('members', me, (x) => ({ ...x, pin }));
  toast('🔒 Dein Profil ist jetzt mit PIN geschützt');
}
async function pinRemove() {
  const me = state.me;
  if (!hasPin(me)) return;
  if (!(await pinSheet({ id: me, title: '🔓 PIN entfernen', sub: 'Bestätige deine PIN, um den Schutz auszuschalten' }))) return;
  mutate('members', me, (x) => { const n = { ...x }; delete n.pin; return n; });
  toast('🔓 PIN-Schutz ausgeschaltet');
}

function whoAreYou(switching = false) {
  const synced = () => state.synced.has('members');
  const pinSetHtml = () => {
    const me = state.me && member(state.me);
    if (!me) return '';
    const on = hasPin(state.me);
    return `<div class="card tight pin-set">
      <div class="pin-set-head"><span class="pin-set-ico">${on ? '🔒' : '🔓'}</span><div class="main"><div class="title">PIN-Schutz für „${esc(String(me.name || '').trim())}“</div>
        <div class="small muted">${on ? 'Aktiv: Zum Wechseln in dein Profil wird deine PIN abgefragt.' : 'Schütze dein Profil mit einer eigenen PIN, damit niemand aus Versehen hineinwechselt.'}</div></div></div>
      <div class="row pin-set-btns">${on ? '<button type="button" class="btn sm" data-pinset>PIN ändern</button><button type="button" class="btn sm danger-soft" data-pinoff>PIN entfernen</button>' : '<button type="button" class="btn sm primary" data-pinset>🔒 PIN festlegen</button>'}</div>
    </div>`;
  };
  const pickHtml = () => {
    const people = membersSorted();
    if (!people.length) {
      return synced()
        ? '<p class="muted center" style="margin:0">Noch niemand im Haus – du bist die erste Person! Erstelle unten dein Profil.</p>'
        : '<div class="center" style="padding:10px 0"><div class="spinner" style="margin:0 auto 10px"></div><p class="small muted" style="margin:0">Profile werden geladen …</p></div>';
    }
    return `<div class="profile-pick">${people.map((p) => `<button data-pick="${p.id}" class="${p.id === state.me ? 'on' : ''}">${hasPin(p.id) ? '<span class="pin-lock" aria-label="mit PIN geschützt">🔒</span>' : ''}${avatar(p.id, 56)}<span>${esc(p.name)}</span>${presenceText(p.id) && p.id !== state.me ? `<span class="small">${presenceText(p.id)}</span>` : ''}</button>`).join('')}</div>`;
  };
  const s = openSheet({
    title: switching ? 'Profil wechseln' : 'Willkommen im Haus! 👋',
    html: `<div class="who-step">
        <div class="label" style="margin:0 4px 8px">Du bist schon dabei? Wähle dein Profil:</div>
        <div id="who-pick">${pickHtml()}</div>
      </div>
      ${switching ? `<div id="who-pin">${pinSetHtml()}</div>` : ''}
      <div class="divider">oder</div>
      <button type="button" class="btn block" id="who-new-btn">${I.plus}Neues Profil erstellen</button>
      <div id="who-new" hidden>
        <div class="label" style="margin:0 4px 8px">Wie sollen dich die anderen sehen?</div>
        ${memberForm(randomMember(), 'Profil erstellen')}
      </div>`,
    refresh: (api) => {
      $('#who-pick', api.el).innerHTML = pickHtml();
      const wp = $('#who-pin', api.el); if (wp) wp.innerHTML = pinSetHtml();
      // Erst-Person: Formular direkt zeigen
      if (synced() && !state.members.length) { $('#who-new', api.el).hidden = false; $('#who-new-btn', api.el).hidden = true; }
    },
    onMount: (api) => {
      api.body.addEventListener('click', async (e) => {
        if (e.target.closest('[data-pinset]')) return pinSetup();
        if (e.target.closest('[data-pinoff]')) return pinRemove();
        const b = e.target.closest('[data-pick]');
        if (b) {
          const pid = b.dataset.pick;
          if (pid !== state.me && hasPin(pid)) {
            if (!(await pinSheet({ id: pid, title: `🔒 ${member(pid)?.name || 'Profil'}`, sub: 'Dieses Profil ist geschützt. Gib die PIN ein.' }))) return;
            if (api.closed) return;
          }
          state.me = pid; LS.set('me', state.me); api.close(); render(); beat(true);
          ensurePush();
          toast(`👋 Hallo ${member(state.me)?.name}!`);
          return;
        }
        if (e.target.closest('#who-new-btn')) {
          $('#who-new', api.el).hidden = false;
          $('#who-new-btn', api.el).hidden = true;
          setTimeout(() => $('#m-name', api.el)?.focus(), 50);
        }
      });
      if (synced() && !state.members.length) { $('#who-new', api.el).hidden = false; $('#who-new-btn', api.el).hidden = true; }
      const v = randomMember();
      bindMemberForm(api.el, v, (val) => {
        const id = addDoc('members', { name: val.name, emoji: val.emoji, color: val.color, photo: val.photo || null, floor: val.floor, createdAt: Date.now() });
        state.me = id; LS.set('me', id);
        api.close();
        setTimeout(() => beat(true), 300);
        setTimeout(ensurePush, 1500);
        toast(`👋 Willkommen, ${val.name}!`);
      });
    },
  });
  if (!switching) {
    // Ohne Profil geht es nicht weiter
    $('[data-close]', s.el).hidden = true;
    const bd = $('.sheet-backdrop', s.el);
    bd.style.pointerEvents = 'none';
    const orig = s.close;
    s.close = () => { if (state.me && member(state.me)) orig(); };
  }
}

/* ═══════════════════════════════════════════════════════════════════════════
   Start
   ═══════════════════════════════════════════════════════════════════════════ */
/** Verständliche Erklärung für Firebase-Fehler */
function cloudErrorText(err) {
  const c = String(err?.code || err?.message || '');
  if (c.includes('admin-restricted-operation') || c.includes('operation-not-allowed')) return 'In Firebase ist die anonyme Anmeldung noch nicht aktiviert (Authentication → Anmeldemethode → Anonym).';
  if (c.includes('unauthorized-domain')) return `Diese Adresse (${location.hostname}) fehlt in Firebase unter Authentication → Einstellungen → Autorisierte Domains.`;
  if (c.includes('permission-denied') || c.includes('insufficient permissions')) return 'Die Firestore-Regeln erlauben den Zugriff nicht. Bitte die Regeln aus der Anleitung einfügen und veröffentlichen.';
  if (c.includes('not-found') || c.includes('NOT_FOUND')) return 'Die Firestore-Datenbank wurde noch nicht angelegt.';
  if (c.includes('network') || c.includes('unavailable') || c.includes('Failed to fetch')) return 'Keine Verbindung zum Server – bist du online?';
  return `Unbekannter Fehler: ${c.slice(0, 120)}`;
}
function showCloudError(err, hid) {
  console.error(err);
  $('#dock').hidden = true;
  $('#view').innerHTML = `<div class="welcome"><div class="card center">
    ${LOGO}
    <h1 style="font-size:24px">Verbindung klappt noch nicht</h1>
    <p class="muted" style="margin:6px 0 18px">${esc(cloudErrorText(err))}</p>
    <button class="btn primary block" id="retry">Erneut versuchen</button>
    <p class="small muted" style="margin:14px 0 0">Deine Daten auf diesem Gerät bleiben erhalten.</p>
  </div></div>`;
  $('#retry').onclick = () => connect(hid).catch((e) => showCloudError(e, hid));
}

/** Haus aus dem lokalen Modus in die Cloud übertragen (einmalig, beim ersten Verbinden) */
async function migrateLocalToCloud(hid) {
  const local = readLocal(hid);
  if (!local._house) return null;
  $('#view').innerHTML = `<div class="loader"><div class="center"><div class="spinner" style="margin:0 auto 14px"></div><p class="muted">Deine Daten werden in die Cloud übertragen …</p></div></div>`;
  for (const col of [...COLLECTIONS, 'audio', 'chunks', 'stickers']) {
    for (const doc of Object.values(local[col] || {})) await store.set(col, doc.id, doc);
  }
  await store.setHouse(local._house);
  toast('☁️ Fertig! Deine Daten sind jetzt in der Cloud', 4000);
  return local._house;
}

async function connect(hid, { create } = {}) {
  $('#view').innerHTML = '<div class="loader"><div class="spinner"></div></div>';
  const cfg = cloudConfig();
  try {
    store = await createStore(hid, cfg);
  } catch (err) {
    if (!cfg) throw err;
    showCloudError(err, hid);
    return;
  }
  let house;
  try {
    if (create) await store.setHouse(create);
    house = await store.getHouse();
    if (!house && store.mode === 'cloud') house = await migrateLocalToCloud(hid);
  } catch (err) {
    if (store.mode === 'cloud') { showCloudError(err, hid); return; }
    throw err;
  }
  if (!house && store.mode === 'cloud') {
    toast('Kein Haus mit diesem Code gefunden 🤔', 4000);
    if (LS.get('house') === hid && !readLocal(hid)._house) LS.del('house');
    showWelcome();
    return;
  }
  if (!house) { house = { name: 'Unser Haus', createdAt: Date.now() }; await store.setHouse(house); }
  state.hid = hid;
  state.house = house;
  LS.set('house', hid);
  state.me = LS.get('me');

  for (const col of COLLECTIONS) {
    store.subscribe(col, (list, meta) => {
      list = sanitize(col, list);
      if (col === 'tasks') { tasksRaw = list; tasksFor = state.me; list = list.filter(taskVisible); }
      state[col] = list;
      state.loaded.add(col);
      if (!meta?.fromCache) state.synced.add(col);
      if (col === 'trash') removeExampleBins();
      if (col === 'feed' && !meta?.fromCache) migrateEvents(list);
      if (col === 'parcels' && !meta?.fromCache) clearOldParcels(list);
      if (col === 'members') seedFloors();
      if (col === 'members' && state.ready && (!state.me || !member(state.me)) && !sheets.some((s) => s.el.querySelector('#mf'))) whoAreYou();
      render();
    });
  }
  store.subscribe('presence', (list) => {
    state.presence = list;
    // Auf einem anderen Gerät verborgen? → hier übernehmen
    const mine = list.find((x) => x.id === state.me);
    if (mine && typeof mine.hidden === 'boolean') LS.set('presenceOff', mine.hidden);
    if (state.ready && presenceChanged()) render();
  });
  // Warten bis Mitglieder geladen sind
  // (auf einem neuen Gerät ist der Zwischenspeicher leer – deshalb auf die Server-Antwort warten)
  await new Promise((res) => { const t = setInterval(() => { if (state.synced.has('members') || (state.loaded.has('members') && state.members.length)) { clearInterval(t); res(); } }, 30); setTimeout(() => { clearInterval(t); res(); }, 6000); });
  setTimeout(() => { state.synced.add('members'); render(); }, 8000); // offline: nicht ewig „wird geladen“ zeigen

  state.ready = true;
  $('#dock').hidden = false;
  if (pending.tab && TABS.some((t) => t.id === pending.tab)) state.tab = pending.tab;
  renderNow(true);
  presenceChanged();
  beat(true);
  if (!state.me || !member(state.me)) whoAreYou();
  else {
    ensurePush();
    if (pending.done) {
      const [bin, date] = pending.done.split(':');
      setTimeout(() => confirmFromNotification(bin, date), 400);
    }
    setTimeout(checkLocalReminders, 1500);
  }
  if (pending.tab?.startsWith('dm:') && state.me && member(state.me)) { const who = pending.tab.slice(3); setTimeout(() => chatSheet(who), 450); }
  pending.tab = pending.done = null;
}
const pending = { tab: null, done: null };

/* ─── Startanimation ─────────────────────────────────────────────────────── */
function hideSplash(now = false) {
  const el = document.getElementById('splash');
  if (!el) { document.documentElement.classList.remove('splashing'); return; }
  if (el.classList.contains('out')) return;
  const min = matchMedia('(prefers-reduced-motion: reduce)').matches ? 400 : 2300; // ab Seitenstart gezählt
  setTimeout(() => {
    document.documentElement.classList.remove('splashing'); // App darunter wieder zeichnen, dann ausblenden
    requestAnimationFrame(() => el.classList.add('out'));
    setTimeout(() => { el.remove(); setTimeout(checkSnowSmooth, 1500); }, 560);
  }, now ? 0 : Math.max(0, min - performance.now()));
}
/** Chrome: Schafft das Gerät den fallenden Schnee nicht flüssig (Bilder kommen deutlich seltener als 60× pro Sekunde),
 *  wird der Schnee ausgeblendet. Gemessen wird in Ruhe nach dem Start; Safari bleibt unverändert. */
function checkSnowSmooth(tries = 0) {
  const root = document.documentElement;
  if (!root.classList.contains('lite-glass') || !document.getElementById('snow') || root.classList.contains('snow-lite')) return;
  if (document.hidden || root.classList.contains('sheet-open')) { if (tries < 20) setTimeout(() => checkSnowSmooth(tries + 1), 3000); return; }
  const ts = [];
  const f = (t) => {
    ts.push(t);
    if (ts.length < 46) return requestAnimationFrame(f);
    if (document.hidden) return setTimeout(() => checkSnowSmooth(tries + 1), 3000);
    const d = ts.slice(1).map((x, i) => x - ts[i]).sort((a, b) => a - b);
    const median = d[d.length >> 1];
    if (median > 21) root.classList.add('snow-lite');
  };
  requestAnimationFrame(f);
}
document.getElementById('splash')?.addEventListener('click', () => hideSplash(true));
setTimeout(() => hideSplash(true), 7000); // Sicherheitsnetz

async function boot() {
  applyTheme();
  matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', () => applyTheme());
  buildTabbar();

  const url = new URL(location.href);
  const join = url.searchParams.get('haus');
  const cfg = url.searchParams.get('cfg');
  const vk = url.searchParams.get('vk');
  pending.tab = url.searchParams.get('tab');
  pending.done = url.searchParams.get('done');
  if (cfg) { try { LS.set('fbconfig', JSON.parse(b64d(cfg))); } catch { /* ungültig */ } }
  if (vk) LS.set('vapid', vk);
  if (join) {
    const code = normCode(join);
    if (code !== LS.get('house')) LS.del('me');
    LS.set('house', code);
  }
  if (url.search) history.replaceState(null, '', url.pathname);

  const hid = LS.get('house');
  if (!hid) { showWelcome(); hideSplash(); return; }
  try { await connect(hid); } catch (e) { console.error(e); if (cloudConfig()) showCloudError(e, hid); else showWelcome(); }
  hideSplash();
}

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('sw.js').catch(() => {});
  // Klick auf „✓ Rausgestellt“ in einer Mitteilung, während die App schon offen ist
  navigator.serviceWorker.addEventListener('message', (e) => {
    if (e.data?.type === 'bin-done' && state.ready) confirmFromNotification(e.data.bin, e.data.date);
    if (e.data?.type === 'open-tab' && state.ready && TABS.some((t) => t.id === e.data.tab)) switchTab(e.data.tab);
    if (e.data?.type === 'open-tab' && state.ready && String(e.data.tab).startsWith('dm:')) chatSheet(String(e.data.tab).slice(3));
  });
}
setInterval(checkLocalReminders, 60000);
// Tageswechsel → neu zeichnen (Fälligkeiten, „Heute“ usw.)
let lastDay = today();
let lastGreeting = greeting();
setInterval(() => {
  // Tageswechsel oder neue Tageszeit (Guten Morgen / Tag / Abend) → neu zeichnen
  if (today() !== lastDay || greeting() !== lastGreeting) { lastDay = today(); lastGreeting = greeting(); syncSeason(); syncSnow(); applyPalette(); render(); }
}, 60000);
let hiddenAt = 0;
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) {
    // Über Nacht im Hintergrund? → Tageswechsel sofort übernehmen (z. B. Weihnachtsdeko ab 27.12. weg)
    if (today() !== lastDay) { lastDay = today(); lastGreeting = greeting(); syncSeason(); syncSnow(); applyPalette(); }
    // Länger im Hintergrund? → Live-Verbindung neu aufbauen, sonst bleiben Änderungen manchmal aus
    if (hiddenAt && Date.now() - hiddenAt > 10000) store?.reconnect?.();
    hiddenAt = 0;
    beat(true); render(); checkLocalReminders();
  } else { hiddenAt = Date.now(); beat(false); }
});
window.addEventListener('online', () => store?.reconnect?.());
window.addEventListener('pageshow', (e) => { if (e.persisted) store?.reconnect?.(); });
window.addEventListener('pagehide', () => beat(false));
setInterval(() => { if (!document.hidden) beat(true); if (state.ready && presenceChanged()) render(); }, 60000);
document.addEventListener('change', (e) => { if (e.target.id === 'pres-on') setPresenceVisible(e.target.checked); });
document.addEventListener('change', async (e) => {
  if (e.target.id !== 'fb-owner') return;
  if (houseAdmin() !== state.me) return; // nur Nico darf das ändern
  state.house = { ...(state.house || {}), feedbackTo: e.target.value };
  try { await store.setHouse(state.house); toast(`💡 Meldungen gehen jetzt an ${dn(e.target.value)}`); } catch { toast('⚠️ Konnte nicht speichern'); }
});

boot();
