import { DATA_BASE } from "../config/env";

export async function fetchJson<T>(path: string): Promise<T> {
  const url = DATA_BASE + path;
  // #ifdef H5
  const response = await fetch(url);
  if (!response.ok) throw new Error(`HTTP ${response.status} · ${path}`);
  return response.json() as Promise<T>;
  // #endif
  // #ifndef H5
  return new Promise<T>((resolve, reject) => {
    uni.request({
      url,
      success({ statusCode, data }) {
        if (statusCode >= 200 && statusCode < 300) resolve(data as T);
        else reject(new Error(`HTTP ${statusCode} · ${path}`));
      },
      fail: reject,
    });
  });
  // #endif
}

