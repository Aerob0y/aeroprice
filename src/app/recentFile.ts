/**
 * Remembers the last file chosen in each file picker (data upload, saved model),
 * so it can be offered again on the next visit. Only the file's name, and where
 * the browser supports it a File System Access handle, are kept in IndexedDB:
 * never the file's contents. Loading from a handle asks the browser for read
 * permission again, so nothing is read without the user's say.
 */

export type PickerKind = "data" | "aero";

/** The smallest part of a FileSystemFileHandle used here, so tests can fake it. */
export interface FileHandleLike {
  name: string;
  getFile(): Promise<File>;
  queryPermission?(d: { mode: "read" }): Promise<PermissionState>;
  requestPermission?(d: { mode: "read" }): Promise<PermissionState>;
}

/** What is kept per picker: names, and handles where the browser gives them. Nothing else. */
export interface RecentFiles {
  names: string[];
  handles?: FileHandleLike[];
}

export interface RecentStore {
  get(kind: PickerKind): Promise<RecentFiles | undefined>;
  set(kind: PickerKind, recent: RecentFiles): Promise<void>;
}

/** The record to keep for files picked: names always, handles only when the picker gave them. */
export function recentRecord(names: readonly string[], handles?: readonly FileHandleLike[]): RecentFiles {
  return handles && handles.length ? { names: [...names], handles: [...handles] } : { names: [...names] };
}

/** A short label for the remembered files, e.g. "model.aero" or "traffic.csv and 2 more". */
export function recentLabel(recent: RecentFiles | undefined): string {
  if (!recent || !recent.names.length) return "";
  const [first, ...rest] = recent.names;
  return rest.length ? `${first} and ${rest.length} more` : first!;
}

/** True when the remembered files can be loaded again without picking them. */
export function canReload(recent: RecentFiles | undefined): boolean {
  return !!recent?.handles?.length;
}

/**
 * Reads the remembered files again from their handles, asking for read permission
 * where the browser has not kept it. Fails with a plain message if permission is
 * refused or a file has moved.
 */
export async function reloadFiles(recent: RecentFiles): Promise<File[]> {
  const files: File[] = [];
  for (const h of recent.handles ?? []) {
    let state: PermissionState = (await h.queryPermission?.({ mode: "read" })) ?? "granted";
    if (state !== "granted") state = (await h.requestPermission?.({ mode: "read" })) ?? "denied";
    if (state !== "granted") throw new Error(`Permission to read ${h.name} was not given. Pick the file again.`);
    try {
      files.push(await h.getFile());
    } catch {
      throw new Error(`${h.name} could not be read; it may have moved. Pick the file again.`);
    }
  }
  return files;
}

// ---- Browser parts: IndexedDB store and the File System Access picker ----

const DB = "aeroprice-recent";
const STORE = "recent";

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

/** IndexedDB store; any failure (private browsing, storage off) just means nothing is remembered. */
export const browserStore: RecentStore = {
  async get(kind) {
    try {
      const db = await openDb();
      return await new Promise<RecentFiles | undefined>((resolve, reject) => {
        const req = db.transaction(STORE).objectStore(STORE).get(kind);
        req.onsuccess = () => resolve(req.result as RecentFiles | undefined);
        req.onerror = () => reject(req.error);
      });
    } catch {
      return undefined;
    }
  },
  async set(kind, recent) {
    try {
      const db = await openDb();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE, "readwrite");
        tx.objectStore(STORE).put(recent, kind);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } catch {
      /* nothing remembered */
    }
  },
};

type OpenPicker = (o: { multiple?: boolean; types?: { description: string; accept: Record<string, string[]> }[] }) => Promise<FileHandleLike[]>;

/** The browser's file picker that gives handles (Chrome and Edge), or undefined where there is none. */
export function handlePicker(): OpenPicker | undefined {
  const w = globalThis as unknown as { showOpenFilePicker?: OpenPicker };
  return typeof w.showOpenFilePicker === "function" ? w.showOpenFilePicker.bind(globalThis) : undefined;
}

/**
 * Opens the handle-giving picker and remembers what was chosen. Returns undefined
 * where the browser has no such picker or refuses it, as inside a frame (use a plain file input instead), and an
 * empty list if the user cancels.
 */
export async function pickWithHandles(
  kind: PickerKind,
  accept: Record<string, string[]>,
  multiple: boolean,
  store: RecentStore = browserStore,
): Promise<File[] | undefined> {
  const pick = handlePicker();
  if (!pick) return undefined;
  let handles: FileHandleLike[];
  try {
    handles = await pick({ multiple, types: [{ description: "Files", accept }] });
  } catch (e) {
    // Only a cancel means nothing was chosen. A page shown inside another site's frame has the picker but may not use it.
    return (e as { name?: string } | null)?.name === "AbortError" ? [] : undefined;
  }
  await store.set(kind, recentRecord(handles.map((h) => h.name), handles));
  return Promise.all(handles.map((h) => h.getFile()));
}
