export const catalogPageSize = 48;
export type CatalogKind = "furniture" | "appearance" | "shop" | "creatures";
export type CatalogPage = number | "all";

// 微信部分 JS 运行环境缺少 Intl，共享模块必须能在页面注册前加载。
export const compareCatalogNames = typeof Intl !== "undefined" && typeof Intl.Collator === "function"
  ? new Intl.Collator("zh-CN").compare
  : (a: string, b: string) => a.localeCompare(b);

export function catalogPageHref(kind: CatalogKind, page: CatalogPage) {
  if (page === 1) return `/${kind}/`;
  return `/${kind}/page/${page}/`;
}

export function catalogPagePaths(total: number) {
  const pages = Math.ceil(total / catalogPageSize);
  return ["all", ...Array.from({ length: Math.max(0, pages - 1) }, (_, index) => String(index + 2))]
    .map((page) => ({ params: { page }, props: { page: page === "all" ? page : Number(page) } }));
}

export function catalogPageRows<T>(rows: T[], page: CatalogPage) {
  if (page === "all") return rows;
  const first = (page - 1) * catalogPageSize;
  return rows.slice(first, first + catalogPageSize);
}

export function catalogPageNumbers(page: number, total: number) {
  const start = Math.max(2, Math.min(page - 1, total - 3));
  const end = Math.min(total - 1, Math.max(page + 1, 4));
  const numbers = new Set([1, total]);
  for (let next = start; next <= end; next++) numbers.add(next);
  return [...numbers].sort((a, b) => a - b);
}
