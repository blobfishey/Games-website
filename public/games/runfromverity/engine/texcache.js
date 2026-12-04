// Run from Verity — painted textures kept (prompt 25: loading on slow computers). Painting a level's textures pixel by
// pixel was most of its loading (0.5–2 s on a fast computer, several times that on a slow one), and it was done again
// every round. Now each one is kept, exactly as painted: in memory for the next round in this tab (the last few
// levels), and in this browser's IndexedDB as lossless PNGs for the next visit (decoded off the main thread: ~25 ms a
// level). A texture is known by its level, name, size and seed; on disk also by a hash of the files that paint it
// (engine/textures.js, Verity's textures.js and the level's map file), so editing a painter paints it again.
// Verity's sculpted head and body (monster.js, 0.7 s on a fast computer the first time in a page) are kept on disk
// the same way (loadSculpt / saveSculpt), by a hash of monster.js.

const mem = new Map(); // id → { col, rough, normal } (canvases), in the order used
const fresh = new Set(); // painted this page, not on disk yet
const vers = new Map(); // group (a level, or '' for the shared ones) → its painters' hash, or null (no disk)
const KEEP = typeof navigator !== 'undefined' && (navigator.maxTouchPoints || 0) > 1 ? 1 : 3; // levels kept in memory (the shared ones always); an iPad or phone just the one (Safari reloads a tab that uses too much)
const DB = 'bullis-rfv-textures'; const STORE = 'tex';
let dbP = null;

const groupOf = (id) => { const g = id.slice(0, id.indexOf(':')); return g === 'base' || g === 'common' ? '' : g; };

/** A string's hash (cyrb53: 53 bits, plenty to tell file versions apart). */
function hash(s) {
  let h1 = 0xdeadbeef; let h2 = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677); }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

function db() {
  if (!dbP) {
    dbP = new Promise((res) => {
      try {
        const rq = indexedDB.open(DB, 1);
        rq.onupgradeneeded = () => { rq.result.createObjectStore(STORE); rq.result.createObjectStore('geo'); };
        rq.onsuccess = () => res(rq.result);
        rq.onerror = () => res(null);
        rq.onblocked = () => res(null);
      } catch { res(null); } // (private windows, or no IndexedDB: memory only)
    });
  }
  return dbP;
}

const req = (r) => new Promise((res) => { r.onsuccess = () => res(r.result); r.onerror = () => res(null); });

/** The hash of what paints a group's textures (fetched once a page: they're in the browser's cache already). */
async function versionOf(group) {
  if (vers.has(group)) return vers.get(group);
  vers.set(group, null);
  try {
    const urls = [new URL('./textures.js', import.meta.url), new URL('../../verity/engine/textures.js', import.meta.url)];
    if (group) urls.push(new URL(`./maps/${group}.js`, import.meta.url));
    const texts = await Promise.all(urls.map((u) => fetch(u).then((r) => (r.ok ? r.text() : (group && u === urls[2] ? '' : Promise.reject())))));
    vers.set(group, hash(texts.join('\n\u0000')));
  } catch { /* (no disk for these) */ }
  return vers.get(group);
}

/** Keep the most recently used levels' textures in memory, and the shared ones. */
function trim() {
  const recent = [];
  for (const id of [...mem.keys()].reverse()) { const g = groupOf(id); if (g && !recent.includes(g)) recent.push(g); }
  const keep = new Set(recent.slice(0, KEEP));
  for (const id of mem.keys()) { const g = groupOf(id); if (g && !keep.has(g)) { mem.delete(id); fresh.delete(id); } }
}

/** Fresh textures (CanvasTexture each, as Surface.toTextures makes them) from kept canvases. */
function texturesOf(T, c, aniso) {
  const tex = (cv, srgb) => {
    const t = new T.CanvasTexture(cv);
    t.colorSpace = srgb ? T.SRGBColorSpace : T.NoColorSpace;
    t.wrapS = t.wrapT = T.RepeatWrapping;
    t.anisotropy = aniso;
    return t;
  };
  const out = { map: tex(c.col, true) };
  if (c.rough) out.roughnessMap = tex(c.rough, false);
  if (c.normal) out.normalMap = tex(c.normal, false);
  return out;
}

/** Paint one (Surface.toTextures' result), kept for next time. */
function paintKeep(id, paint) {
  const out = paint();
  mem.set(id, { col: out.map.image, rough: out.roughnessMap ? out.roughnessMap.image : null, normal: out.normalMap ? out.normalMap.image : null });
  fresh.add(id);
  trim();
  return out;
}

// A light start (prompt 26: a helper computer's drawing this player's view, so nothing's drawn here for now): textures
// that aren't kept yet aren't painted while it loads. Each gets stand-ins (a flat grey, a roughness that changes
// nothing, a flat normal), and a job that paints it later into those same textures, so every material using them
// gets the real thing without being touched (helpfx.js finishLoad: in the background, or when it has to draw again).
let lazy = null;
const EAGER = /^base:skin:/; // (his skin's pixels are read for the types' tints: typefx.js greySkin)

/** Light starts on (stand-ins from now) or off (the jobs left are dropped: call once they're done). */
export function setLazy(on) { lazy = on ? (lazy || []) : null; }
/** How many textures are still stand-ins. */
export function lazyLeft() { return lazy ? lazy.length : 0; }
/** Paint the next stand-in for real (false: none left). */
export function paintLazy() { const job = lazy && lazy.shift(); if (job) job(); return Boolean(job); }

function standIns(T, aniso) {
  const flat = (fill) => { const c = document.createElement('canvas'); c.width = c.height = 4; const g = c.getContext('2d'); g.fillStyle = fill; g.fillRect(0, 0, 4, 4); return c; };
  return texturesOf(T, { col: flat('#7a7468'), rough: flat('#ffffff'), normal: flat('rgb(128,128,255)') }, aniso);
}

/**
 * A painter for the texture libraries (RoomsLib, Verity's TextureLib): painter(id, paint) → the textures, from what's
 * kept if it's there, else paint() (Surface.toTextures' result), kept for next time. (A light start: stand-ins.)
 */
export function painter(T, aniso) {
  return (id, paint) => {
    const hit = mem.get(id);
    if (hit) { mem.delete(id); mem.set(id, hit); return texturesOf(T, hit, aniso); }
    if (lazy && !EAGER.test(id)) {
      const out = standIns(T, aniso);
      lazy.push(() => {
        const real = mem.has(id) ? texturesOf(T, mem.get(id), aniso) : paintKeep(id, paint);
        for (const k of ['map', 'roughnessMap', 'normalMap']) {
          const t = out[k]; const r = real[k];
          if (!t || !r) continue; // (none in the real one: the stand-in changes nothing)
          t.image = r.image; t.colorSpace = r.colorSpace; t.wrapS = r.wrapS; t.wrapT = r.wrapT; t.anisotropy = r.anisotropy;
          t.dispose(); // (a new size: the graphics card's copy goes, and comes again from the new picture)
          t.needsUpdate = true;
        }
      });
      return out;
    }
    return paintKeep(id, paint);
  };
}

/** Bring a level's (and the shared) textures in from disk, if they're there and not in memory already. */
export async function preload(level) {
  const t0 = performance.now();
  const d = await db();
  if (!d) return { ms: 0, n: 0 };
  let n = 0;
  await Promise.all([level, ''].map(async (group) => {
    const v = await versionOf(group);
    if (!v) return;
    const range = group ? IDBKeyRange.bound(`${v}|${group}:`, `${v}|${group}:￿`) : IDBKeyRange.bound(`${v}|base:`, `${v}|common:￿`);
    let keys; let vals;
    try {
      const st = d.transaction(STORE, 'readonly').objectStore(STORE);
      [keys, vals] = await Promise.all([req(st.getAllKeys(range)), req(st.getAll(range))]);
    } catch { return; }
    if (!keys || !vals) return;
    await Promise.all(keys.map(async (k, i) => {
      const id = k.slice(k.indexOf('|') + 1);
      if (mem.has(id)) return;
      try {
        const v2 = vals[i];
        const canvas = async (blob) => {
          if (!blob) return null;
          const bm = await createImageBitmap(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
          const c = document.createElement('canvas');
          c.width = bm.width; c.height = bm.height;
          c.getContext('2d').drawImage(bm, 0, 0);
          bm.close();
          return c;
        };
        const [col, rough, normal] = await Promise.all([canvas(v2.col), canvas(v2.rough), canvas(v2.normal)]);
        if (col && !mem.has(id)) { mem.set(id, { col, rough, normal }); n++; }
      } catch { /* (a bad entry: painted again) */ }
    }));
  }));
  return { ms: Math.round(performance.now() - t0), n };
}

let saving = false;
/** Write the textures painted this page to disk, one at a time in the background (PNG encoding takes a while). */
export async function saveSoon() {
  if (saving || !fresh.size) return;
  saving = true;
  try {
    const d = await db();
    if (!d) return;
    await new Promise((r) => setTimeout(r, 4000)); // (the round's first seconds are left alone)
    for (const id of [...fresh]) {
      const c = mem.get(id);
      fresh.delete(id);
      const v = c && await versionOf(groupOf(id));
      if (!v) continue;
      const png = (cv) => (cv ? new Promise((r) => cv.toBlob(r, 'image/png')) : null);
      const [col, rough, normal] = await Promise.all([png(c.col), png(c.rough), png(c.normal)]);
      if (!col) continue;
      try {
        const tx = d.transaction(STORE, 'readwrite');
        tx.objectStore(STORE).put({ col, rough, normal }, `${v}|${id}`);
        await new Promise((r) => { tx.oncomplete = r; tx.onerror = r; tx.onabort = r; });
      } catch { /* (out of space: fine) */ }
    }
    // (older versions of the painters: gone)
    try {
      const st = d.transaction(STORE, 'readwrite').objectStore(STORE);
      const keys = await req(st.getAllKeys());
      for (const k of keys || []) { const i = String(k).indexOf('|'); const g = groupOf(String(k).slice(i + 1)); if (vers.get(g) && String(k).slice(0, i) !== vers.get(g)) st.delete(k); }
    } catch { /* (fine) */ }
  } finally { saving = false; }
}

// ------------------------------------------------------------------ his sculpture (monster.js sculptData/useSculpt)
const SCULPT_URL = new URL('../../verity/engine/monster.js', import.meta.url);
let sculptVer;
async function sculptVersion() {
  if (sculptVer === undefined) { sculptVer = null; try { const r = await fetch(SCULPT_URL); if (r.ok) sculptVer = `s${hash(await r.text())}`; } catch { /* (no disk) */ } }
  return sculptVer;
}

/** His sculpture from disk, if it's there (ms, found). useSculpt: monster.js's. */
export async function loadSculpt(T, useSculpt) {
  const t0 = performance.now();
  const d = await db(); const v = d && await sculptVersion();
  if (!v) return { ms: 0, found: false };
  let data = null;
  try { data = await req(d.transaction('geo', 'readonly').objectStore('geo').get(v)); } catch { /* (none) */ }
  if (data) useSculpt(T, data);
  return { ms: Math.round(performance.now() - t0), found: Boolean(data) };
}

/** His sculpture to disk, if it was built this page (sculptData: monster.js's); older versions go. */
export async function saveSculpt(sculptData) {
  const d = await db(); const v = d && await sculptVersion();
  if (!v) return;
  try {
    const st = d.transaction('geo', 'readwrite').objectStore('geo');
    const keys = await req(st.getAllKeys());
    if ((keys || []).includes(v)) return;
    const data = sculptData();
    if (!data) return;
    for (const k of keys || []) st.delete(k);
    st.put(data, v);
  } catch { /* (out of space: fine) */ }
}
