import type { UploadedFont } from './fonts';

// Wait for the transaction to commit, including quota errors after a successful put.
async function fonts<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>) {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('textrude-font-book', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('fonts', { keyPath: 'id' });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction('fonts', mode);
      tx.onabort = () => reject(tx.error);
      const request = run(tx.objectStore('fonts'));
      tx.oncomplete = () => resolve(request.result);
    });
  } finally {
    db.close();
  }
}

export const loadFonts = (): Promise<UploadedFont[]> => fonts('readonly', (store) => store.getAll());
export const saveFont = (font: UploadedFont) => fonts('readwrite', (store) => store.put(font));
export const deleteFont = (id: string) => fonts('readwrite', (store) => store.delete(id));
