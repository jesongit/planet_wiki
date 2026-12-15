import { fieldGuides } from './field-guides';
import { catalogSearchHref } from "./catalog-search";
import { neighborGiftTags } from "./neighbor-gift-tags";
import { neighborEncounters } from "./neighbor-encounters";
import { starseaIslandHref } from "./starsea-travel";
import { supplementalAlias, supplementalCatalogs, supplementalEntryId } from "./supplemental-catalogs";
import { load } from "./wiki";
import { lookupItem } from "../pages/shop/_items";

export type SearchRow = [group: number, name: string, href: string, text: string, ids: string];
export interface SiteSearchIndex {
  groups: string[];
  rows: SearchRow[];
}

// 保留字段顺序和空格，查询可以跨相邻字段匹配。
function words(value: unknown): string {
  if (typeof value === "string") return /^(assets\/|https?:\/\/)/.test(value) ? "" : value;
  return value && typeof value === "object"
    ? Object.entries(value).filter(([key]) => !/^(?:id|.*Id|.*Ids)$/.test(key)).map(([, child]) => words(child)).filter(Boolean).join(" ")
    : "";
}

export function buildSiteSearchIndex(): SiteSearchIndex {
  const groups = new Map<string, number>();
  const rows: SearchRow[] = [];
  function add(group: string, name: string, href: string, data: unknown, ...ids: (string | number | null | undefined)[]) {
    let groupIndex = groups.get(group);
    if (groupIndex === undefined) {
      groupIndex = groups.size;
      groups.set(group, groupIndex);
    }
    rows.push([groupIndex, name, href, words(data).toLowerCase(), ids.join(" ")]);
  }
  add('攻略', '玩法指南', '/guides/', '玩法指南');
  for (const { slug, title, entryHref, group, summary, aliases } of fieldGuides) {
    if (slug !== 'codes') add('攻略', title, entryHref, [title, group, summary, aliases]);
  }
  for (const { kind, title } of supplementalCatalogs) {
    if (kind === 'entertainment') add('图鉴', title, `/${kind}/`, title);
    for (const entry of load(kind)) {
      add(title, entry.name, `/${kind}/#${supplementalEntryId(entry.id)}`,
        [entry, supplementalAlias(kind, entry.id, entry.name)], entry.id, entry.itemId);
    }
  }
  const creatureDisplayNumbers = new Map(load("codex").flatMap(({ id, creatureDisplayNumber }) =>
    creatureDisplayNumber ? [[id, creatureDisplayNumber.number] as const] : [],
  ));
  load("creatures").forEach((r) => add("动物图鉴", r.name, "/creatures/" + r.id + "/", r, r.id, creatureDisplayNumbers.get(r.id)));
  load("cooking").forEach((r) => add("烹饪菜谱", r.name, `/cooking/#recipe-${r.id}`, r, r.id, r.productId));
  load("other-food-stamina").forEach(({ id, name }) => add("其他食物恢复力气", name, "/cooking/#food-" + id, name, id));
  const furniture = load("furniture");
  for (const [catalog, group, path] of [
    [furniture, "家具与套组", "/furniture/"],
    [load("appearance"), "外观与套组", "/appearance/"],
  ] as const) {
    catalog.items.forEach((r) => add(group, r.name, catalogSearchHref(path, r.name), r, r.id));
    catalog.sets.forEach((r) => add(group, r.name, path + "sets/" + r.id + "/", r, r.id));
  }
  furniture.items.forEach(({ cardId, cardName, cardSource, name }) => {
    if (cardId != null && cardName) add("创想卡", cardName, `/design-cards/#design-card-${cardId}`, [name, cardSource], cardId);
  });
  const bazaar = load("bazaar-shop");
  bazaar.forEach((r) => add("街市商店", r.name, `/bazaar-shop/#bazaar-${r.id}`, r, r.id, r.offerId));
  const bazaarActionIds = new Set(bazaar.filter(({ action }) => action).map(({ id }) => id));
  load("actions").forEach((r) => add("动作", r.name, `/actions/#action-${r.id}`, [r, bazaarActionIds.has(r.id) ? "街市商店兑换" : ""], r.id));
  const plants = load("gardening");
  plants.crops.forEach((r) => {
    add("种田 · 农作物", r.seedName, catalogSearchHref("/gardening/crops/", String(r.seedId)), r, r.seedId, ...r.stageIds);
    r.variants.forEach((v) => {
      const name = v.fruitName || v.plantName;
      add("种田 · 农作物", name, catalogSearchHref("/gardening/crops/", name), v, v.plantId, v.fruitId);
    });
  });
  plants.flowers.forEach((r) => add("养花", r.plantName, catalogSearchHref("/gardening/flowers/", r.plantName), r, r.plantId, r.budId, r.materialId));
  plants.gathering.forEach((r) => add("野外采集", r.name, catalogSearchHref("/gathering/", r.name), r, r.id));
  plants.chains.forEach((r) => add("种田 · 生长链", r.seedName, catalogSearchHref("/gardening/chains/", r.seedName), r, ...r.stages.map(({ id }) => id), r.flowerMaterialId));
  load("neighbors").forEach((r) => {
    add("友邻档案", r.name, `/neighbors/${r.npcId}/`, [r, neighborGiftTags[r.npcId], neighborEncounters[r.npcId]?.area], r.npcId);
  });
  const events = load("events");
  events.activities.forEach((r) => add("活动", r.title, "/#" + r.id, r, r.id));
  load("achievements").forEach((r) => add("成就与星海奇季", r.name, "/achievements/#achievement-" + r.id, r, r.id));
  const season = (name: string, anchor: string, data: unknown, ...ids: (string | number)[]) =>
    add("成就与星海奇季", name, "/world/" + anchor, data, ...ids);
  const world = load("world");
  season(world.season.name, "", world.season);
  world.season.chapters.forEach((r) => season(r.title, "#chapter-" + r.id, r, r.id));
  const resourcesByIsland = new Map(load("starsea-travel").map((island) => [island.id, island]));
  world.islands.forEach((r) => add("星海旅行", r.name, starseaIslandHref(r.id), [r.region, r.theme, r.nameEn, resourcesByIsland.get(r.id)], r.id));
  world.activities.forEach((r) => season(r.name, "#activity-" + r.id, r, r.id));
  world.tvShopping.forEach(s => {
    s.items.forEach(item => add("络米购物", item.name, "/loomix-shopping/#" + item.anchor, [s.channel, item], item.id));
  });
  load("shop").rows.forEach(({ rowId, itemId }) => {
    const name = lookupItem(itemId)?.name;
    if (name) add("格连商店", name, catalogSearchHref("/shop/", name), name, itemId, rowId);
  });
  return { groups: [...groups.keys()], rows };
}
