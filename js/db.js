// Petit wrapper IndexedDB. Tout reste sur le téléphone.
const NOM_BASE = 'kettlebell';
const VERSION = 1;
const STORES = ['reglages', 'seances', 'carnet_modifs', 'etat'];

let dbPromise = null;

function ouvrir() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(NOM_BASE, VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('reglages')) db.createObjectStore('reglages');
      if (!db.objectStoreNames.contains('etat')) db.createObjectStore('etat');
      if (!db.objectStoreNames.contains('carnet_modifs')) db.createObjectStore('carnet_modifs');
      if (!db.objectStoreNames.contains('seances')) {
        db.createObjectStore('seances', { keyPath: 'id', autoIncrement: true });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

function tx(store, mode, fn) {
  return ouvrir().then((db) => new Promise((resolve, reject) => {
    const t = db.transaction(store, mode);
    const s = t.objectStore(store);
    let resultat;
    const r = fn(s);
    if (r && 'onsuccess' in r) r.onsuccess = () => { resultat = r.result; };
    t.oncomplete = () => resolve(resultat);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error);
  }));
}

export const db = {
  get: (store, cle) => tx(store, 'readonly', (s) => s.get(cle)),
  put: (store, valeur, cle) => tx(store, 'readwrite', (s) => (cle === undefined ? s.put(valeur) : s.put(valeur, cle))),
  del: (store, cle) => tx(store, 'readwrite', (s) => s.delete(cle)),
  all: (store) => tx(store, 'readonly', (s) => s.getAll()),
  allEntries: (store) => ouvrir().then((d) => new Promise((resolve, reject) => {
    const out = [];
    const t = d.transaction(store, 'readonly');
    const req = t.objectStore(store).openCursor();
    req.onsuccess = () => {
      const c = req.result;
      if (c) { out.push([c.key, c.value]); c.continue(); }
    };
    t.oncomplete = () => resolve(out);
    t.onerror = () => reject(t.error);
  })),
  clear: (store) => tx(store, 'readwrite', (s) => s.clear()),
};

export async function exporterTout() {
  const data = { app: 'kettlebell', format: 1, exporteLe: new Date().toISOString() };
  for (const s of STORES) {
    data[s] = s === 'seances' ? await db.all(s) : await db.allEntries(s);
  }
  return data;
}

export async function importerTout(data) {
  if (!data || data.app !== 'kettlebell') throw new Error('Ce fichier n’est pas une sauvegarde de l’appli.');
  for (const s of STORES) {
    if (!(s in data)) continue;
    await db.clear(s);
    if (s === 'seances') {
      for (const v of data[s]) await db.put(s, v);
    } else {
      for (const [k, v] of data[s]) await db.put(s, v, k);
    }
  }
}

export async function demanderPersistance() {
  try {
    if (navigator.storage && navigator.storage.persist) await navigator.storage.persist();
  } catch (_) { /* rien */ }
}
