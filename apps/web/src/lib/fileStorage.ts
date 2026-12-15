/**
 * Almacenamiento del contenido de los archivos del expediente.
 * Hoy usa IndexedDB del navegador; para producción se reemplaza `fileStorage`
 * por una implementación que suba/descargue desde el servidor (S3, disco, etc.)
 * sin tocar las pantallas, que solo conocen esta interfaz.
 */
export interface FileStorage {
  put(key: string, blob: Blob): Promise<void>;
  get(key: string): Promise<Blob | undefined>;
  remove(key: string): Promise<void>;
  clear(): Promise<void>;
}

const DB_NAME = 'isp-cloud-files';
const STORE = 'files';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

let dbPromise: Promise<IDBDatabase> | null = null;
const db = () => (dbPromise ??= openDb());

/** Ejecuta una operación en una transacción y resuelve con su resultado. */
async function run<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const database = await db();
  return new Promise((resolve, reject) => {
    const request = action(database.transaction(STORE, mode).objectStore(STORE));
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

const indexedDbStorage: FileStorage = {
  put: async (key, blob) => { await run('readwrite', store => store.put(blob, key)); },
  get: key => run<Blob | undefined>('readonly', store => store.get(key) as IDBRequest<Blob | undefined>),
  remove: async key => { await run('readwrite', store => store.delete(key)); },
  clear: async () => { await run('readwrite', store => store.clear()); },
};

export const fileStorage: FileStorage = indexedDbStorage;
