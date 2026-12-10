/* IndexedDB 小封装: 队列这类体量会长的数据放这里, localStorage 只留小体量与索引性的键;
 * 浏览器不提供或被禁用时一律返回 null/false, 由调用方回落到 localStorage, 不抛错 */

const DB_NAME = "cm-store";
const DB_VERSION = 1;
const STORE_NAME = "kv";

let opening: Promise<IDBDatabase | null> | null = null;

/* 打开数据库: 首次创建对象仓库, 任何失败都收敛为 null */
function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === "undefined") {
    return Promise.resolve(null);
  }
  if (opening !== null) {
    return opening;
  }
  opening = new Promise((resolve) => {
    let request: IDBOpenDBRequest;
    try {
      request = indexedDB.open(DB_NAME, DB_VERSION);
    } catch {
      resolve(null);
      return;
    }
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => resolve(null);
    request.onblocked = () => resolve(null);
  });
  return opening;
}

/* 读一个键: 不存在与不可用都返回 null */
export async function idbGet(key: string): Promise<unknown> {
  const db = await openDb();
  if (db === null) {
    return null;
  }
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readonly");
      const req = tx.objectStore(STORE_NAME).get(key);
      req.onsuccess = () => resolve(req.result === undefined ? null : req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

/* 写一个键: 返回是否真的写进去了, 调用方据此决定要不要回落到 localStorage */
export async function idbSet(key: string, value: unknown): Promise<boolean> {
  const db = await openDb();
  if (db === null) {
    return false;
  }
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).put(value, key);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
      tx.onabort = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

/* 删一个键: 迁移完成后清掉旧位置 */
export async function idbDelete(key: string): Promise<void> {
  const db = await openDb();
  if (db === null) {
    return;
  }
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}
