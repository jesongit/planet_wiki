export const releaseImage = /^\/data\/images\/(?:standard|thumb|hd)\/[a-f0-9]\/[a-f0-9]{64}\.webp$|^\/data\/releases\/[1-9]\d*\/assets\/(?:[\w-][\w.-]*\/)*[\w-][\w.-]*\.(?:png|jpe?g|webp|gif|avif)$/;

// 资料图片已有完整的站内路径，只有静态素材需要补齐 /assets/。
export function iconPath(path: string) {
  return releaseImage.test(path) ? path : "/assets/" + path.replace(/^\/?(?:assets\/)?/, "");
}
