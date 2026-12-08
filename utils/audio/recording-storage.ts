const DB_NAME = "emergency-recordings";
const STORE = "chunks";

export type ChunkRow = {
  id?: number;
  requestId: number;
  sessionStart: number; // one value per recorder session
  seq: number;          // order within the session
  blob: Blob;
  mime: string;
};

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () =>
      req.result.createObjectStore(STORE, { keyPath: "id", autoIncrement: true });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveChunk(row: ChunkRow): Promise<void> {
  const db = await open();
  await new Promise<void>((resolve, reject) => {
    const t = db.transaction(STORE, "readwrite");
    t.objectStore(STORE).add(row);
    t.oncomplete = () => { db.close(); resolve(); };
    t.onerror = () => { db.close(); reject(t.error); };
  });
}

export async function loadSessions(requestId: number) {
  const db = await open();
  const all = await new Promise<ChunkRow[]>((resolve, reject) => {
    const t = db.transaction(STORE, "readonly");
    const req = t.objectStore(STORE).getAll();
    t.oncomplete = () => { db.close(); resolve(req.result as ChunkRow[]); };
    t.onerror = () => { db.close(); reject(t.error); };
  });

  const rows = all
    .filter((r) => r.requestId === requestId)
    .sort((a, b) => a.sessionStart - b.sessionStart || a.seq - b.seq);

  // Group chunks by session. Each session's chunks join into one valid WebM file.
  const groups = new Map<number, Blob[]>();
  for (const r of rows) {
    groups.set(r.sessionStart, [...(groups.get(r.sessionStart) ?? []), r.blob]);
  }

  return {
    sessions: [...groups.values()].map((parts) => new Blob(parts, { type: rows[0]?.mime })),
    ids: rows.map((r) => r.id!).filter(Boolean),
  };
}

export async function deleteRows(ids: number[]): Promise<void> {
  const db = await open();
  await new Promise<void>((resolve, reject) => {
    const t = db.transaction(STORE, "readwrite");
    const s = t.objectStore(STORE);
    ids.forEach((id) => s.delete(id));
    t.oncomplete = () => { db.close(); resolve(); };
    t.onerror = () => { db.close(); reject(t.error); };
  });
}