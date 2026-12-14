// Verschickt die Müll-Erinnerungen als Web-Push.
// Läuft stündlich per GitHub Action (.github/workflows/reminders.yml).
//
// Benötigte Umgebungsvariablen (als GitHub-Secrets hinterlegen):
//   FIREBASE_SERVICE_ACCOUNT  – JSON des Firebase-Dienstkontos
//   VAPID_PUBLIC_KEY          – öffentlicher VAPID-Schlüssel (derselbe wie in js/config.js)
//   VAPID_PRIVATE_KEY         – privater VAPID-Schlüssel
//   VAPID_SUBJECT (optional)  – z. B. mailto:du@example.com

import admin from 'firebase-admin';
import webpush from 'web-push';
import { dueReminders, reminderText, nowIn, eventsFor, DEFAULT_PREFS, newsPushText, isAway, weekStart, weekPoints, addDays } from '../js/trash-logic.js';
import { NEWS } from '../js/news.js';

const { FIREBASE_SERVICE_ACCOUNT, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY } = process.env;
const DRY = process.argv.includes('--dry-run');
// Test-Modus: an jedes Gerät mit eingeschalteten Erinnerungen eine Test-Mitteilung schicken
const TEST = process.env.PUSH_TEST === '1' || process.argv.includes('--test');
if (!FIREBASE_SERVICE_ACCOUNT || !VAPID_PUBLIC_KEY || !VAPID_PRIVATE_KEY) {
  console.log('Push ist nicht eingerichtet (Secrets fehlen) – nichts zu tun.');
  process.exit(0);
}

admin.initializeApp({ credential: admin.credential.cert(JSON.parse(FIREBASE_SERVICE_ACCOUNT)) });
const db = admin.firestore();
webpush.setVapidDetails(process.env.VAPID_SUBJECT || 'https://nicoxlp.github.io/Vermietertagebuch-App/', VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);

const load = (ref, col) => ref.collection(col).get().then((s) => s.docs.map((d) => ({ ...d.data(), id: d.id })));
let sentTotal = 0;
let subsTotal = 0;
let eventsTotal = 0;

let newsTotal = 0;
const kinds = {};
const kindOf = (sub) => {
  const ua = sub.device || '', host = (() => { try { return new URL(sub.subscription?.endpoint || '').host; } catch { return '?'; } })();
  const dev = /SM-|Samsung/i.test(ua) ? 'Samsung' : /Android/i.test(ua) ? 'Android' : /iPhone|iPad|Macintosh.*Mobile/i.test(ua) ? 'Apple mobil' : 'PC/Mac';
  const browser = /SamsungBrowser/i.test(ua) ? 'Samsung Internet' : /Firefox/i.test(ua) ? 'Firefox' : /Edg\//i.test(ua) ? 'Edge' : /Chrome/i.test(ua) ? 'Chrome' : 'Safari';
  return `${dev} · ${browser} · ${host}`;
};
// Umgesetzte Wünsche & Anregungen: einmalig auf „Erledigt“ setzen und die meldende Person benachrichtigen.
// Nur Einträge, die gerade „In Arbeit“ sind und genau so heißen.
const FEEDBACK_DONE = ['gifs', 'videos', 'readme'];
let feedbackDone = 0;
async function finishFeedback(house) {
  if (!FEEDBACK_DONE.length) return;
  const snap = await house.collection('feedback').where('status', '==', 'doing').get();
  const hits = snap.docs.filter((d) => FEEDBACK_DONE.includes(String(d.data().title || '').trim().toLowerCase()));
  if (!hits.length || DRY) { feedbackDone += hits.length; return; }
  const b = db.batch();
  for (const d of hits) {
    const f = d.data();
    b.update(d.ref, { status: 'done', statusAt: Date.now() });
    // Mitteilung an die meldende Person (wird unten im selben Lauf mit verschickt)
    const id = `fbdone-${d.id}`;
    b.set(house.collection('events').doc(id), {
      id, pref: 'feedback', actor: 'app', at: Date.now(), to: [f.author],
      title: `${f.kind === 'bug' ? 'Dein Bug' : 'Dein Wunsch'} ist ✅ erledigt`, body: String(f.title || '').slice(0, 140),
      tab: 'home', tag: `fb-${d.id}`,
    });
  }
  await b.commit();
  feedbackDone += hits.length;
}
/** Mitternacht eines Berliner Datums als Zeitstempel (ms) */
function berlinMs(date) {
  const noon = new Date(date + 'T12:00:00Z');
  const h = +new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Berlin', hour: '2-digit', hourCycle: 'h23' }).format(noon);
  return Date.parse(date + 'T00:00:00Z') - (h - 12) * 3600e3;
}
/** Geburtstage, Verleih-Erinnerungen und Wochenrückblick – jede Mitteilung genau einmal
 *  (gemerkt in households/{hid}/meta/daily). Die Neuigkeiten werden unten im selben Lauf verschickt. */
let dailyTotal = 0;
async function dailyJobs(house) {
  const { date, hour } = nowIn('Europe/Berlin');
  const metaRef = house.collection('meta').doc('daily');
  const metaSnap = await metaRef.get();
  const known = new Set(metaSnap.exists ? metaSnap.data().keys || [] : []);
  const fresh = [];
  const ev = (key, e) => {
    if (known.has(key)) return;
    known.add(key);
    fresh.push({ id: key.replace(/[^\w-]/g, '_').slice(0, 120), actor: 'app', at: Date.now(), tab: 'home', tag: key, body: '', ...e });
  };
  const members = await load(house, 'members');
  const name = (id) => members.find((m) => m.id === id)?.name || 'Jemand';
  // 🎂 Geburtstage (ab 9 Uhr): am Vortag alle anderen, am Tag selbst alle + Glückwunsch an das Geburtstagskind
  if (hour >= 9) {
    const md = date.slice(5), tomorrow = addDays(date, 1).slice(5);
    for (const m of members) {
      const b = /^\d{2}-\d{2}$/.test(m.birthday || '') ? m.birthday : null;
      if (!b) continue;
      const others = members.filter((x) => x.id !== m.id).map((x) => x.id);
      const by = +m.birthYear, age = Number.isInteger(by) && by >= 1900 ? +date.slice(0, 4) + (b === md ? 0 : b === tomorrow && tomorrow < md ? 1 : 0) - by : null; // Silvester → Neujahr
      if (b === md) {
        ev(`bday-${date}-${m.id}`, { pref: 'birthday', title: age ? `🎉 Heute wird ${m.name} ${age}!` : `🎉 Heute hat ${m.name} Geburtstag!`, body: 'Tippe hier, um zu gratulieren 🎂', to: others, tab: `dm:${m.id}` });
        ev(`bdayme-${date}-${m.id}`, { pref: 'birthday', title: `🎉 Alles Gute zum ${age ? `${age}. ` : ''}Geburtstag, ${m.name}!`, body: 'Das ganze Haus feiert dich heute 🥳', to: [m.id] });
      }
      if (b === tomorrow) ev(`bdaypre-${date}-${m.id}`, { pref: 'birthday', title: age ? `🎂 Morgen wird ${m.name} ${age}` : `🎂 Morgen hat ${m.name} Geburtstag`, body: 'Nicht vergessen zu gratulieren 😊', to: others });
    }
  }
  // 🔁 Verleih-Liste: nach einer Woche einmal ans Zurückgeben erinnern
  const loans = await load(house, 'loans');
  for (const l of loans) {
    if (l.returned || l.reminded || Date.now() - (l.createdAt || Date.now()) < 7 * 864e5 || !l.borrower) continue;
    ev(`loan-${l.id}`, { pref: 'loan', title: `🔁 Erinnerung: ${l.item}`, body: `Gehört ${name(l.owner)} und ist schon über eine Woche bei dir. Zeit zum Zurückgeben?`, to: [l.borrower], tab: 'house' });
    if (!DRY) await house.collection('loans').doc(l.id).update({ reminded: true });
  }
  // 📅 Termine: Erinnerung 15 Min./1 Std. vorher oder am Vortag um 18 Uhr (ganztägig: Beginn 9 Uhr)
  const appts = await load(house, 'appointments');
  const OFF = { '15m': 15 * 60e3, '1h': 3600e3 };
  for (const a of appts) {
    if (!a.remind || a.reminded || !/^\d{4}-\d{2}-\d{2}$/.test(a.date || '')) continue;
    const [hh, mm] = (/^\d{2}:\d{2}$/.test(a.time || '') ? a.time : '09:00').split(':').map(Number);
    const start = berlinMs(a.date) + (hh * 60 + mm) * 60e3;
    const at = a.remind === '1d' ? berlinMs(addDays(a.date, -1)) + 18 * 3600e3 : start - (OFF[a.remind] || 0);
    if (Date.now() < at || Date.now() > start) continue;
    const to = a.shared ? null : (Array.isArray(a.members) && a.members.length ? a.members : [a.by]);
    const when = a.remind === '1d' ? `Morgen${a.time ? ` um ${a.time} Uhr` : ''}` : a.time ? `Heute um ${a.time} Uhr` : 'Heute';
    ev(`appt-${a.id}-${a.date}-${a.time || ''}-${a.remind}`, { pref: 'appointment', title: `⏰ Erinnerung: ${a.title || 'Termin'}`, body: `${when}${a.location ? ` · ${a.location}` : ''}`, to, tab: 'termine' });
    if (!DRY) await house.collection('appointments').doc(a.id).update({ reminded: true });
  }
  // ⏰ „Später erinnern“ an Privatnachrichten (in der App gesetzt)
  const rems = await load(house, 'reminders');
  for (const r of rems) {
    if (r.sent || !(r.at <= Date.now()) || !Array.isArray(r.members) || !r.members.length) continue;
    if (Date.now() - r.at < 24 * 3600e3) ev(`rem-${r.id}`, { pref: 'dm', title: '⏰ Erinnerung', body: String(r.text || 'Du wolltest an eine Nachricht erinnert werden').slice(0, 160), to: r.members, tab: r.peer ? `dm:${r.peer}` : 'home' });
    if (!DRY) await house.collection('reminders').doc(r.id).update({ sent: true, sentBy: 'push' });
  }
  // 🧂 Wetter: ab 18 Uhr einmal am Abend, wenn es nachts glatt wird oder stürmt (Ort aus dem Haus-Dokument)
  if (hour >= 18) {
    const loc = (await house.get()).data()?.weather;
    if (loc && Number.isFinite(+loc.lat) && Number.isFinite(+loc.lon)) {
      try {
        const q = new URLSearchParams({ latitude: loc.lat, longitude: loc.lon, timezone: 'Europe/Berlin', forecast_days: '2', hourly: 'temperature_2m,precipitation,snowfall,weather_code,wind_gusts_10m' });
        const r = await fetch(`https://api.open-meteo.com/v1/forecast?${q}`);
        const h = r.ok ? (await r.json()).hourly : null;
        const until = addDays(date, 1) + 'T10:00', idx = (h?.time || []).map((t, i) => [t, i]).filter(([t]) => t >= `${date}T${String(hour).padStart(2, '0')}:00` && t <= until).map(([, i]) => i);
        const snow = idx.some((i) => h.snowfall[i] > 0);
        const slick = idx.some((i) => h.temperature_2m[i] <= 1 && (h.precipitation[i] > 0 || [56, 57, 66, 67].includes(h.weather_code[i])));
        const gust = Math.max(0, ...idx.map((i) => h.wind_gusts_10m[i] || 0));
        if (snow || slick) ev(`wx-ice-${date}`, { pref: 'weather', title: snow ? '❄️ Heute Nacht soll es schneien' : '🧂 Heute Nacht wird es glatt', body: snow ? 'Morgen früh bitte Einfahrt und Gehweg freischieben und den Weg zur Haustür von Eis befreien und streuen.' : 'Am besten heute Abend schon Gehweg, Einfahrt und den Weg zur Haustür streuen.', to: null });
        if (gust >= 60) ev(`wx-storm-${date}`, { pref: 'weather', title: '🌬️ Sturm angesagt', body: `Böen bis ${Math.round(gust)} km/h: Mülltonnen und Sachen draußen sichern.`, to: null });
      } catch (e) { console.error('Wetter nicht erreichbar', e.message); }
    }
  }
  // 📊 Wochenrückblick: sonntags ab 18 Uhr an alle
  if (new Date(date + 'T12:00:00Z').getUTCDay() === 0 && hour >= 18) {
    const mon = weekStart(date), from = berlinMs(mon), to = berlinMs(addDays(mon, 7));
    const [tasks, bins, feed] = await Promise.all([load(house, 'tasks'), load(house, 'trash'), load(house, 'feed')]);
    const sum = (o) => Object.values(o).reduce((a, b) => a + b, 0);
    const taskN = sum(weekPoints({ tasks, bins: [], from, to })), binN = sum(weekPoints({ tasks: [], bins, from, to }));
    const postN = feed.filter((p) => (p.createdAt || 0) >= from && (p.createdAt || 0) < to).length;
    const top = Object.entries(weekPoints({ tasks, bins, from, to })).filter(([id]) => members.some((m) => m.id === id)).sort((a, b) => b[1] - a[1])[0];
    ev(`weekly-${mon}`, { pref: 'weekly', title: '📊 Euer Wochenrückblick', to: null,
      body: `${taskN} ${taskN === 1 ? 'Aufgabe' : 'Aufgaben'} erledigt · ${binN} ${binN === 1 ? 'Tonne' : 'Tonnen'} raus · ${postN} ${postN === 1 ? 'Beitrag' : 'Beiträge'}${top ? ` · 🏆 Champion: ${name(top[0])} (${top[1]} ${top[1] === 1 ? 'Punkt' : 'Punkte'})` : ''}` });
  }
  if (!fresh.length || DRY) { dailyTotal += fresh.length; return; }
  const b = db.batch();
  fresh.forEach((e) => b.set(house.collection('events').doc(e.id), e));
  b.set(metaRef, { keys: [...known].slice(-300), at: Date.now() });
  await b.commit();
  dailyTotal += fresh.length;
}
const MEDIA_MAX_AGE = 28 * 864e5; // 4 Wochen
let mediaPurged = 0;
async function purgeOldMedia(house) {
  const cutoff = Date.now() - MEDIA_MAX_AGE;
  // 1) alte Datei-Stücke löschen (nur die Kennung laden, nicht die Daten)
  for (;;) {
    const snap = await house.collection('chunks').where('createdAt', '<', cutoff).select('media').limit(300).get();
    if (snap.empty) break;
    if (DRY) { mediaPurged += snap.size; break; }
    const b = db.batch(); snap.docs.forEach((d) => b.delete(d.ref)); await b.commit();
    mediaPurged += snap.size;
    if (snap.size < 300) break;
  }
  // 2) in alten Beiträgen und Chatnachrichten die Verweise samt Vorschaubildern entfernen
  for (const col of ['feed', 'messages']) {
    const snap = await house.collection(col).where('createdAt', '<', cutoff).get();
    const old = snap.docs.filter((d) => (d.data().media || []).length);
    for (let i = 0; i < old.length && !DRY; i += 300) {
      const b = db.batch();
      old.slice(i, i + 300).forEach((d) => {
        const m = d.data().media;
        b.update(d.ref, { media: [], mediaExpired: { photos: m.filter((x) => x.kind !== 'video').length, videos: m.filter((x) => x.kind === 'video').length } });
      });
      await b.commit();
    }
  }
}
for (const house of await db.collection('households').listDocuments()) {
  // „Neues“-Meldungen: jede neue Meldung genau einmal an alle schicken.
  // Das Haus merkt sich in newsAnnounced, welche Meldungen schon angekündigt wurden.
  // Eigenes Dokument (households/{hid}/meta/news), das die App nie überschreibt
  const hExists = (await house.get()).exists;
  const newsRef = house.collection('meta').doc('news');
  const nSnap = hExists ? await newsRef.get() : null;
  const stored = nSnap?.exists ? nSnap.data().announced : null;
  const known = Array.isArray(stored) ? stored
    : NEWS.slice(1).map((n) => n.id); // allererster Lauf: nur die neueste Meldung ankündigen, ältere still übernehmen
  const freshNews = hExists && !TEST ? NEWS.filter((n) => !known.includes(n.id)).slice(0, 2) : [];
  const markNews = async () => {
    if (DRY || TEST || !hExists) return;
    if (freshNews.length || !Array.isArray(stored)) await newsRef.set({ announced: NEWS.map((n) => n.id), at: Date.now() });
  };
  // Fotos & Videos nach 4 Wochen automatisch löschen (spart Speicher).
  // Die Dateien liegen in Stücken in „chunks“; Beiträge/Chats behalten nur einen Hinweis.
  if (hExists && !TEST) await purgeOldMedia(house).catch((e) => console.warn('Medien aufräumen fehlgeschlagen:', e.message));
  if (hExists && !TEST) await finishFeedback(house).catch((e) => console.warn('Wünsche abschließen fehlgeschlagen:', e.message));
  if (hExists && !TEST) await dailyJobs(house).catch((e) => console.warn('Tägliche Mitteilungen fehlgeschlagen:', e.message));
  const subs = await load(house, 'subs');
  if (!subs.length) {
    await markNews();
    // Ohne Abos: Neuigkeiten trotzdem wegräumen, damit sich nichts ansammelt
    const old = await house.collection('events').get();
    if (!DRY && !old.empty) { const b = db.batch(); old.docs.forEach((d) => b.delete(d.ref)); await b.commit(); }
    continue;
  }
  const [members, bins, events] = await Promise.all([load(house, 'members'), load(house, 'trash'), load(house, 'events')]);
  const memberIds = members.sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0)).map((m) => m.id);
  const nameOf = (id) => members.find((m) => m.id === id)?.name || 'Jemand';

  for (const sub of subs) {
    if (!sub.subscription || !memberIds.includes(sub.memberId)) continue;
    subsTotal++;
    kinds[kindOf(sub)] = (kinds[kindOf(sub)] || 0) + 1;
    if (TEST) {
      try {
        await webpush.sendNotification(sub.subscription, JSON.stringify({
          title: '🔔 Test: Push funktioniert!',
          body: `Hallo ${nameOf(sub.memberId)}, ab jetzt erinnert dich das Vermietertagebuch an die Müllabfuhr.`,
          tag: 'push-test', url: './?tab=trash',
        }), { TTL: 3600, urgency: 'high' });
        sentTotal++;
        console.log('Test gesendet an', nameOf(sub.memberId), '·', (sub.device || '').slice(0, 60));
      } catch (e) {
        if (e.statusCode === 404 || e.statusCode === 410) { await house.collection('subs').doc(sub.id).delete(); console.log('Abgelaufenes Abo entfernt'); }
        else console.error('Test fehlgeschlagen', e.statusCode, e.body);
      }
      continue;
    }
    // Neue „Neues“-Meldung → Mitteilung (abschaltbar unter Mitteilungen → „Neues in der App“)
    const pr = { ...DEFAULT_PREFS, ...(sub.prefs || {}) };
    if (freshNews.length && pr.enabled && pr.events?.app_news !== false) {
      for (const n of freshNews) {
        const t = newsPushText(n);
        if (DRY) { console.log('[dry-run]', house.id, sub.memberId, t.title, '–', t.body); continue; }
        try {
          await webpush.sendNotification(sub.subscription, JSON.stringify({ ...t, tag: `app-news-${n.id}`, tab: 'home' }), { TTL: 24 * 3600, urgency: 'high' });
          sentTotal++; newsTotal++;
        } catch (e) {
          if (e.statusCode === 404 || e.statusCode === 410) break;
          console.error('Push fehlgeschlagen', house.id, sub.id, e.statusCode, e.body);
        }
      }
    }
    const { date, hour } = nowIn(sub.tz || 'Europe/Berlin');
    const awayOn = (id, d) => isAway(members.find((m) => m.id === id), d);
    const due = dueReminders({ bins, memberId: sub.memberId, memberIds, prefs: sub.prefs, date, hour, sent: sub.sent || [], awayOn });

    // Neuigkeiten (neue Aufgabe, erledigt, Beitrag, Like/Kommentar/Reaktion, Tonne draußen)
    let gone = false;
    const news = eventsFor(events, sub.memberId, sub.prefs);
    const sendNews = news.length > 4
      ? [...news.slice(-3), { title: '📣 Neues im Vermietertagebuch', body: `Und ${news.length - 3} weitere Neuigkeiten – schau mal rein!`, tab: 'home', tag: 'news-summary' }]
      : news;
    for (const ev of sendNews) {
      if (DRY) { console.log('[dry-run]', house.id, sub.memberId, ev.title); continue; }
      try {
        await webpush.sendNotification(sub.subscription, JSON.stringify({ title: ev.title, body: ev.body, tag: ev.tag, tab: ev.tab }), { TTL: 6 * 3600, urgency: 'high' });
        sentTotal++;
      } catch (e) {
        if (e.statusCode === 404 || e.statusCode === 410) { gone = true; break; }
        console.error('Push fehlgeschlagen', house.id, sub.id, e.statusCode, e.body);
      }
    }
    if (gone) { await house.collection('subs').doc(sub.id).delete(); console.log('Abgelaufenes Abo entfernt', sub.id); continue; }
    if (!due.length) continue;

    const sentKeys = [];
    for (const r of due) {
      const t = reminderText(r, { memberId: sub.memberId, nameOf, today: date });
      const payload = JSON.stringify({ ...t, tag: `${r.bin.id}:${r.date}`, bin: r.bin.id, date: r.date, tab: 'trash' });
      if (DRY) { console.log('[dry-run]', house.id, sub.memberId, t.title); sentKeys.push(r.key); continue; }
      try {
        await webpush.sendNotification(sub.subscription, payload, { TTL: 6 * 3600, urgency: 'high' });
        sentKeys.push(r.key);
        sentTotal++;
      } catch (e) {
        if (e.statusCode === 404 || e.statusCode === 410) { gone = true; break; } // Abo abgelaufen
        console.error('Push fehlgeschlagen', house.id, sub.id, e.statusCode, e.body);
      }
    }
    const ref = house.collection('subs').doc(sub.id);
    if (gone) { await ref.delete(); console.log('Abgelaufenes Abo entfernt', sub.id); continue; }
    if (sentKeys.length && !DRY) await ref.update({ sent: [...sentKeys, ...(sub.sent || [])].slice(0, 60), lastPushAt: Date.now() });
  }
  await markNews();
  // Verarbeitete Neuigkeiten löschen (später eingetroffene bleiben für den nächsten Lauf)
  if (!DRY && !TEST && events.length) {
    const batch = db.batch();
    events.forEach((e) => batch.delete(house.collection('events').doc(e.id)));
    await batch.commit();
    eventsTotal += events.length;
  }
}
console.log(`„Neues“-Mitteilungen verschickt: ${newsTotal}`);
if (mediaPurged) console.log(`Alte Fotos/Videos gelöscht: ${mediaPurged} Teil(e)`);
if (feedbackDone) console.log(`Wünsche & Anregungen erledigt: ${feedbackDone}`);
if (dailyTotal) console.log(`Geburtstage/Verleih/Wochenrückblick: ${dailyTotal} Mitteilung(en) vorbereitet`);
console.log('Angemeldete Geräte:', JSON.stringify(kinds));
console.log(`Fertig – ${subsTotal} Gerät(e), ${eventsTotal} Neuigkeit(en) verarbeitet, ${sentTotal} ${TEST ? 'Test-Mitteilung(en)' : 'Mitteilung(en)'} verschickt.`);
