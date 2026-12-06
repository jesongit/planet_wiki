export function catalogSearchHref(path: string, query: string) {
  return `${path}?${new URLSearchParams({ q: query }).toString()}`;
}

export function catalogSearchQuery(search: string) {
  return new URLSearchParams(search).get("q")?.trim() || "";
}
