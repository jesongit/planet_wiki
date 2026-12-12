import { recordPerf } from "./performance";

declare const wx: { env: { USER_DATA_PATH: string } };
const budget = 25 * 1024 * 1024;
const temporary = "writing.tmp";
const manifestName = "manifest.json";
type Entry = { size: number; accessed: number };

export function openDataCache() {
  // #ifdef MP-WEIXIN
  try {
    if (typeof wx !== "undefined" && wx.env?.USER_DATA_PATH) {
      return createCache(uni.getFileSystemManager(), `${wx.env.USER_DATA_PATH}/wiki-data-v1`);
    }
  } catch { recordPerf("data:storage-unavailable"); }
  // #endif
  return undefined;
}

function createCache(fs: ReturnType<typeof uni.getFileSystemManager>, directory: string) {
  const path = (name: string) => `${directory}/${name}`;
  const entries = new Map<string, Entry>();
  let writes = Promise.resolve();
  let preferred = new Set<string>();

  // One native directory scan also recovers the budget after interrupted writes.
  const ready = new Promise<void>((resolve, reject) => {
    try { fs.mkdirSync(directory, true); } catch { /* May already exist. */ }
    fs.stat({ path: directory, recursive: true, fail: reject, success({ stats }) {
      if (!Array.isArray(stats)) return reject(new Error("读取图鉴缓存目录失败"));
      for (const file of stats) {
        const name = file.path.split("/").pop();
        if (name && /^(?:[\da-f]{64}|[\da-f]{10}-[\w%-]+|manifest)\.json$/.test(name)) {
          entries.set(name, { size: file.stats.size, accessed: file.stats.lastAccessedTime });
        }
      }
      resolve();
    } });
  }).then(() => true, () => false);

  async function read(name = manifestName): Promise<unknown> {
    if (!await ready || !entries.has(name)) return;
    try {
      const text = await new Promise<string>((resolve, reject) => fs.readFile({
        filePath: path(name), encoding: "utf8", fail: reject, success: res => resolve(String(res.data)),
      }));
      const value = JSON.parse(text);
      const entry = entries.get(name);
      if (entry) entry.accessed = Date.now();
      return value;
    } catch { recordPerf("data:read-failed"); }
  }

  async function write(name: string, value: unknown) {
    if (!await ready) throw new Error("图鉴缓存不可用");
    const data = JSON.stringify(value);
    // Count UTF-8 bytes without allocating another copy of a large JSON string.
    let size = data.length;
    for (let i = 0; i < data.length; i++) {
      const code = data.charCodeAt(i);
      if (code >= 128) size += code < 2048 || (code >= 0xd800 && code <= 0xdfff) ? 1 : 2;
    }
    if (size > budget) throw new Error("图鉴文件超过缓存预算");
    let used = 0;
    for (const entry of entries.values()) used += entry.size;
    const candidates = [...entries].filter(([key]) => key !== manifestName && key !== name)
      .sort(([a, x], [b, y]) => Number(preferred.has(a)) - Number(preferred.has(b)) || x.accessed - y.accessed);
    for (const [key, entry] of candidates) {
      if (used + size <= budget) break;
      fs.unlinkSync(path(key));
      entries.delete(key);
      used -= entry.size;
      recordPerf("data:evict", { bytes: entry.size });
    }
    if (used + size > budget) throw new Error("图鉴缓存空间不足");
    try {
      await new Promise<void>((resolve, reject) => fs.writeFile({
        filePath: path(temporary), data, encoding: "utf8", success: () => resolve(), fail: reject,
      }));
      if (/^[a-f0-9]{64}\.json$/.test(name) && fs.getFileInfo) {
        const digest = await new Promise<string>((resolve, reject) => fs.getFileInfo({
          filePath: path(temporary), digestAlgorithm: "sha256", success: res => resolve(res.digest), fail: reject,
        }));
        if (`${digest}.json` !== name) throw new Error("图鉴内容摘要不匹配");
      }
      fs.renameSync(path(temporary), path(name));
      entries.set(name, { size, accessed: Date.now() });
      recordPerf("data:write", { bytes: size });
    } catch (error) {
      try { fs.unlinkSync(path(temporary)); } catch { /* No partial file. */ }
      throw error;
    }
  }

  // Serialize space reservations and publish only complete files, manifest last.
  function save(value: unknown, name = manifestName) {
    const result = writes.then(() => write(name, value));
    writes = result.catch(() => recordPerf("data:write-failed"));
    return result;
  }
  return { read, save, has: (name: string) => entries.has(name), prefer(names: string[]) { preferred = new Set(names); } };
}
