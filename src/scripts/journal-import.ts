import {
  BackupError, CODE_PATTERN, IMPORT_ORIGIN, JOURNAL_VERSION, REF_PATTERN, SHARE_ENDPOINT,
  decodeBackup, encodeBackup, importLink, importValue,
} from "../lib/journal-backup";
import { state, toast } from "./journal";
import { restoreWithPreview } from "./journal-import-preview";

export function snapshot() {
  const dataVersion = document.documentElement.dataset.projectVersion;
  const { collected, creatureStars, cookingStars } = state;
  return { version: JOURNAL_VERSION, dataVersion, collected, creatureStars, cookingStars };
}

async function shareRequest(query: string, options?: RequestInit) {
  let response: Response;
  try {
    response = await fetch(SHARE_ENDPOINT + query, { signal: AbortSignal.timeout(30_000), ...options });
  } catch {
    throw new BackupError("暂时无法连接分享码服务，请稍后重试");
  }
  const result = await response.json().catch(() => null);
  if (!response.ok || !result) {
    const unavailable = response.status === 404 || response.status === 405 || response.ok;
    throw new BackupError(result?.error?.message || (unavailable
      ? "当前站点未启用分享码接口，可以使用导入链接"
      : `分享码服务请求失败（HTTP ${response.status}）`));
  }
  return result;
}

export async function makeImportLink() {
  return importLink(await encodeBackup(snapshot()));
}

export async function createShareCode() {
  const token = await encodeBackup(snapshot());
  const { code } = await shareRequest("", { method: "POST", body: token });
  if (typeof code !== "string" || !CODE_PATTERN.test(code)) {
    throw new BackupError("分享码服务返回了无效的分享码");
  }
  return code;
}

async function backupFromToken(value: string) {
  if (!REF_PATTERN.test(value)) return decodeBackup(value);
  const { token } = await shareRequest(`?ref=${encodeURIComponent(value)}`);
  if (typeof token !== "string") throw new BackupError("没有找到分享码对应的备份");
  return decodeBackup(token);
}

export async function importShareCode(code: string, merge = false) {
  const { token } = await shareRequest(`?code=${encodeURIComponent(code)}`);
  if (typeof token !== "string") throw new BackupError("没有找到分享码对应的备份");
  return restoreWithPreview(await backupFromToken(token), { merge });
}

export function showImportError(error: unknown) {
  toast(error instanceof BackupError ? error.message : "备份操作失败，请稍后重试");
}

export async function importFromAddress() {
  const url = new URL(window.location.href);
  if (url.pathname !== "/" || !url.searchParams.has("import")) return;
  const samePage = new URL(url.pathname + url.search + url.hash, IMPORT_ORIGIN);
  try {
    const backup = await backupFromToken(importValue(samePage) ?? "");
    if (await restoreWithPreview(backup, { autoWhenEmpty: true })) toast("已恢复手账备份");
    if (url.searchParams.get("import") === "z") url.hash = "";
    url.searchParams.delete("import");
    window.history.replaceState(window.history.state, "", url);
  } catch (error) {
    showImportError(error);
  }
}
