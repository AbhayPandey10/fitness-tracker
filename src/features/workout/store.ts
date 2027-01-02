import type { Bundle, Session } from "./types";

/**
 * Workouts on this phone, kept in the browser's own database so nothing is lost without a connection.
 * Every record has an owner. Signing out clears it all.
 */
export type SessionRecord = { id: string; owner: string; session: Session; /** Changed since the server last had it */ dirty: boolean; at: number; rest: { endsAt: number; seconds: number } | null };
type Tables = { bundles: Bundle; sessions: SessionRecord };
type Table = keyof Tables;

const KEYS = { bundles: "key", sessions: "id" } as const;
/** Used when the browser refuses storage, such as in some private windows. */
const memory = { bundles: new Map<string, Bundle>(), sessions: new Map<string, SessionRecord>() };
let opening: Promise<IDBDatabase | null> | undefined;

const open = () =>
  (opening ??= new Promise((resolve) => {
    try {
      const request = indexedDB.open("fitness", 1);
      request.onupgradeneeded = () => (Object.keys(KEYS) as Table[]).forEach((table) => request.result.createObjectStore(table, { keyPath: KEYS[table] }));
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  }));

async function run<Result>(table: Table, mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest, fallback: () => unknown): Promise<Result> {
  const database = await open();
  if (!database) return fallback() as Result;
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(table, mode);
    const request = work(transaction.objectStore(table));
    // Wait for the whole write, not just the request, before saying it is safe.
    transaction.oncomplete = () => resolve(request.result as Result);
    transaction.onabort = transaction.onerror = () => reject(transaction.error);
  });
}

const map = <T extends Table>(table: T) => memory[table] as unknown as Map<string, Tables[T]>;
export const put = <T extends Table>(table: T, value: Tables[T]) => run<unknown>(table, "readwrite", (store) => store.put(value), () => map(table).set((value as unknown as Record<string, string>)[KEYS[table]]!, value));
export const get = <T extends Table>(table: T, key: string) => run<Tables[T] | undefined>(table, "readonly", (store) => store.get(key), () => map(table).get(key));
export const all = <T extends Table>(table: T) => run<Tables[T][]>(table, "readonly", (store) => store.getAll(), () => [...map(table).values()]);
export const remove = (table: Table, key: string) => run<unknown>(table, "readwrite", (store) => store.delete(key), () => map(table).delete(key));

/** Marks a sent workout as safe, in one step, so a set logged at the same moment is never overwritten. */
export async function settle(id: string, editedAt: string) {
  const same = (record?: SessionRecord) => record?.session.editedAt === editedAt;
  const database = await open();
  if (!database) {
    const record = memory.sessions.get(id);
    if (!record || !same(record)) return false;
    if (record.session.status === "active") memory.sessions.set(id, { ...record, dirty: false });
    else memory.sessions.delete(id);
    return true;
  }
  return new Promise<boolean>((resolve, reject) => {
    const transaction = database.transaction("sessions", "readwrite");
    const table = transaction.objectStore("sessions");
    const request = table.get(id) as IDBRequest<SessionRecord | undefined>;
    let settled = false;
    request.onsuccess = () => {
      const record = request.result;
      if (!record || !same(record)) return;
      settled = true;
      if (record.session.status === "active") table.put({ ...record, dirty: false });
      else table.delete(id);
    };
    transaction.oncomplete = () => resolve(settled);
    transaction.onabort = transaction.onerror = () => reject(transaction.error);
  });
}

/** Puts a merged workout in place of the copy that was sent, unless it was changed again meanwhile. */
export async function replaceSession(id: string, editedAt: string, session: Session) {
  const swap = (record?: SessionRecord) => (record?.session.editedAt === editedAt ? { ...record, session, dirty: true } : undefined);
  const database = await open();
  if (!database) {
    const next = swap(memory.sessions.get(id));
    if (next) memory.sessions.set(id, next);
    return Boolean(next);
  }
  return new Promise<boolean>((resolve, reject) => {
    const transaction = database.transaction("sessions", "readwrite");
    const table = transaction.objectStore("sessions");
    const request = table.get(id) as IDBRequest<SessionRecord | undefined>;
    let done = false;
    request.onsuccess = () => {
      const next = swap(request.result);
      if (!next) return;
      done = true;
      table.put(next);
    };
    transaction.oncomplete = () => resolve(done);
    transaction.onabort = transaction.onerror = () => reject(transaction.error);
  });
}

export async function clearPhone() {
  for (const table of Object.keys(KEYS) as Table[]) await run(table, "readwrite", (store) => store.clear(), () => memory[table].clear()).catch(() => {});
}

/** Browsers only offer randomUUID on HTTPS, and this must also work on a home network address. */
export function newId() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6]! & 0x0f) | 0x40;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join("-");
}
