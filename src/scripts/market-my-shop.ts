import { shopPeriod } from "../../functions/_lib/period";
import { initPersonalMarket, personalShareRows } from "./market-personal";
import { MARKET_MISSING, el, type MarketCatalog, type ShopPost } from "./market-shared";

type CatalogItem = MarketCatalog["shop"]["items"][number];
export type ShopChipItem = Pick<CatalogItem, "itemId" | "name" | "icon" | "price">;
type SavedItem = ShopChipItem & { inside: boolean; updatedAt: number };

export function initMyShop(root: HTMLElement, now: () => number, productChip: (item: ShopChipItem) => HTMLElement) {
  const dialog = root.querySelector<HTMLDialogElement>("[data-my-shop-dialog]")!;
  const insideList = dialog.querySelector<HTMLElement>("[data-my-shop-inside]")!;
  const outsideList = dialog.querySelector<HTMLElement>("[data-my-shop-outside]")!;

  function showGroup(list: HTMLElement, items: SavedItem[], removeItem: (itemId: number) => void) {
    const chips = items.map((item) => {
      const chip = productChip({ ...item, price: null });
      const remove = el("button", "icon-btn market-my-shop-remove", "✕");
      remove.type = "button";
      remove.title = "从本地商品清单删除";
      remove.setAttribute("aria-label", `删除 ${item.name}`);
      remove.addEventListener("click", () => removeItem(item.itemId));
      chip.append(remove);
      return chip;
    });
    list.replaceChildren(...(chips.length ? chips : [el("span", "market-my-shop-empty", MARKET_MISSING)]));
  }

  const personal = initPersonalMarket<SavedItem>({
    dialog,
    button: root.querySelector<HTMLButtonElement>("[data-open-my-shop]")!,
    path: "/mutual/shop/",
    storageKey: "planet:market:shop:my-items",
    currentPeriod: () => shopPeriod(now()).period,
    renderItems(items, removeItem) {
      showGroup(outsideList, items.filter((item) => !item.inside), removeItem);
      showGroup(insideList, items.filter((item) => item.inside), removeItem);
    },
    shareLines(identity, items, url) {
      return [
        "我的商店现在有以下商品，欢迎光临~", identity,
        "外部商品：", ...personalShareRows(items.filter((item) => !item.inside).map(({ name }) => name)),
        "内部商品：", ...personalShareRows(items.filter((item) => item.inside).map(({ name }) => name)),
        `更多商品内容请访问 ${url} 查看`,
      ];
    },
  });

  return {
    syncPeriod: personal.syncPeriod,
    record(post: ShopPost, itemById: ReadonlyMap<number, CatalogItem>, submittedIds: ReadonlySet<number>) {
      // 服务端返回整个货架，只记录这次提交且仍在榜单上的商品。
      const items = post.items.flatMap(({ itemId, updatedAt, inside }) => {
        if (!submittedIds.has(itemId)) return [];
        const item = itemById.get(itemId);
        return item ? [{ itemId, name: item.name, price: item.price, icon: item.icon, updatedAt, inside: inside === true }] : [];
      });
      personal.record(post, items);
    },
  };
}
