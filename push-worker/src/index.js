// Vermietertagebuch – Sofort-Push (Cloudflare Worker)
//
// POST /notify  { hid, event: { pref, actor, to, title, body, tab, tag, at } }
//   Authorization: Bearer <Firebase-ID-Token des Absenders>
//
// Der Worker liest mit dem Token des Absenders die Push-Abos des Hauses aus Firestore
// (die Firestore-Regeln prüfen die Berechtigung), filtert nach Empfängern und Einstellungen
// und verschickt die Mitteilungen sofort. Abgelaufene Abos werden entfernt.
//
// GET /gifs?q=…  GIF-Suche über GIPHY (ohne q: angesagte GIFs). Der GIPHY-Schlüssel liegt nur hier
//   als Cloudflare-Secret GIPHY_API_KEY und gelangt nie in die App.

import { eventsFor } from '../../js/trash-logic.js';
import { sendPush } from './webpush.js';

const json = (data, status, cors) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json', ...cors } });

function corsFor(request, env) {
  const origin = request.headers.get('Origin') || '';
  const allowed = String(env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean);
  const ok = allowed.includes(origin) || /^http:\/\/localhost(:\d+)?$/.test(origin);
  return ok ? {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  } : {};
}

// Firestore-REST-Werte → normale Objekte
function fromValue(v) {
  if ('stringValue' in v) return v.stringValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return v.doubleValue;
  if ('booleanValue' in v) return v.booleanValue;
  if ('nullValue' in v) return null;
  if ('timestampValue' in v) return v.timestampValue;
  if ('mapValue' in v) return fromFields(v.mapValue.fields || {});
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(fromValue);
  return null;
}
const fromFields = (f) => Object.fromEntries(Object.entries(f).map(([k, v]) => [k, fromValue(v)]));

/** GIF-Suche: nur für die eigene App (Herkunft geprüft), Antwort auf das Nötigste gekürzt */
async function gifSearch(url, env, cors, fetchImpl) {
  if (!cors['Access-Control-Allow-Origin']) return json({ error: 'forbidden' }, 403, cors);
  if (!env.GIPHY_API_KEY) return json({ error: 'gif search not configured' }, 503, cors);
  const q = (url.searchParams.get('q') || '').trim().slice(0, 60);
  const base = 'https://api.giphy.com/v1/gifs/';
  const api = q
    ? `${base}search?api_key=${env.GIPHY_API_KEY}&q=${encodeURIComponent(q)}&limit=36&rating=pg-13&lang=de`
    : `${base}trending?api_key=${env.GIPHY_API_KEY}&limit=36&rating=pg-13`;
  try {
    const r = await fetchImpl(api);
    if (!r.ok) return json({ error: 'giphy' }, 502, cors);
    const j = await r.json();
    const data = (j.data || []).map((g) => {
      const im = g.images || {}, fw = im.fixed_width, big = im.downsized_medium || im.downsized || fw;
      if (!fw?.url || !big?.url) return null;
      return { thumb: fw.url, tw: +fw.width || 1, th: +fw.height || 1, url: big.url, w: +big.width || +fw.width || 1, h: +big.height || +fw.height || 1, still: im.fixed_width_still?.url || '' };
    }).filter(Boolean);
    return json({ data }, 200, { ...cors, 'Cache-Control': 'public, max-age=300' });
  } catch { return json({ error: 'giphy' }, 502, cors); }
}

export default {
  async fetch(request, env, ctx, { fetchImpl = fetch } = {}) {
    const cors = corsFor(request, env);
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    const url = new URL(request.url);
    if (request.method === 'GET' && url.pathname === '/') return json({ ok: true, service: 'vermietertagebuch-push' }, 200, cors);
    if (request.method === 'GET' && url.pathname === '/gifs') return gifSearch(url, env, cors, fetchImpl);
    if (request.method !== 'POST' || url.pathname !== '/notify') return json({ error: 'not found' }, 404, cors);

    const token = (request.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
    let input;
    try { input = await request.json(); } catch { return json({ error: 'bad json' }, 400, cors); }
    const { hid, event } = input || {};
    if (!token || typeof hid !== 'string' || !/^[A-Z0-9-]{3,40}$/.test(hid) || !event?.title || !event?.actor) {
      return json({ error: 'bad request' }, 400, cors);
    }
    const ev = {
      pref: String(event.pref || ''), actor: String(event.actor), to: Array.isArray(event.to) ? event.to.map(String) : null,
      title: String(event.title).slice(0, 120), body: String(event.body || '').slice(0, 240),
      tab: String(event.tab || 'home'), tag: String(event.tag || ''), at: Date.now(),
    };

    // Abos des Hauses lesen – mit dem Token des Absenders (Firestore-Regeln greifen)
    const base = `https://firestore.googleapis.com/v1/projects/${env.FIREBASE_PROJECT_ID}/databases/(default)/documents/households/${hid}`;
    const auth = { Authorization: `Bearer ${token}` };
    const r = await fetchImpl(`${base}/subs?pageSize=300`, { headers: auth });
    if (r.status === 401 || r.status === 403) return json({ error: 'unauthorized' }, 401, cors);
    if (!r.ok) return json({ error: 'firestore', status: r.status }, 502, cors);
    const docs = (await r.json()).documents || [];
    const subs = docs.map((d) => ({ ...fromFields(d.fields || {}), id: d.name.split('/').pop() }));

    const vapid = { publicKey: env.VAPID_PUBLIC_KEY, privateKey: env.VAPID_PRIVATE_KEY, subject: env.VAPID_SUBJECT || 'https://nicoxlp.github.io/Vermietertagebuch-App/' };
    let sent = 0, failed = 0, removed = 0;
    await Promise.all(subs.map(async (sub) => {
      if (!sub.subscription?.endpoint || !sub.subscription?.keys) return;
      if (!eventsFor([ev], sub.memberId, sub.prefs).length) return;
      try {
        const res = await sendPush(sub.subscription, { title: ev.title, body: ev.body, tag: ev.tag, tab: ev.tab }, vapid, { fetchImpl });
        if (res.ok) { sent++; return; }
        if (res.status === 404 || res.status === 410) {
          removed++;
          await fetchImpl(`${base}/subs/${sub.id}`, { method: 'DELETE', headers: auth }).catch(() => {});
          return;
        }
        failed++;
        console.log('Push fehlgeschlagen', res.status, res.text);
      } catch (e) {
        failed++;
        console.log('Push-Fehler', e?.message);
      }
    }));
    return json({ ok: true, sent, failed, removed }, 200, cors);
  },
};
