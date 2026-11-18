/**
 * Persistent high-capacity storage for Helix using IndexedDB.
 * Unlike localStorage (limited to ~5MB), IndexedDB can store hundreds of MBs
 * of LaTeX source files, assets, images, and thumbnails without QuotaExceededError.
 */

const DB_NAME = "helix_latex_db";
const DB_VERSION = 1;
const STORE_NAME = "helix_store";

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

export async function idbGet<T>(key: string): Promise<T | null> {
  try {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(key);
      req.onsuccess = () => {
        if (req.result !== undefined && req.result !== null) {
          resolve(req.result as T);
        } else {
          // Check localStorage as legacy fallback
          try {
            const lsVal = localStorage.getItem(key);
            if (lsVal) {
              const parsed = JSON.parse(lsVal);
              resolve(parsed as T);
              return;
            }
          } catch {}
          resolve(null);
        }
      };
      req.onerror = () => reject(req.error);
    });
  } catch (err) {
    try {
      const lsVal = localStorage.getItem(key);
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
        (k.startsWith("helix_project_pdf_") ||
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
