/* Floss List local storage: everything lives in this browser's IndexedDB, on this device only.
   - docs:  "patterns/<id>" and "stash/<code>" -> plain objects
   - blobs: asset id -> { blob, type }  (pattern PDFs, covers, chart photos, progress photos)
   The interface mirrors what the app expects: db.doc(path).set/update/delete, db.collection(name).onSnapshot,
   assets.upload/delete, and url(id) for showing a saved file. */
window.LocalStore = (() => {
  "use strict";
  const NAME = "floss-list", VERSION = 1;
  let idb = null;
  const docs = new Map();   // path -> data
  const urls = new Map();   // asset id -> object URL
  const subs = new Map();   // collection -> [callbacks]

  const done = r => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  function open(){
    return new Promise((ok, no) => {
      const r = indexedDB.open(NAME, VERSION);
      r.onupgradeneeded = () => { const d = r.result; for (const s of ["docs", "blobs"]) if (!d.objectStoreNames.contains(s)) d.createObjectStore(s); };
      r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); r.onblocked = () => no(new Error("blocked"));
    });
  }
  function write(store, fn){
    return new Promise((ok, no) => {
      const t = idb.transaction(store, "readwrite"); fn(t.objectStore(store));
      t.oncomplete = () => ok(); t.onerror = t.onabort = () => no(t.error || new Error("write failed"));
    });
  }
  function readAll(store){
    return new Promise((ok, no) => {
      const out = []; const c = idb.transaction(store).objectStore(store).openCursor();
      c.onsuccess = () => { const cur = c.result; if (cur) { out.push([cur.key, cur.value]); cur.continue(); } else ok(out); };
      c.onerror = () => no(c.error);
    });
  }

  async function init(){
    idb = await open();
    for (const [k, v] of await readAll("docs")) docs.set(k, v);
    for (const [k, v] of await readAll("blobs")) if (v?.blob) urls.set(k, URL.createObjectURL(v.blob));
    // ask the browser not to clear this data when space runs low (granted automatically for installed apps on most phones)
    try { if (navigator.storage?.persist && !(await navigator.storage.persisted())) await navigator.storage.persist(); } catch {}
  }

  const colOf = p => p.slice(0, p.indexOf("/"));
  const plain = v => JSON.parse(JSON.stringify(v));
  function emit(col){
    const list = [...docs].filter(([p]) => colOf(p) === col).map(([p, v]) => ({ id: p.slice(col.length + 1), data: () => plain(v) }));
    for (const cb of subs.get(col) || []) { try { cb({ docs: list, metadata: { fromCache: false } }); } catch (e) { console.error(e); } }
  }
  async function put(path, val){
    if (!/^(patterns|stash|fabric)\/[A-Za-z0-9_\-]+$/.test(path)) throw Object.assign(new Error("bad path"), { code: "invalid_argument" });
    await write("docs", s => val === undefined ? s.delete(path) : s.put(val, path));
    if (val === undefined) docs.delete(path); else docs.set(path, val);
    emit(colOf(path));
  }
  const db = {
    doc: path => ({
      set: d => put(path, plain(d)),
      update: d => put(path, { ...(docs.get(path) || {}), ...plain(d) }),
      delete: () => put(path, undefined),
    }),
    collection: col => ({
      onSnapshot(cb){ if (!subs.has(col)) subs.set(col, []); subs.get(col).push(cb); queueMicrotask(() => emit(col)); return () => {}; },
    }),
  };

  const newId = () => "a" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const assets = {
    async upload(blob, { type } = {}){
      type = type || blob.type || "application/octet-stream";
      // copy into a plain Blob: some phones can't keep a File from a picker in storage
      const b = new Blob([await blob.arrayBuffer()], { type });
      const id = newId();
      try { await write("blobs", s => s.put({ blob: b, type }, id)); }
      catch (e) { throw Object.assign(new Error("save failed"), { code: e?.name === "QuotaExceededError" ? "quota_or_state" : "save_failed" }); }
      urls.set(id, URL.createObjectURL(b));
      return { id };
    },
    async delete(id){
      await write("blobs", s => s.delete(id));
      const u = urls.get(id); if (u) URL.revokeObjectURL(u); urls.delete(id);
    },
  };
  const url = id => urls.get(id) || "";

  /* ---------- backup ---------- */
  const toDataUrl = b => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => no(r.error); r.readAsDataURL(b); });
  async function exportBackup(){
    const out = { app: "floss-list", format: 1, exported: Date.now(), docs: Object.fromEntries(docs), blobs: {} };
    for (const [k, v] of await readAll("blobs")) if (v?.blob) out.blobs[k] = { type: v.type, data: await toDataUrl(v.blob) };
    return new Blob([JSON.stringify(out)], { type: "application/json" });
  }
  async function importBackup(obj){
    if (!obj || obj.app !== "floss-list" || typeof obj.docs !== "object") throw new Error("not a Floss List backup");
    const entries = Object.entries(obj.docs).filter(([p, v]) => /^(patterns|stash|fabric)\/[A-Za-z0-9_\-]+$/.test(p) && v && typeof v === "object");
    const blobs = [];
    for (const [id, v] of Object.entries(obj.blobs || {})) {
      if (!/^[A-Za-z0-9_\-]+$/.test(id) || typeof v?.data !== "string" || !v.data.startsWith("data:")) continue;
      blobs.push([id, { blob: await (await fetch(v.data)).blob(), type: v.type || "" }]);
    }
    // replace everything on this device with the backup
    await write("docs", s => { s.clear(); for (const [p, v] of entries) s.put(v, p); });
    await write("blobs", s => { s.clear(); for (const [id, v] of blobs) s.put(v, id); });
    for (const u of urls.values()) URL.revokeObjectURL(u);
    docs.clear(); urls.clear();
    for (const [p, v] of entries) docs.set(p, v);
    for (const [id, v] of blobs) urls.set(id, URL.createObjectURL(v.blob));
    emit("patterns"); emit("stash"); emit("fabric");
    return { patterns: entries.filter(([p]) => p.startsWith("patterns/")).length, files: blobs.length };
  }
  async function usage(){
    let bytes = 0; for (const [, v] of await readAll("blobs")) bytes += v?.blob?.size || 0;
    let persisted = null; try { persisted = await navigator.storage?.persisted?.(); } catch {}
    return { bytes, files: urls.size, persisted };
  }

  /* ---------- small copies of pictures ----------
     Kept in a database of their own: they can always be made again, so they stay out of backups and the saved-file count. */
  let tdb = null;
  const topen = () => tdb ||= new Promise((ok, no) => {
    const r = indexedDB.open(NAME + "-thumbs", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("t");
    r.onsuccess = () => ok(r.result); r.onerror = r.onblocked = () => no(r.error);
  });
  const thumbs = {   // keys start with the asset id: "<id>@S", "<id>#<page>@S"
    async get(key){ try { return await done((await topen()).transaction("t").objectStore("t").get(key)); } catch { return null; } },
    async put(key, blob){ try { await done((await topen()).transaction("t", "readwrite").objectStore("t").put(blob, key)); } catch {} },
    async prune(){   // drop copies of files that have been deleted
      try {
        const d = await topen(), gone = (await done(d.transaction("t").objectStore("t").getAllKeys())).filter(k => !urls.has(k.split(/[#@]/)[0]));
        if (gone.length) { const s = d.transaction("t", "readwrite").objectStore("t"); for (const k of gone) s.delete(k); }
      } catch {}
    },
  };

  return { init, db, assets, url, thumbs, exportBackup, importBackup, usage };
})();
