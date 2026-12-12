import {
  BackupError, IMPORT_ORIGIN, MAX_BACKUP_BYTES, MAX_COMPRESSED_BYTES, MAX_TOKEN_LENGTH, TOKEN_PATTERN,
  importValue, type JournalBackup,
} from "../../../../src/lib/journal-backup.ts";
// #ifdef H5
import { decodeBackup as decodeWeb, encodeBackup as encodeWeb } from "../../../../src/lib/journal-backup.ts";
// #endif
// #ifndef H5
import { strFromU8, strToU8, Unzlib, zlibSync } from "fflate";
import { webLocation } from "./routes.ts";
import { compactBackup, expandBackup } from "../../../../src/lib/journal-backup.ts";
// #endif

// #ifndef H5
const tooLarge = () => new BackupError("备份太大，超出导入链接的容量");
const invalid = () => new BackupError("导入链接无效或已被截断");

export function encodeMiniBackup(backup: JournalBackup) {
  const bytes = strToU8(JSON.stringify(compactBackup(backup)));
  if (bytes.length > MAX_BACKUP_BYTES) throw tooLarge();
  const compressed = zlibSync(bytes);
  if (compressed.length > MAX_COMPRESSED_BYTES) throw tooLarge();
  const base64 = uni.arrayBufferToBase64(compressed.slice().buffer);
  return "z" + base64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function decodeMiniBackup(token: string) {
  if (token.length > MAX_TOKEN_LENGTH || !TOKEN_PATTERN.test(token)) throw invalid();
  let data: unknown;
  try {
    const base64 = token.slice(1).replace(/-/g, "+").replace(/_/g, "/");
    const bytes = new Uint8Array(uni.base64ToArrayBuffer(base64.padEnd(Math.ceil(base64.length / 4) * 4, "=")));
    if (bytes.length < 6 || bytes.length > MAX_COMPRESSED_BYTES) throw invalid();
    const chunks: Uint8Array[] = [];
    let size = 0;
    // fflate 解包时会移除 zlib 尾部，单独验证 Adler-32 保持与原生解压一致。
    let a = 1;
    let b = 0;
    const stream = new Unzlib(chunk => {
      size += chunk.length;
      if (size > MAX_BACKUP_BYTES) throw tooLarge();
      for (const byte of chunk) {
        a = (a + byte) % 65521;
        b = (b + a) % 65521;
      }
      chunks.push(chunk);
    });
    const end = bytes.length - 4;
    for (let offset = 0; offset < end; offset += 4096) {
      stream.push(bytes.subarray(offset, Math.min(end, offset + 4096)));
    }
    stream.push(bytes.subarray(end), true);
    if (new DataView(bytes.buffer).getUint32(end) !== b * 65536 + a) throw invalid();
    const decoded = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) {
      decoded.set(chunk, offset);
      offset += chunk.length;
    }
    const text = strFromU8(decoded);
    const utf8 = strToU8(text);
    if (utf8.length !== size || !utf8.every((byte, index) => byte === decoded[index])) throw invalid();
    data = JSON.parse(text);
  } catch (error) {
    if (error instanceof BackupError) throw error;
    throw invalid();
  }
  // 与 Web 共用压缩结构及 V3/V4 迁移。
  return expandBackup(data);
}
// #endif

export async function encodeBackup(backup: JournalBackup) {
  // #ifdef H5
  return encodeWeb(backup);
  // #endif
  // #ifndef H5
  return encodeMiniBackup(backup);
  // #endif
}

export async function decodeBackup(token: string) {
  // #ifdef H5
  return decodeWeb(token);
  // #endif
  // #ifndef H5
  return decodeMiniBackup(token);
  // #endif
}

export function importLinkValue(input: string) {
  // #ifdef H5
  try {
    return importValue(new URL(input));
  } catch {
    return null;
  }
  // #endif
  // #ifndef H5
  if (!input.startsWith(IMPORT_ORIGIN)) return null;
  const local = input.slice(IMPORT_ORIGIN.length);
  if (!/^[/?#]/.test(local)) return null;
  const { path, query, hash } = webLocation(local);
  return importValue({
    origin: IMPORT_ORIGIN, pathname: path || "/", username: "", password: "", hash,
    searchParams: { get: key => query[key]?.[0] ?? null },
  });
  // #endif
}
