import { FurnitureCatalogChanged, furnitureCardShardSize, type FurnitureSearchRow } from "../lib/furniture-search";

export interface FurnitureFilterSource {
  rows: FurnitureSearchRow[];
  paint: (indexes: number[], anchor?: string) => void;
}

export async function furnitureFilterSource(
  href: string, ids: string[], grid: HTMLElement, status: HTMLElement, retry: HTMLButtonElement,
): Promise<FurnitureFilterSource> {
  const indexUrl = new URL(href, location.href);
  const response = await fetch(indexUrl, { cache: "no-cache" });
  if (!response.ok) throw Error(`Furniture index response ${response.status}`);
  const rows: FurnitureSearchRow[] = await response.json();
  if (!Array.isArray(rows) || rows.length !== ids.length || rows.some((row, index) => {
    if (!Array.isArray(row) || String(row[0]) !== ids[index]) return true;
    const [, , , , , , , , , subcategory, color, material] = row;
    return [subcategory, color, material].some((value) => typeof value !== "string");
  })) {
    throw new FurnitureCatalogChanged("Furniture index does not match catalog");
  }

  const initial = new Map(Array.from(grid.querySelectorAll<HTMLElement>("[data-name][data-id]"),
    (card) => [card.dataset.id!, card.outerHTML]));
  const shards = new Map<number, string[]>();
  const template = document.createElement("template");
  let request: AbortController | undefined;

  async function fetchShard(shard: number, signal: AbortSignal, refresh: boolean) {
    const response = await fetch(new URL(`cards-${shard}.json`, indexUrl), { signal, cache: refresh ? "reload" : "no-cache" });
    if (!response.ok) throw Error(`Furniture cards response ${response.status}`);
    const html: string[] = await response.json();
    const expected = Math.min(furnitureCardShardSize, rows.length - shard * furnitureCardShardSize);
    if (!Array.isArray(html) || html.length !== expected || html.some((card) => typeof card !== "string")) {
      throw Error("Incomplete furniture card shard");
    }
    shards.set(shard, html);
  }

  function paint(indexes: number[], anchor?: string, refresh = false) {
    request?.abort();
    const controller = new AbortController();
    request = controller;
    // 初始化、锚点和重放的筛选点击可能在同一轮执行，只请求最终页。
    queueMicrotask(() => {
      if (!controller.signal.aborted) void loadPage(indexes, anchor, controller, refresh);
    });
  }

  async function loadPage(indexes: number[], anchor: string | undefined, controller: AbortController, refresh: boolean) {
    const { signal } = controller;
    const current = new Map(Array.from(grid.children, (card) => [(card as HTMLElement).dataset.id, card]));
    const shardFor = (index: number) => Math.floor(index / furnitureCardShardSize);
    const missing = new Set(indexes.filter((index) => !current.has(ids[index]) && !initial.has(ids[index])
      && !shards.has(shardFor(index))).map(shardFor));
    retry.hidden = true;
    if (missing.size) {
      status.textContent = "正在载入家具…";
      status.hidden = false;
      grid.setAttribute("aria-busy", "true");
    }

    try {
      if (missing.size) await Promise.all([...missing].map((shard) => fetchShard(shard, signal, refresh)));
      if (signal.aborted) return;
      const nodes = indexes.map((index) => {
        const id = ids[index];
        const existing = current.get(id);
        if (existing) return existing;
        const shard = shardFor(index);
        const html = initial.get(id) ?? shards.get(shard)?.[index % furnitureCardShardSize];
        if (html === undefined) throw Error("Missing furniture card");
        template.innerHTML = html;
        const card = template.content.querySelector<HTMLElement>("article[data-name]");
        if (card?.id !== `item-${id}` || card.dataset.id !== id) {
          shards.delete(shard);
          throw new FurnitureCatalogChanged("Furniture card does not match index");
        }
        return card;
      });
      if (nodes.length !== grid.children.length || nodes.some((card, index) => card !== grid.children[index])) {
        grid.replaceChildren(...nodes);
      }
      status.hidden = true;
      document.dispatchEvent(new Event("catalogpagechange"));
      if (anchor) requestAnimationFrame(() => {
        if (!signal.aborted) document.getElementById(anchor)?.scrollIntoView({ block: "center", behavior: "instant" });
      });
    } catch (error) {
      if (signal.aborted) return;
      controller.abort();
      const reloadPage = refresh && error instanceof FurnitureCatalogChanged;
      status.textContent = reloadPage ? "家具图鉴已更新，请重新载入页面。" : "家具载入失败，仍显示上次结果。";
      status.hidden = false;
      retry.textContent = reloadPage ? "重新载入页面" : "重试载入";
      retry.onclick = reloadPage ? () => location.reload() : () => paint(indexes, anchor, true);
      retry.hidden = false;
    } finally {
      if (request === controller) grid.removeAttribute("aria-busy");
    }
  }

  return { rows, paint };
}
