import {
  BACKUP_ENDPOINT, BackupError, IMPORT_ORIGIN, JOURNAL_VERSION, SHARE_ENDPOINT,
  decodeBackup, encodeBackup, importValue, labels, type JournalProfile,
} from "../lib/journal-backup";
import { journalBackupClient } from "./journal-backup-client";
import { state, toast } from "./journal";
import { restoreWithPreview } from "./journal-import-preview";

function snapshot(profile: JournalProfile) {
  const dataVersion = document.documentElement.dataset.projectVersion;
  const { collected, creatureStars, cookingStars } = state;
  const hasProgress = Object.values(collected).some(ids => ids.length);
  return { version: JOURNAL_VERSION, dataVersion, profile: { ...profile }, ...(hasProgress
    ? { scope: Object.keys(labels), collected, creatureStars, cookingStars }
    : { scope: [], collected: {}, creatureStars: {}, cookingStars: {} }) };
}

async function backupRequest(path: string, options?: RequestInit) {
  let response: Response;
  try {
    response = await fetch(path, { signal: AbortSignal.timeout(30_000), cache: "no-store", ...options });
  } catch {
    throw new BackupError("暂时无法连接备份服务，请稍后重试");
  }
  const result = await response.json().catch(() => null);
  if (!response.ok || !result) {
    throw new BackupError(result?.error?.message || `备份服务请求失败（HTTP ${response.status}）`);
  }
  return result;
}

const client = journalBackupClient({
  encodeBackup, decodeBackup,
  importLinkValue: value => importValue(new URL(value)),
  postJournalBackup: token => backupRequest(BACKUP_ENDPOINT, { method: "POST", body: token }),
  journalBackupValue: query => backupRequest(`${BACKUP_ENDPOINT}?${new URLSearchParams(query)}`),
  journalShareValue: query => backupRequest(`${SHARE_ENDPOINT}?${new URLSearchParams(query)}`),
});

export function uploadJournalBackup(profile: JournalProfile) {
  return client.uploadJournalBackup(snapshot(profile));
}

export async function syncJournalBackup(uid: string, checkUid: () => void) {
  const backup = await client.resolveUidBackup(uid);
  checkUid();
  return restoreWithPreview(backup, checkUid);
}

export function showImportError(error: unknown) {
  toast(error instanceof BackupError ? error.message : "备份操作失败，请稍后重试");
}

export async function importFromAddress() {
  const url = new URL(window.location.href);
  if (url.pathname !== "/" || !url.searchParams.has("import")) return;
  const samePage = new URL(url.pathname + url.search + url.hash, IMPORT_ORIGIN);
  try {
    const backup = await client.resolveShareInput(samePage.href);
    if (await restoreWithPreview(backup)) toast("已合并手账备份");
    if (url.searchParams.get("import") === "z") url.hash = "";
    url.searchParams.delete("import");
    window.history.replaceState(window.history.state, "", url);
  } catch (error) {
    showImportError(error);
  }
}
