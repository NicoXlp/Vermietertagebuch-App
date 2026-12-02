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
import { dueReminders, reminderText, nowIn, eventsFor, DEFAULT_PREFS, newsPushText } from '../js/trash-logic.js';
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
    if (TEST) {
      try {
        await webpush.sendNotification(sub.subscription, JSON.stringify({
          title: '🔔 Test: Push funktioniert!',
          body: `Hallo ${nameOf(sub.memberId)}, ab jetzt erinnert dich das Vermietertagebuch an die Müllabfuhr.`,
          tag: 'push-test', url: './?tab=trash',
        }), { TTL: 3600 });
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
          await webpush.sendNotification(sub.subscription, JSON.stringify({ ...t, tag: `app-news-${n.id}`, tab: 'home' }), { TTL: 24 * 3600 });
          sentTotal++; newsTotal++;
        } catch (e) {
          if (e.statusCode === 404 || e.statusCode === 410) break;
          console.error('Push fehlgeschlagen', house.id, sub.id, e.statusCode, e.body);
        }
      }
    }
    const { date, hour } = nowIn(sub.tz || 'Europe/Berlin');
    const due = dueReminders({ bins, memberId: sub.memberId, memberIds, prefs: sub.prefs, date, hour, sent: sub.sent || [] });

    // Neuigkeiten (neue Aufgabe, erledigt, Beitrag, Like/Kommentar/Reaktion, Tonne draußen)
    let gone = false;
    const news = eventsFor(events, sub.memberId, sub.prefs);
    const sendNews = news.length > 4
      ? [...news.slice(-3), { title: '📣 Neues im Vermietertagebuch', body: `Und ${news.length - 3} weitere Neuigkeiten – schau mal rein!`, tab: 'home', tag: 'news-summary' }]
      : news;
    for (const ev of sendNews) {
      if (DRY) { console.log('[dry-run]', house.id, sub.memberId, ev.title); continue; }
      try {
        await webpush.sendNotification(sub.subscription, JSON.stringify({ title: ev.title, body: ev.body, tag: ev.tag, tab: ev.tab }), { TTL: 6 * 3600 });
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
console.log(`Fertig – ${subsTotal} Gerät(e), ${eventsTotal} Neuigkeit(en) verarbeitet, ${sentTotal} ${TEST ? 'Test-Mitteilung(en)' : 'Mitteilung(en)'} verschickt.`);
