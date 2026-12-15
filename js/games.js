// Minispiele im Privatchat – reine Spiellogik (ohne Browser-APIs, damit sie sich leicht testen lässt).
// Ein Spiel liegt als Feld `game` in einer Privatnachricht: { kind, players: [a, b], turn, winner, … }.
// Alle Züge sind reine Funktionen: (Spielstand, Spieler, …) → neuer Spielstand oder null (Zug nicht erlaubt).
// Firestore kennt keine verschachtelten Listen – deshalb nur flache Listen und Objekte.

export const GAMES = {
  ttt: { name: 'Tic-Tac-Toe', icon: '❌', desc: 'Drei in einer Reihe gewinnt' },
  farben: { name: '4 Farben', icon: '🎨', desc: 'Farbe oder Zahl bedienen, wer zuerst alle Karten los ist, gewinnt' },
  emoji: { name: 'Emoji-Rätsel', icon: '🧩', desc: 'Beschreibe einen Begriff nur mit Emojis' },
  rps: { name: 'Schnick-Schnack-Duell', icon: '✊', desc: 'Wer zuerst 2 Runden gewinnt, mit Einsatz' },
  vier: { name: '4 Gewinnt', icon: '🔴', desc: 'Steine einwerfen, vier in einer Reihe gewinnt' },
  ships: { name: 'Schiffe versenken', icon: '🚢', desc: 'Finde und versenke die Flotte der anderen Person' },
  wort: { name: 'Wortduell', icon: '🔤', desc: 'Errate das Wort mit 5 Buchstaben der anderen Person, wer weniger Versuche braucht, gewinnt' },
  memory: { name: 'Memory', icon: '🃏', desc: 'Abwechselnd zwei Karten aufdecken, wer mehr Paare findet, gewinnt' },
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

/* ─── 4 Gewinnt ──────────────────────────────────────────────────────────────
   7 Spalten × 6 Reihen, flach gespeichert (Index = Reihe * 7 + Spalte, Reihe 0 = oben).
   Feld: '' leer, 'R' rot (wer startet), 'G' gelb */
export const VIER_W = 7, VIER_H = 6;
export function vierNew(a, b) { return { kind: 'vier', players: [a, b], red: a, turn: a, board: Array(VIER_W * VIER_H).fill(''), winner: null, line: null, lastI: null }; }
/** Vier gleiche in einer Reihe ab Feld i? → Liste der Indizes oder null */
export function vierLine(board, i) {
  const c = board[i];
  if (!c) return null;
  const r0 = Math.floor(i / VIER_W), c0 = i % VIER_W;
  for (const [dr, dc] of [[0, 1], [1, 0], [1, 1], [1, -1]]) {
    const line = [i];
    for (const s of [1, -1]) {
      let r = r0 + dr * s, cc = c0 + dc * s;
      while (r >= 0 && r < VIER_H && cc >= 0 && cc < VIER_W && board[r * VIER_W + cc] === c) { line.push(r * VIER_W + cc); r += dr * s; cc += dc * s; }
    }
    if (line.length >= 4) return line.sort((x, y) => x - y);
  }
  return null;
}
/** Unterstes freies Feld einer Spalte oder -1 */
export const vierDrop = (board, col) => { for (let r = VIER_H - 1; r >= 0; r--) if (!board[r * VIER_W + col]) return r * VIER_W + col; return -1; };
export function vierMove(g, me, col) {
  if (g.winner || g.turn !== me || !(col >= 0 && col < VIER_W)) return null;
  const i = vierDrop(g.board, col);
  if (i < 0) return null;
  const board = [...g.board];
  board[i] = me === g.red ? 'R' : 'G';
  const line = vierLine(board, i);
  const winner = line ? me : board.every(Boolean) ? 'draw' : null;
  return { ...g, board, lastI: i, line, winner, turn: winner ? null : other(g, me) };
}

/* ─── Schiffe versenken ──────────────────────────────────────────────────────
   8 × 8 Felder (Index = Reihe * 8 + Spalte). Flotte: 4er, 3er, 3er, 2er, 2er; Schiffe berühren sich nicht.
   ships: { [Spieler]: { a: [Felder], b: […], … } } (keine verschachtelten Listen wegen Firestore)
   shots: { [Spieler]: [Felder, auf die diese Person geschossen hat] }
   Ablauf: Beide stellen auf (zufällig, beliebig oft neu mischen) und tippen „Bereit“. Dann wird geschossen:
   Treffer → nochmal schießen, Wasser → die andere Person ist dran. Wer zuerst alle Schiffe versenkt, gewinnt. */
export const SHIPS_N = 8, FLEET = [4, 3, 3, 2, 2];
const SHIP_KEYS = 'abcde';
export function shipsPlace(rnd = Math.random) {
  for (let tries = 0; tries < 500; tries++) {
    const taken = new Set(), fleet = {};
    let ok = true;
    for (let k = 0; k < FLEET.length && ok; k++) {
      const len = FLEET[k];
      let placed = false;
      for (let t = 0; t < 200 && !placed; t++) {
        const hor = rnd() < 0.5;
        const r = Math.floor(rnd() * (hor ? SHIPS_N : SHIPS_N - len + 1)), c = Math.floor(rnd() * (hor ? SHIPS_N - len + 1 : SHIPS_N));
        const cells = Array.from({ length: len }, (_, j) => (hor ? r * SHIPS_N + c + j : (r + j) * SHIPS_N + c));
        // Abstand: auch die Nachbarfelder (inkl. diagonal) müssen frei sein
        const clash = cells.some((x) => { const xr = Math.floor(x / SHIPS_N), xc = x % SHIPS_N;
          for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) { const nr = xr + dr, nc = xc + dc; if (nr >= 0 && nr < SHIPS_N && nc >= 0 && nc < SHIPS_N && taken.has(nr * SHIPS_N + nc)) return true; }
          return false; });
        if (clash) continue;
        cells.forEach((x) => taken.add(x));
        fleet[SHIP_KEYS[k]] = cells;
        placed = true;
      }
      if (!placed) ok = false;
    }
    if (ok) return fleet;
  }
  return null;
}
export function shipsNew(a, b, rnd = Math.random) {
  return { kind: 'ships', players: [a, b], phase: 'setup', ready: { [a]: false, [b]: false }, ships: { [a]: shipsPlace(rnd), [b]: shipsPlace(rnd) },
    shots: { [a]: [], [b]: [] }, turn: null, winner: null, lastShot: null, lastHit: false };
}
/** Neu mischen (nur vor „Bereit“) */
export function shipsShuffle(g, me, rnd = Math.random) {
  if (g.phase !== 'setup' || g.ready[me] || !g.players.includes(me)) return null;
  return { ...g, ships: { ...g.ships, [me]: shipsPlace(rnd) } };
}
export function shipsReady(g, me) {
  if (g.phase !== 'setup' || g.ready[me] || !g.players.includes(me)) return null;
  const ready = { ...g.ready, [me]: true };
  const all = g.players.every((p) => ready[p]);
  return { ...g, ready, phase: all ? 'play' : 'setup', turn: all ? g.players[0] : null };
}
/** Schiffe der anderen Person, die ich schon versenkt habe (Schlüssel) */
export function shipsSunk(g, shooter) {
  const opp = other(g, shooter), hit = new Set(g.shots[shooter] || []);
  return Object.entries(g.ships[opp] || {}).filter(([, cells]) => cells.every((x) => hit.has(x))).map(([k]) => k);
}
export const shipsCellsOf = (g, id) => Object.values(g.ships[id] || {}).flat();
export function shipsShoot(g, me, i) {
  if (g.winner || g.phase !== 'play' || g.turn !== me || !(i >= 0 && i < SHIPS_N * SHIPS_N) || (g.shots[me] || []).includes(i)) return null;
  const opp = other(g, me);
  const shots = { ...g.shots, [me]: [...(g.shots[me] || []), i] };
  const hit = shipsCellsOf(g, opp).includes(i);
  const n = { ...g, shots, lastShot: i, lastHit: hit, lastBy: me };
  const won = hit && shipsSunk(n, me).length === FLEET.length;
  return { ...n, winner: won ? me : null, turn: won ? null : hit ? me : opp };
}

/* ─── Wortduell ──────────────────────────────────────────────────────────────
   Beide denken sich ein Wort mit 5 Buchstaben aus und raten dann gleichzeitig das Wort der anderen Person
   (6 Versuche, Farben wie bei Wordle). Wer weniger Versuche braucht, gewinnt; gleich viele = unentschieden.
   secret: { [Spieler]: 'HAUSE' } · guesses: { [Spieler]: ['…'] } (Tipps auf das Wort der anderen Person) */
export const WORT_LEN = 5, WORT_TRIES = 6;
export const wortClean = (s) => String(s || '').toUpperCase().replace(/ß/g, 'SS').replace(/[^A-ZÄÖÜ]/g, '');
export const wortValid = (w) => new RegExp(`^[A-ZÄÖÜ]{${WORT_LEN}}$`).test(w);
/** Bewertung je Buchstabe: 'g' richtig an der richtigen Stelle, 'y' kommt vor, '-' kommt nicht (mehr) vor */
export function wortScore(guess, answer) {
  const g = [...guess], a = [...answer], res = Array(g.length).fill('-'), rest = {};
  g.forEach((ch, i) => { if (ch === a[i]) res[i] = 'g'; else rest[a[i]] = (rest[a[i]] || 0) + 1; });
  g.forEach((ch, i) => { if (res[i] !== 'g' && rest[ch] > 0) { res[i] = 'y'; rest[ch] -= 1; } });
  return res.join('');
}
export function wortNew(a, b) { return { kind: 'wort', players: [a, b], phase: 'setup', secret: { [a]: '', [b]: '' }, guesses: { [a]: [], [b]: [] }, turn: null, winner: null }; }
export const wortSolved = (g, id) => g.phase === 'play' && (g.guesses[id] || []).includes(g.secret[other(g, id)]);
export const wortDone = (g, id) => g.phase === 'play' && (wortSolved(g, id) || (g.guesses[id] || []).length >= WORT_TRIES);
export function wortSetSecret(g, me, word) {
  const w = wortClean(word);
  if (g.phase !== 'setup' || !g.players.includes(me) || g.secret[me] || !wortValid(w)) return null;
  const secret = { ...g.secret, [me]: w };
  return { ...g, secret, phase: g.players.every((p) => secret[p]) ? 'play' : 'setup' };
}
/** Punkte = benötigte Versuche (nicht gelöst = 7). Steht der Sieg schon fest, wird sofort entschieden. */
function wortDecide(g) {
  const [a, b] = g.players;
  const score = (id) => (wortSolved(g, id) ? g.guesses[id].length : WORT_TRIES + 1);
  const best = (id) => (wortDone(g, id) ? score(id) : (g.guesses[id] || []).length + 1);
  const da = wortDone(g, a), db = wortDone(g, b);
  if (da && db) return score(a) === score(b) ? 'draw' : score(a) < score(b) ? a : b;
  if (da && score(a) < best(b)) return a;
  if (db && score(b) < best(a)) return b;
  return null;
}
export function wortGuess(g, me, word) {
  const w = wortClean(word);
  if (g.winner || g.phase !== 'play' || !g.players.includes(me) || wortDone(g, me) || !wortValid(w)) return null;
  const n = { ...g, guesses: { ...g.guesses, [me]: [...(g.guesses[me] || []), w] } };
  return { ...n, winner: wortDecide(n) };
}

/* ─── Memory ─────────────────────────────────────────────────────────────────
   20 Karten (10 Paare). Wer dran ist, deckt zwei Karten auf: Paar → behalten und nochmal, sonst ist die
   andere Person dran. Die zuletzt aufgedeckten Karten bleiben für beide sichtbar, bis der nächste Zug beginnt.
   owner: je Karte '' oder Spieler-ID · open: erste aufgedeckte Karte des laufenden Zugs · last: zuletzt aufgedecktes Paar */
export const MEM_FACES = ['🏠', '🔑', '🗑️', '📦', '🛒', '🎄', '☕', '🍕', '🐱', '🌻', '🚲', '🎮', '🧦', '🍪', '⭐', '🎁', '🐶', '🍋'];
export const MEM_PAIRS = 10;
export function memoryNew(a, b, rnd = Math.random) {
  const faces = shuffle(MEM_FACES, rnd).slice(0, MEM_PAIRS);
  return { kind: 'memory', players: [a, b], turn: a, cards: shuffle([...faces, ...faces], rnd), owner: Array(MEM_PAIRS * 2).fill(''),
    open: [], last: [], lastBy: null, lastMatch: false, score: { [a]: 0, [b]: 0 }, winner: null };
}
export function memoryFlip(g, me, i) {
  if (g.winner || g.turn !== me || !(i >= 0 && i < g.cards.length) || g.owner[i] || g.open.includes(i)) return null;
  if (!g.open.length) return { ...g, open: [i], last: [], lastBy: me, lastMatch: false };
  const j = g.open[0];
  if (g.cards[i] !== g.cards[j]) return { ...g, open: [], last: [j, i], lastBy: me, lastMatch: false, turn: other(g, me) };
  const owner = [...g.owner]; owner[i] = me; owner[j] = me;
  const score = { ...g.score, [me]: (g.score[me] || 0) + 1 };
  let winner = null;
  if (owner.every(Boolean)) { const o = other(g, me); winner = score[me] === score[o] ? 'draw' : score[me] > score[o] ? me : o; }
  return { ...g, owner, score, open: [], last: [j, i], lastBy: me, lastMatch: true, winner, turn: winner ? null : me };
}

/** Wer ist gerade dran? (Duell: alle, die in der aktuellen Runde noch nicht gewählt haben) */
export function waitingFor(g) {
  if (!g || g.winner) return [];
  if (g.kind === 'rps') { const cur = g.rounds[g.rounds.length - 1] || {}; return g.players.filter((p) => !cur[p]); }
  if (g.kind === 'ships' && g.phase === 'setup') return g.players.filter((p) => !g.ready?.[p]);
  if (g.kind === 'wort') return g.phase === 'setup' ? g.players.filter((p) => !g.secret?.[p]) : g.players.filter((p) => !wortDone(g, p));
  return g.turn ? [g.turn] : [];
}
