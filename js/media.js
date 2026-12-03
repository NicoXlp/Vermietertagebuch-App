// Fotos & Videos für den Social Hub.
//
// Fotos werden im Browser verkleinert (max. 1600 px, JPEG). Dateien werden in Stücke
// (< 1 MB, Firestore-Grenze) zerlegt und in der Sammlung „chunks“ gespeichert. So reicht
// der kostenlose Firestore-Tarif – Firebase Storage (kostenpflichtig) wird nicht gebraucht.

export const MAX_ITEMS = 6;
export const MAX_VIDEO_MB = 20;   // größere Videos werden vor dem Hochladen verkleinert
export const MAX_VIDEO_SEC = 60;  // Videos bis zu 1 Minute
export const MAX_GIF_MB = 12;
const CHUNK_BYTES = 675_000; // → ca. 900 KB als Base64
const PHOTO_MAX = 1600;

const loadImage = (src) => new Promise((res, rej) => {
  const img = new Image();
  img.onload = () => res(img);
  img.onerror = () => rej(new Error('Bild konnte nicht gelesen werden'));
  img.src = src;
});
const canvasBlob = (c, type, q) => new Promise((res) => c.toBlob(res, type, q));
function drawScaled(src, w, h, max) {
  const s = Math.min(1, max / Math.max(w, h));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w * s));
  c.height = Math.max(1, Math.round(h * s));
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(src, 0, 0, c.width, c.height);
  return c;
}

/* ─── Ton für das Verkleinern von Videos ────────────────────────────────────
   iPhone/iPad erlauben Ton nur nach einem Antippen. Darum wird der Audio-Kontext schon beim
   Tippen auf „Foto/Video“ geweckt und später beim Verkleinern wiederverwendet. */
let actx = null;
export function primeMediaAudio() {
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    if (!actx) actx = new AC();
    if (actx.state === 'suspended') actx.resume();
    const b = actx.createBuffer(1, 1, 22050), src = actx.createBufferSource();
    src.buffer = b; src.connect(actx.destination); src.start(0);
  } catch { /* ohne Ton weiter */ }
}

/** Video im Browser auf max. 1280 px und höchstens maxSec Sekunden neu aufnehmen (≈ 2 Mbit/s → 1 Minute ≈ 16 MB) */
export async function shrinkVideo(file, { maxSec = MAX_VIDEO_SEC, maxSide = 1280, onProgress } = {}) {
  const canvasStream = typeof HTMLCanvasElement !== 'undefined' && HTMLCanvasElement.prototype.captureStream;
  if (typeof MediaRecorder === 'undefined' || !canvasStream) throw new Error('nicht unterstützt');
  const mime = ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm']
    .find((m) => { try { return MediaRecorder.isTypeSupported(m); } catch { return false; } });
  if (!mime) throw new Error('nicht unterstützt');
  const url = URL.createObjectURL(file);
  const v = document.createElement('video');
  v.muted = true; v.playsInline = true; v.preload = 'auto';
  v.setAttribute('playsinline', '');
  v.style.cssText = 'position:fixed;left:-10px;top:-10px;width:2px;height:2px;opacity:0;pointer-events:none';
  document.body.appendChild(v);
  v.src = url;
  let stream = null, src = null;
  try {
    await new Promise((res, rej) => { v.onloadedmetadata = res; v.onerror = () => rej(new Error('Video konnte nicht gelesen werden')); setTimeout(() => rej(new Error('Video konnte nicht gelesen werden')), 15000); });
    const dur = Math.min(maxSec, Number.isFinite(v.duration) && v.duration > 0 ? v.duration : maxSec);
    const vw = v.videoWidth || 640, vh = v.videoHeight || 360, k = Math.min(1, maxSide / Math.max(vw, vh));
    const c = document.createElement('canvas');
    c.width = Math.max(2, Math.round((vw * k) / 2) * 2); c.height = Math.max(2, Math.round((vh * k) / 2) * 2);
    const g = c.getContext('2d');
    g.fillStyle = '#000'; g.fillRect(0, 0, c.width, c.height);
    stream = c.captureStream(30);
    // Tonspur: einmal entschlüsseln und synchron mit dem Bild in die Aufnahme geben
    try {
      if (actx && actx.state === 'suspended') await actx.resume().catch(() => {});
      if (actx && actx.state === 'running' && actx.createMediaStreamDestination) {
        const buf = await actx.decodeAudioData(await file.arrayBuffer());
        const dst = actx.createMediaStreamDestination();
        src = actx.createBufferSource(); src.buffer = buf; src.connect(dst);
        dst.stream.getAudioTracks().forEach((t) => stream.addTrack(t));
      }
    } catch { src = null; /* Video ohne Tonspur */ }
    const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 2_000_000, audioBitsPerSecond: 96_000 });
    const parts = [];
    rec.ondataavailable = (e) => { if (e.data && e.data.size) parts.push(e.data); };
    const stopped = new Promise((r) => { rec.onstop = r; });
    let finish;
    const finished = new Promise((r) => { finish = r; });
    let done = false;
    const end = () => { if (!done) { done = true; finish(); } };
    const draw = () => {
      if (done) return;
      try { g.drawImage(v, 0, 0, c.width, c.height); } catch { /* Bild noch nicht bereit */ }
      onProgress?.(Math.min(1, v.currentTime / dur));
      if (v.ended || v.currentTime >= dur - 0.04) return end();
      if (v.requestVideoFrameCallback) v.requestVideoFrameCallback(draw); else requestAnimationFrame(draw);
    };
    v.onended = end;
    rec.start(1000);
    await v.play();
    try { src?.start(0, v.currentTime); } catch { /* ohne Ton */ }
    draw();
    const guard = setTimeout(end, (dur + 20) * 1000);
    await finished;
    clearTimeout(guard);
    v.pause();
    try { src?.stop(); } catch { /* schon beendet */ }
    rec.stop();
    await stopped;
    const type = mime.split(';')[0];
    const blob = new Blob(parts, { type });
    if (!blob.size) throw new Error('Video konnte nicht verkleinert werden');
    onProgress?.(1);
    return { blob, mime: type, w: c.width, h: c.height, dur: Math.round(Math.min(dur, v.currentTime || dur) * 10) / 10 };
  } finally {
    stream?.getTracks().forEach((t) => t.stop());
    v.remove();
    URL.revokeObjectURL(url);
  }
}

/** Ist die Datei ein GIF? (Typ-Angabe oder die ersten Bytes) */
export async function isGifFile(file) {
  if (file.type === 'image/gif') return true;
  if (file.type && !file.type.startsWith('image/') && file.type !== 'application/octet-stream') return false;
  try {
    const h = new Uint8Array(await file.slice(0, 6).arrayBuffer());
    return String.fromCharCode(...h).startsWith('GIF8');
  } catch { return false; }
}

/** Datei auswählen → vorbereitetes Medium {kind, blob, mime, w, h, dur, thumb, poster, preview} */
export async function prepareFile(file, { onProgress } = {}) {
  // GIFs unverändert übernehmen, damit sie sich weiter bewegen. Erkannt am Dateiinhalt („GIF87a“/„GIF89a“),
  // weil manche Galerien GIFs ohne oder mit falscher Typ-Angabe liefern.
  if (await isGifFile(file)) {
    if (file.size > MAX_GIF_MB * 1048576) throw new Error(`Das GIF ist zu groß (${(file.size / 1048576).toFixed(0)} MB, max. ${MAX_GIF_MB} MB)`);
    if (file.type !== 'image/gif') file = new File([file], (file.name || 'bild').replace(/\.[^.]*$/, '') + '.gif', { type: 'image/gif' });
    const url = URL.createObjectURL(file);
    const img = await loadImage(url);
    const w = img.naturalWidth, h = img.naturalHeight;
    const thumb = drawScaled(img, w, h, 28).toDataURL('image/jpeg', 0.5);
    return { kind: 'image', gif: true, blob: file, mime: 'image/gif', w, h, thumb, preview: url };
  }
  if (file.type.startsWith('image/')) {
    const url = URL.createObjectURL(file);
    try {
      const img = await loadImage(url);
      const w = img.naturalWidth, h = img.naturalHeight;
      const big = drawScaled(img, w, h, PHOTO_MAX);
      const blob = await canvasBlob(big, 'image/jpeg', 0.82);
      const thumb = drawScaled(img, w, h, 28).toDataURL('image/jpeg', 0.5);
      return { kind: 'image', blob, mime: 'image/jpeg', w: big.width, h: big.height, thumb, preview: URL.createObjectURL(blob) };
    } finally { URL.revokeObjectURL(url); }
  }
  if (file.type.startsWith('video/') || /\.(mov|mp4|m4v|webm)$/i.test(file.name)) {
    const url = URL.createObjectURL(file);
    const info = await new Promise((res) => {
      const v = document.createElement('video');
      v.muted = true; v.playsInline = true; v.preload = 'metadata';
      let done = false;
      const finish = (poster) => { if (done) return; done = true; res({ w: v.videoWidth, h: v.videoHeight, dur: isFinite(v.duration) ? v.duration : 0, poster }); };
      v.onloadeddata = () => { v.currentTime = Math.min(0.5, (v.duration || 1) / 3); };
      v.onseeked = () => {
        try {
          const c = drawScaled(v, v.videoWidth || 640, v.videoHeight || 360, 480);
          finish(c.toDataURL('image/jpeg', 0.6));
        } catch { finish(null); }
      };
      v.onerror = () => finish(null);
      setTimeout(() => finish(null), 5000);
      v.src = url;
    });
    const tooBig = file.size > MAX_VIDEO_MB * 1048576, tooLong = info.dur > MAX_VIDEO_SEC + 0.5;
    if (tooBig || tooLong) {
      // Zu groß oder länger als 1 Minute → im Browser verkleinern (bzw. auf 1 Minute kürzen)
      let r;
      try { r = await shrinkVideo(file, { maxSec: MAX_VIDEO_SEC, onProgress }); } catch (e) {
        console.warn('Video verkleinern', e);
        URL.revokeObjectURL(url);
        throw new Error(tooLong ? 'Das Video ist länger als 1 Minute und konnte nicht gekürzt werden – bitte kürzen' : `Das Video ist zu groß (${(file.size / 1048576).toFixed(0)} MB) und konnte nicht verkleinert werden – bitte kürzen`);
      }
      URL.revokeObjectURL(url);
      if (r.blob.size > 40 * 1048576) throw new Error('Das Video ist auch verkleinert noch zu groß – bitte kürzen');
      return {
        kind: 'video', blob: r.blob, mime: r.mime, w: r.w, h: r.h, dur: r.dur, trimmed: tooLong,
        thumb: info.poster, poster: info.poster, preview: URL.createObjectURL(r.blob),
      };
    }
    return {
      kind: 'video', blob: file, mime: file.type || 'video/mp4',
      w: info.w || 16, h: info.h || 9, dur: Math.round(info.dur * 10) / 10,
      thumb: info.poster, poster: info.poster, preview: url,
    };
  }
  throw new Error('Nur Fotos, GIFs und Videos werden unterstützt');
}

function bytesToB64(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
function b64ToBytes(b64) {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

/** Hochladen → Metadaten für den Beitrag. onProgress(0..1) */
export async function uploadMedia(store, item, { id, author, onProgress } = {}) {
  const bytes = new Uint8Array(await item.blob.arrayBuffer());
  const n = Math.max(1, Math.ceil(bytes.length / CHUNK_BYTES));
  let done = 0;
  const writes = [];
  for (let i = 0; i < n; i++) {
    const data = bytesToB64(bytes.subarray(i * CHUNK_BYTES, (i + 1) * CHUNK_BYTES));
    writes.push(store.set('chunks', `${id}_${i}`, { media: id, i, data, author, createdAt: Date.now() })
      .then(() => { done++; onProgress?.(done / n); }));
  }
  // Nicht ewig warten, falls offline – Firestore lädt später hoch. Fehler (z. B. Speicher voll) aber melden.
  await Promise.race([Promise.all(writes), new Promise((res) => setTimeout(res, 120_000))]);
  return {
    id, kind: item.kind, mime: item.mime, chunks: n, size: bytes.length,
    w: item.w, h: item.h, ...(item.dur ? { dur: item.dur } : {}), ...(item.gif ? { gif: true } : {}),
    thumb: item.kind === 'image' ? item.thumb : null,
    poster: item.kind === 'video' ? item.poster : null,
  };
}

// Geladene Fotos/Videos als Blob-URLs zwischenspeichern – aber begrenzt, sonst läuft auf dem
// iPhone irgendwann der Speicher voll und die App wird neu geladen („stürzt ab“).
const urlCache = new Map(); // id → { url, size }
const pendingLoads = new Map();
const CACHE_MAX_BYTES = 120 * 1048576;
let cacheBytes = 0;
function remember(id, url, size) {
  urlCache.set(id, { url, size });
  cacheBytes += size;
  for (const [k, v] of urlCache) {
    if (cacheBytes <= CACHE_MAX_BYTES || k === id) break;
    // Älteste zuerst freigeben (Bilder im Bild bleiben sichtbar, nur neu laden braucht wieder einen Abruf)
    urlCache.delete(k); cacheBytes -= v.size;
    setTimeout(() => URL.revokeObjectURL(v.url), 60000);
  }
}
/** Lädt ein Medium und liefert eine abspielbare URL (Blob-URL, gecacht) */
export function loadMediaURL(store, meta) {
  const hit = urlCache.get(meta.id);
  if (hit) { urlCache.delete(meta.id); urlCache.set(meta.id, hit); return Promise.resolve(hit.url); } // zuletzt benutzt nach hinten
  if (pendingLoads.has(meta.id)) return pendingLoads.get(meta.id);
  const p = (async () => {
    const parts = await Promise.all(Array.from({ length: meta.chunks }, (_, i) => store.get('chunks', `${meta.id}_${i}`)));
    if (parts.some((x) => !x)) throw new Error('Datei nicht (mehr) vorhanden');
    const blob = new Blob(parts.map((x) => b64ToBytes(x.data)), { type: meta.mime });
    const url = URL.createObjectURL(blob);
    remember(meta.id, url, blob.size);
    return url;
  })().finally(() => pendingLoads.delete(meta.id));
  pendingLoads.set(meta.id, p);
  return p;
}
export const cachedURL = (id) => urlCache.get(id)?.url;

export async function removeMedia(store, meta) {
  if (!meta?.chunks) return; // z. B. GIFs aus der GIF-Suche liegen nicht bei uns
  await Promise.all(Array.from({ length: meta.chunks }, (_, i) => store.remove('chunks', `${meta.id}_${i}`).catch(() => {})));
}
