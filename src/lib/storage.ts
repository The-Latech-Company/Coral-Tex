/**
 * Persistent high-capacity storage for Coral using IndexedDB.
 * Unlike localStorage (limited to ~5MB), IndexedDB can store hundreds of MBs
 * of LaTeX source files, assets, images, and thumbnails without QuotaExceededError.
 */

const DB_NAME = "coral_latex_db";
const DB_VERSION = 1;
const STORE_NAME = "coral_store";

const LEGACY_DB_NAME = "helix_latex_db";
const LEGACY_STORE_NAME = "helix_store";

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === "undefined" || !window.indexedDB) {
      reject(new Error("IndexedDB is not available"));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function openLegacyDB(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    if (typeof window === "undefined" || !window.indexedDB) {
      resolve(null);
      return;
    }
    try {
      const request = indexedDB.open(LEGACY_DB_NAME, 1);
      request.onsuccess = () => {
        const db = request.result;
        if (db.objectStoreNames.contains(LEGACY_STORE_NAME)) {
          resolve(db);
        } else {
          db.close();
          resolve(null);
        }
      };
      request.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function idbGet<T>(key: string): Promise<T | null> {
  try {
    const db = await openDB();
    const result = await new Promise<T | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(key);
      req.onsuccess = () => {
        if (req.result !== undefined && req.result !== null) {
          resolve(req.result as T);
        } else {
          resolve(null);
        }
      };
      req.onerror = () => reject(req.error);
    });

    if (result !== null) return result;

    // Check legacy key if this was a coral_ key
    const legacyKey = key.startsWith("coral_") ? key.replace(/^coral_/, "helix_") : key;
    if (legacyKey !== key) {
      const legacyKeyResult = await new Promise<T | null>((resolve) => {
        const tx = db.transaction(STORE_NAME, "readonly");
        const store = tx.objectStore(STORE_NAME);
        const req = store.get(legacyKey);
        req.onsuccess = () => {
          if (req.result !== undefined && req.result !== null) {
            resolve(req.result as T);
          } else {
            resolve(null);
          }
        };
        req.onerror = () => resolve(null);
      });
      if (legacyKeyResult !== null) return legacyKeyResult;
    }

    // Check legacy IndexedDB database
    try {
      const legacyDb = await openLegacyDB();
      if (legacyDb) {
        const legacyVal = await new Promise<T | null>((resolve) => {
          const tx = legacyDb.transaction(LEGACY_STORE_NAME, "readonly");
          const store = tx.objectStore(LEGACY_STORE_NAME);
          const req = store.get(legacyKey);
          req.onsuccess = () => resolve((req.result as T) ?? null);
          req.onerror = () => resolve(null);
        });
        legacyDb.close();
        if (legacyVal !== null) {
          // Opportunistically migrate to new database
          idbSet(key, legacyVal);
          return legacyVal;
        }
      }
    } catch {}

    // Check localStorage as fallback
    try {
      const lsVal = localStorage.getItem(key) || (legacyKey !== key ? localStorage.getItem(legacyKey) : null);
      if (lsVal) {
        return JSON.parse(lsVal) as T;
      }
    } catch {}

    return null;
  } catch (err) {
    try {
      const legacyKey = key.startsWith("coral_") ? key.replace(/^coral_/, "helix_") : key;
      const lsVal = localStorage.getItem(key) || (legacyKey !== key ? localStorage.getItem(legacyKey) : null);
      return lsVal ? (JSON.parse(lsVal) as T) : null;
    } catch {
      return null;
    }
  }
}

export async function idbSet<T>(key: string, value: T): Promise<void> {
  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      const req = store.put(value, key);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch (err) {
    console.warn(`IndexedDB put failed for ${key}, trying localStorage fallback`, err);
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch (lsErr) {
      // Ignore quota error on fallback
    }
  }
}

export async function idbDelete(key: string): Promise<void> {
  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      const req = store.delete(key);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch {}

  try {
    localStorage.removeItem(key);
  } catch {}
}

/**
 * Free up localStorage by removing large cached items (like base64 PDFs or thumbnails)
 * that cause QuotaExceededError.
 */
export function purgeBloatedLocalStorage(): void {
  if (typeof window === "undefined") return;
  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (
        k &&
        (k.startsWith("coral_project_pdf_") ||
          k.startsWith("coral_project_thumb_") ||
          k.startsWith("coral_project_files_") ||
          k.startsWith("helix_project_pdf_") ||
          k.startsWith("helix_project_thumb_") ||
          k.startsWith("helix_project_files_"))
      ) {
        keysToRemove.push(k);
      }
    }
    for (const k of keysToRemove) {
      // Remove from localStorage since these are now persisted in IndexedDB
      localStorage.removeItem(k);
    }
  } catch (e) {
    console.warn("Purge localStorage skipped", e);
  }
}
