export const catalogPageSize = 48;
export type CatalogKind = "furniture" | "appearance";
export type CatalogPage = number | "all";

const catalogNameCollator = new Intl.Collator("zh-CN");
export const compareCatalogNames = catalogNameCollator.compare;

export function catalogPageHref(kind: CatalogKind, page: CatalogPage) {
  if (page === 1) return `/${kind}/`;
  return `/${kind}/page/${page}/`;
}

export function catalogPagePaths(total: number) {
  const pages = Math.ceil(total / catalogPageSize);
  return ["all", ...Array.from({ length: Math.max(0, pages - 1) }, (_, index) => String(index + 2))]
    .map((page) => ({ params: { page }, props: { page: page === "all" ? page : Number(page) } }));
}

export function prepareCatalogSections<T extends { id: number }>(sections: ReadonlyArray<readonly [string, T[]]>, page: CatalogPage) {
  const first = page === "all" ? 0 : (page - 1) * catalogPageSize;
  const end = page === "all" ? Infinity : first + catalogPageSize;
  let start = 0;
  return Array.from(sections, ([name, items]) => {
    const offset = start;
    start += items.length;
    const firstInSection = Math.max(0, first - offset);
    const endInSection = Math.max(0, end - offset);
    const rows = items.toSorted((a, b) => a.id - b.id).slice(firstInSection, endInSection);
    return { name, rows, total: items.length };
  }).filter(({ rows }) => rows.length > 0);
}

export function catalogPageNumbers(page: number, total: number) {
  const start = Math.max(2, Math.min(page - 1, total - 3));
  const end = Math.min(total - 1, Math.max(page + 1, 4));
  const numbers = new Set([1, total]);
  for (let next = start; next <= end; next++) numbers.add(next);
  return [...numbers].sort((a, b) => a - b);
}
