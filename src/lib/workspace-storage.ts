import { validUserId } from "./auth/policy";

export type WorkspaceStorageKeys = { storageKey: string; unreadableKey: string };
export function workspaceStorageKeys(userId: string): WorkspaceStorageKeys {
  if (!validUserId(userId) && userId !== "local-development") throw new Error("Invalid workspace principal");
  const storageKey = `sentrapedia-workspace-v2:${userId}`;
  return { storageKey, unreadableKey: `${storageKey}:unreadable` };
}
export function clearUnreadableStorage(storage: Pick<Storage, "removeItem">, keys: WorkspaceStorageKeys) {
  storage.removeItem(keys.unreadableKey);
}

export const workspaceConflictMessage = "Workspace berubah di tab lain. Perubahan di tab ini belum tersimpan. Ekspor backup dari profil workspace sebelum memuat ulang.";

export class WorkspaceChanged extends Error {
  constructor() {
    super(workspaceConflictMessage);
  }
}

export async function withWorkspaceStorageLock(key: string, work: () => void | Promise<void>): Promise<void> {
  if (navigator.locks) await navigator.locks.request(key, work);
  else await work();
}

export function writeWorkspaceIfCurrent(
  storage: Pick<Storage, "getItem" | "setItem">,
  key: string,
  expected: string | null,
  raw: string,
) {
  if (storage.getItem(key) !== expected) throw new WorkspaceChanged();
  storage.setItem(key, raw);
}
