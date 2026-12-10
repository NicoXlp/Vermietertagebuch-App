// Minispiele im Privatchat – reine Spiellogik (ohne Browser-APIs, damit sie sich leicht testen lässt).
// Ein Spiel liegt als Feld `game` in einer Privatnachricht: { kind, players: [a, b], turn, winner, … }.
// Alle Züge sind reine Funktionen: (Spielstand, Spieler, …) → neuer Spielstand oder null (Zug nicht erlaubt).
// Firestore kennt keine verschachtelten Listen – deshalb nur flache Listen und Objekte.

export const GAMES = {
  ttt: { name: 'Tic-Tac-Toe', icon: '❌', desc: 'Drei in einer Reihe gewinnt' },
  farben: { name: '4 Farben', icon: '🎨', desc: 'Farbe oder Zahl bedienen, wer zuerst alle Karten los ist, gewinnt' },
  emoji: { name: 'Emoji-Rätsel', icon: '🧩', desc: 'Beschreibe einen Begriff nur mit Emojis' },
  rps: { name: 'Schnick-Schnack-Duell', icon: '✊', desc: 'Wer zuerst 2 Runden gewinnt, mit Einsatz' },
};

export const other = (g, id) => g.players.find((p) => p !== id);

/* ─── Tic-Tac-Toe ─────────────────────────────────────────────────────────── */
const LINES = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];
/** Liefert { mark: 'X'|'O', line } bei Sieg, 'draw' bei vollem Feld, sonst null */
export function tttResult(board) {
  for (const l of LINES) { const [a, b, c] = l; if (board[a] && board[a] === board[b] && board[a] === board[c]) return { mark: board[a], line: l }; }
  return board.every(Boolean) ? 'draw' : null;
}
export function tttNew(a, b) { return { kind: 'ttt', players: [a, b], x: a, turn: a, board: Array(9).fill(''), winner: null, line: null }; }
export function tttMove(g, me, i) {
  if (g.winner || g.turn !== me || !(i >= 0 && i < 9) || g.board[i]) return null;
  const board = [...g.board];
  board[i] = me === g.x ? 'X' : 'O';
  const r = tttResult(board);
  const winner = r === 'draw' ? 'draw' : r ? me : null;
  return { ...g, board, turn: winner ? null : other(g, me), winner, line: r && r !== 'draw' ? r.line : null };
}

/* ─── 4 Farben (eigenes Kartenspiel für 2 Personen) ─────────────────────────
   60 Karten: je Farbe 1–9, zweimal +2, zweimal Pause, einmal Geschenk; dazu 4 Farbwahl-Karten.
   Farbe oder Wert bedienen · +2: der andere zieht 2 (oder kontert mit +2) · Pause: der andere setzt aus
   Geschenk: du schenkst dem anderen eine deiner Karten (ab 2 Karten auf der Hand) · Farbwahl: passt immer, du wählst die Farbe.
   Karten-ID: "farbe:wert:nr", z. B. "o:7:0", "t:+2:1", "w:wahl:3" */
export const COLORS = { o: ['Orange', '#ff8a3d'], t: ['Türkis', '#1fb5b0'], l: ['Lila', '#8b5cf6'], r: ['Rosa', '#ec4899'] };
export const colorOf = (c) => c.split(':')[0];
export const valueOf = (c) => c.split(':')[1];
export const isWild = (c) => colorOf(c) === 'w';
export function shuffle(list, rnd = Math.random) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
export function farbenDeck() {
  const d = [];
  for (const c of Object.keys(COLORS)) {
    for (let n = 1; n <= 9; n++) d.push(`${c}:${n}:0`);
    for (const v of ['+2', '+2', 'pause', 'pause', 'geschenk']) d.push(`${c}:${v}:${d.filter((x) => x.startsWith(`${c}:${v}:`)).length}`);
  }
  for (let k = 0; k < 4; k++) d.push(`w:wahl:${k}`);
  return d;
}
const SPECIAL = ['+2', 'pause', 'geschenk', 'wahl'];
export function farbenNew(a, b, rnd = Math.random) {
  let deck = shuffle(farbenDeck(), rnd);
  const hands = { [a]: deck.slice(0, 7), [b]: deck.slice(7, 14) };
  deck = deck.slice(14);
  let i = deck.findIndex((c) => !SPECIAL.includes(valueOf(c))); // Startkarte: eine normale Zahl
  if (i < 0) i = 0;
  const top = deck[i];
  deck = [...deck.slice(0, i), ...deck.slice(i + 1)];
  return { kind: 'farben', players: [a, b], turn: b, hands, deck, pile: [top], wish: null, draw2: 0, drew: false, winner: null, last: '', last1: null };
}
export const topCard = (g) => g.pile[g.pile.length - 1];
/** Aktuelle Farbe (nach einer Farbwahl die gewählte) */
export const activeColor = (g) => g.wish || colorOf(topCard(g));
/** Darf diese Karte jetzt gelegt werden? */
export function canPlay(g, card) {
  if (g.draw2 > 0) return valueOf(card) === '+2';
  if (isWild(card)) return true;
  const top = topCard(g);
  return colorOf(card) === activeColor(g) || (!isWild(top) && valueOf(card) === valueOf(top));
}
const refill = (g, rnd) => {
  if (g.deck.length || g.pile.length < 2) return g;
  return { ...g, deck: shuffle(g.pile.slice(0, -1), rnd), pile: [topCard(g)] };
};
function takeCards(g, me, n, rnd) {
  let s = g;
  const hand = [...s.hands[me]];
  for (let k = 0; k < n; k++) {
    s = refill(s, rnd);
    if (!s.deck.length) break;
    hand.push(s.deck[0]);
    s = { ...s, deck: s.deck.slice(1) };
  }
  return { ...s, hands: { ...s.hands, [me]: hand } };
}
/** Karte legen. opt.color: gewählte Farbe (Farbwahl) · opt.gift: verschenkte Karte (Geschenk) */
export function farbenPlay(g, me, card, opt = {}) {
  if (g.winner || g.turn !== me || !g.hands[me]?.includes(card) || !canPlay(g, card)) return null;
  const v = valueOf(card), o = other(g, me);
  if (v === 'wahl' && !COLORS[opt.color]) return null;
  let hand = g.hands[me].filter((c) => c !== card);
  let oppHand = g.hands[o];
  if (v === 'geschenk' && hand.length > 1) { // mit nur noch einer Karte wird nichts verschenkt (sonst wäre es ein Sofortsieg)
    if (!hand.includes(opt.gift)) return null;
    hand = hand.filter((c) => c !== opt.gift);
    oppHand = [...oppHand, opt.gift];
  }
  const s = { ...g, hands: { ...g.hands, [me]: hand, [o]: oppHand }, pile: [...g.pile, card], wish: v === 'wahl' ? opt.color : null, drew: false };
  if (!hand.length) return { ...s, winner: me, turn: null, last: 'win', last1: null };
  s.draw2 = v === '+2' ? g.draw2 + 2 : g.draw2;
  s.last = v === '+2' ? 'plus2' : v === 'pause' ? 'pause' : v === 'wahl' ? 'wahl' : v === 'geschenk' ? 'geschenk' : '';
  s.last1 = hand.length === 1 ? me : null; // „Letzte Karte!“
  s.turn = v === 'pause' ? me : o; // Pause: bei zwei Personen ist man gleich nochmal dran
  return s;
}
/** Ziehen: bei offener +2 die Strafkarten (Zug endet), sonst eine Karte (danach legen oder weiter) */
export function farbenDraw(g, me, rnd = Math.random) {
  if (g.winner || g.turn !== me || g.drew) return null;
  if (g.draw2 > 0) {
    const s = takeCards(g, me, g.draw2, rnd);
    return { ...s, draw2: 0, turn: other(g, me), drew: false, last: 'took2', last1: null };
  }
  const s = takeCards(g, me, 1, rnd);
  if (!s.hands[me].some((c) => canPlay(s, c))) return { ...s, turn: other(g, me), drew: false, last: 'drew', last1: null };
  return { ...s, drew: true, last: 'drew', last1: null };
}
export function farbenPass(g, me) {
  if (g.winner || g.turn !== me || !g.drew) return null;
  return { ...g, drew: false, turn: other(g, me), last: 'pass' };
}

/* ─── Schnick-Schnack-Duell (Schere, Stein, Papier · zuerst 2 Siege) ──────── */
export const RPS = { r: ['✊', 'Stein'], p: ['✋', 'Papier'], s: ['✌️', 'Schere'] };
const BEATS = { r: 's', p: 'r', s: 'p' };
export function rpsNew(a, b, stake = '') { return { kind: 'rps', players: [a, b], stake: String(stake || '').slice(0, 80), rounds: [{}], score: { [a]: 0, [b]: 0 }, winner: null, turn: null }; }
export function rpsPick(g, me, pick) {
  if (g.winner || !RPS[pick]) return null;
  const rounds = g.rounds.map((r) => ({ ...r }));
  const cur = rounds[rounds.length - 1];
  if (cur[me]) return null;
  cur[me] = pick;
  const o = other(g, me);
  if (!cur[o]) return { ...g, rounds };
  const score = { ...g.score };
  const w = cur[me] === cur[o] ? null : BEATS[cur[me]] === cur[o] ? me : o;
  if (w) score[w] += 1;
  cur.w = w || 'draw';
  const winner = score[me] >= 2 ? me : score[o] >= 2 ? o : null;
  if (!winner) rounds.push({});
  return { ...g, rounds, score, winner };
}

/* ─── Emoji-Rätsel ───────────────────────────────────────────────────────── */
export const EMOJI_TRIES = 3;
/** Vergleichbar machen: klein, Umlaute, ohne Satzzeichen und Artikel */
export function normWord(s) {
  return String(s || '').toLowerCase()
    .replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9 ]/g, ' ').replace(/\b(der|die|das|ein|eine|the|a)\b/g, ' ')
    .replace(/\s+/g, ' ').trim();
}
function lev(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}
/** Richtig geraten? Kleine Tippfehler bei längeren Wörtern sind erlaubt */
export function emojiMatch(guess, answer) {
  const g = normWord(guess), a = normWord(answer);
  if (!g || !a) return false;
  if (g === a || g.replace(/ /g, '') === a.replace(/ /g, '')) return true;
  return a.length >= 6 && lev(g, a) <= 1;
}
export function emojiNew(author, guesser, answer, emojis, hint = '') {
  return { kind: 'emoji', players: [author, guesser], author, turn: guesser, answer: String(answer).trim().slice(0, 40), emojis: String(emojis).trim().slice(0, 60), hint: String(hint || '').trim().slice(0, 60), guesses: [], winner: null, solved: false };
}
export function emojiGuess(g, me, guess) {
  if (g.winner || me === g.author || g.turn !== me || !String(guess).trim()) return null;
  const ok = emojiMatch(guess, g.answer);
  const guesses = [...g.guesses, String(guess).trim().slice(0, 40)];
  if (ok) return { ...g, guesses, solved: true, winner: me, turn: null };
  if (guesses.length >= EMOJI_TRIES) return { ...g, guesses, solved: false, winner: g.author, turn: null };
  return { ...g, guesses };
}
/** Hinweis für die ratende Person: Buchstaben als Striche, nach jedem Fehlversuch ein Buchstabe mehr */
export function emojiPattern(g) {
  const shown = g.winner ? Infinity : g.guesses.length;
  let n = 0;
  return [...g.answer].map((ch) => {
    if (ch === ' ') return '   ';
    if (!/[\p{L}\p{N}]/u.test(ch)) return ch;
    return n++ < shown ? ch.toUpperCase() : '_';
  }).join(' ');
}

/** Wer ist gerade dran? (Duell: alle, die in der aktuellen Runde noch nicht gewählt haben) */
export function waitingFor(g) {
  if (!g || g.winner) return [];
  if (g.kind === 'rps') { const cur = g.rounds[g.rounds.length - 1] || {}; return g.players.filter((p) => !cur[p]); }
  return g.turn ? [g.turn] : [];
}
