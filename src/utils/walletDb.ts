import type { WalletDoc } from '../types';

const DB_NAME = 'bento_wallet';
const STORE_NAME = 'docs';

function openWalletDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE_NAME)) {
        req.result.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export const walletDb = {
  async all(): Promise<WalletDoc[]> {
    const db = await openWalletDb();
    return new Promise((resolve, reject) => {
      const req = db.transaction(STORE_NAME).objectStore(STORE_NAME).getAll();
      req.onsuccess = () => resolve((req.result as WalletDoc[]) || []);
      req.onerror = () => reject(req.error);
    });
  },
  async put(doc: WalletDoc): Promise<void> {
    const db = await openWalletDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(doc);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  },
  async del(id: string): Promise<void> {
    const db = await openWalletDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  },
};
