// Кеш у браузері (IndexedDB) і хеш для ключів.

export const IDB = {   // кеш у браузері: osm — відповіді Overpass, world — скомпільовані мапи проєктів
  open() {
    return this.p || (this.p = new Promise((res, rej) => {
      const r = indexedDB.open('rmb', 2);
      r.onupgradeneeded = e => {
        const db = r.result;
        if (!db.objectStoreNames.contains('osm')) db.createObjectStore('osm');
        else if (e.oldVersion < 2) r.transaction.objectStore('osm').clear();   // старий формат кешу
        if (!db.objectStoreNames.contains('world')) db.createObjectStore('world');
      };
      r.onsuccess = () => { r.result.onversionchange = () => r.result.close(); res(r.result); };
      r.onerror = () => rej(r.error);
      r.onblocked = () => rej(new Error('кеш зайнятий іншою вкладкою'));
    }));
  },
  async get(st, k) {
    try {
      const db = await this.open();
      return await new Promise(res => { const t = db.transaction(st).objectStore(st).get(k); t.onsuccess = () => res(t.result); t.onerror = () => res(null); });
    } catch (e) { return null; }
  },
  async put(st, k, v) { try { const db = await this.open(); db.transaction(st, 'readwrite').objectStore(st).put(v, k); } catch (e) { } },
  async del(st, k) { try { const db = await this.open(); db.transaction(st, 'readwrite').objectStore(st).delete(k); } catch (e) { } },
  async prune(st, keep) {   // прибирає записи, які вже не потрібні (keep(value) → false)
    try {
      const db = await this.open(), cur = db.transaction(st, 'readwrite').objectStore(st).openCursor();
      cur.onsuccess = () => { const c = cur.result; if (!c) return; if (!c.value || !keep(c.value)) c.delete(); c.continue(); };
    } catch (e) { }
  },
};

export function hashStr(s) {   // короткий хеш рядка (ключ кешу)
  let a = 0x811c9dc5, b = 0x9747b28c;
  for (let i = 0; i < s.length; i++) { const ch = s.charCodeAt(i); a = Math.imul(a ^ ch, 16777619); b = Math.imul(b ^ ch, 2246822507); }
  return (a >>> 0).toString(36) + (b >>> 0).toString(36);
}
