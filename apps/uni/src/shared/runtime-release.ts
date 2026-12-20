export interface Release {
  planetSchema?: string;
  releaseSequence?: number;
  releaseBase?: string;
}

export function validRelease({ planetSchema, releaseSequence: n, releaseBase }: Release) {
  if (planetSchema !== undefined && (planetSchema !== '1.2.0' || !n)) return false;
  if (n === undefined && releaseBase === undefined) return true;
  return typeof n === 'number' && Number.isSafeInteger(n) && n > 0 && releaseBase === `/data/releases/${n}`;
}

// 与导出器的图片引用规则一致。只改数据中的完整路径，固定界面素材继续走应用自己的映射。
const image = /^\/?(assets\/(?!moleres\/)(?:[\w-][\w.-]*\/)*[\w-][\w.-]*\.(?:png|jpe?g|webp|gif|avif))$/;
export const releaseImage = /^\/data\/images\/(?:standard|thumb|hd)\/[a-f0-9]\/[a-f0-9]{64}\.webp$|^\/data\/releases\/[1-9]\d*\/assets\/(?:[\w-][\w.-]*\/)*[\w-][\w.-]*\.(?:png|jpe?g|webp|gif|avif)$/;

// 原对象可能仍在等待微信写盘校验，不得修改它，也不能把版本前缀写进内容寻址缓存。
export function releaseImages<T>(data: T, base: string): T {
  function project(value: unknown): unknown {
    if (typeof value === 'string') {
      const match = image.exec(value);
      return match ? `${base}/${match[1]}` : value;
    }
    if (!value || typeof value !== 'object') return value;
    const source = value as Record<string, unknown>;
    let result: Record<string, unknown> | undefined;
    for (const key of Object.keys(source)) {
      const child = project(source[key]);
      if (child === source[key]) continue;
      result ??= Array.isArray(source) ? source.slice() as unknown as Record<string, unknown> : { ...source };
      result[key] = child;
    }
    return result ?? value;
  }
  return project(data) as T;
}
