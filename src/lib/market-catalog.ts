import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { cropQuality, type IconTier } from "@/lib/catalog-quality";
import { load } from "@/lib/wiki";
import { lookupItem } from "@/pages/shop/_items";
import { PERSONAL_SHOP_SHELF } from "../../functions/_lib/catalog";

/**
 * 互助频道（今日菜价 / 格连商店）的构建期词表。
 * 规格见 docs/mutual-market-plan.md §2：字段名是前端与 Cloudflare Function 共同的契约，不要随意改动。
 * 由 src/pages/data/market/catalog.json.ts 输出为 /data/market/catalog.json。
 */
export interface MarketCatalog {
  version: 1;
  crops: {
    // 星系分组：只有数据里确有可靠的星系归属且 ≥ 2 个星系时才输出；否则为空数组，前端据此不显示「选星系」步骤
    galaxies: { id: string; name: string }[];
    crops: {
      cropId: number; // 作物 ID = 种子 ID（seedId），菜价条目的键；不关联变体
      name: string; // 作物名，如「小麦」（取 seedName 去掉「种子」）
      icon: string | null; // 普通作物产物图标
      iconTier?: IconTier;
      galaxyId: string | null;
      // 价格区间（来自原始表槽 151 的普通档变体；见规格「作物价格区间」）。取不到区间的作物不进目录，故非空
      priceMin: number;
      priceMax: number;
    }[];
    // 全局兜底区间：作物自身 priceMin/priceMax 为 null 时使用
    priceMin: 1;
    priceMax: 99;
  };
  shop: {
    // 一件物品一条；同名多行取最低非零价；去重键为 itemId
    items: { itemId: number; name: string; icon: string | null; qualityRank?: number; price: number | null; tabs: string[] }[];
  };
}

/**
 * 星系调查结论（2026-12-06）：现有数据里没有「作物 → 星系」的归属，因此 galaxies 输出空数组、galaxyId 全为 null。
 * 查过的表（data_src/专题查询.sqlite 及对应 CSV / JSONL）：
 * - items_item-index：17 个种子 ID（30212、30213、30259、120006…120206）的「字段6/7原始标签」只有
 *   「作物种子袋 / 种子袋」，「其它原始标签」只有 {"20": "种子袋_作物种子"}，没有任何星系字段。
 * - items_tag-counts：只是「字段6原文 → 编号数」的计数，无星系维度。
 * - items_metadata-labels：仅有一条编辑器标签「Galaxy/根据galaxy基于NPC房屋创建作物和果实」，
 *   说明游戏逻辑里作物可按 galaxy 生成，但它只是元数据标签，不含任何作物配置与星系的对应关系。
 * - items_config-types：存在 BGalaxyInfoCfg / BStellarSeaGalaxyCfg / BEcologyGalaxyPoolCfg 三个配置表名，
 *   但本地没有导出它们的内容（library 里未解析出作物相关行）。
 * - relations_生物图鉴正式地区 / ecology_habitats / relations_符号文本键匹配：星系字段（Codex_Galaxy_Hexia、
 *   Codex_Galaxy_Starsea_Hexia「禾夏H83区星屿特产」、Codex_Galaxy_All）只出现在「生物图鉴」的鱼/虫地区里，
 *   记录的是生物而非作物。
 * - topics_星海岛屿：星屿 → 星系（目前只见到「禾夏」）及玩法类别，没有作物/种子列。
 * - topics_商店商品配置 / sources_商店商品：商品配置只有分组、字段10、售卖条件；「禾夏」只出现在
 *   「禾夏花树种子」（50359，景观树，不是作物）这类商品名里。
 * - gardening_作物种植周期、gardening_果株收获与变异、relations_作物市场常数：作物表与市场常数
 *   （每日 12:00/20:00 换价等）均无星系列。
 * - 全文检索「星系 / 禾夏 / 沐雪 / H83 / Galaxy」的其余命中都是菜名（禾夏米麦奶）、套装（禾夏特色）、
 *   信件、奖池、NPC 服饰等与作物归属无关的内容；data_src/icons/icons.jsonl 没有 Galaxy 相关路径。
 * 因此无法把 17 种作物分别归到某个星系，按规格输出空数组。
 * 价格区间补充：槽 151 共 121 行，大蒜 / 火龙果 / 蓝莓（seedId 120164 / 120178 / 120206）的 27 个果实 ID
 * 一行都没有（121045–121056 这段果王编号在表里整段缺失），推测是该客户端版本尚未配置这三种作物的价格，
 * 因此它们不进目录。百香果（30259）只有 4 个果王变体在表里（225–1080），普通档 30260–30264 不在，也不进目录。
 * 目录最终为 13 种作物。
 * 另：数据里也没有任何「作物 → 星屿/岛屿」的对应，种子图标与来源（格连商店购买 / 星屿探索 / 完成友邻事件）均不带星系。
 */

let catalogVersion: string | undefined;

export function marketCatalogVersion() {
  return catalogVersion ??= createHash("sha256").update(JSON.stringify(buildMarketCatalog())).digest("hex").slice(0, 16);
}

export function buildMarketCatalog(): MarketCatalog {
  const garden = load("gardening");
  // 价格区间：scripts/derive_crop_prices.py 从 data_src/raw/ed-151.jsonl.gz 生成的 crop-prices.json，取「普通档」变体的
  // 字段 1 / 2（用户已在游戏内比对确认菜市收购价对应普通档）。它随仓库提交，构建不依赖 data_src。
  const cropPrices = JSON.parse(
    readFileSync(join(process.cwd(), "public", "data", "market", "crop-prices.json"), "utf8"),
  ) as {
    crops: Record<string, { priceMin: number; priceMax: number }>;
  };
  // 保留作物 ID 与目录顺序，图标取普通形态、普通品质的产物。
  // 取不到普通档区间的作物（百香果、大蒜、火龙果、蓝莓）不进目录：不可选，服务端也会拒绝其 cropId。
  const crops = garden.crops.flatMap((crop) => {
    const price = cropPrices.crops[String(crop.seedId)];
    if (!price) return [];
    const variant = crop.variants.find(({ formCode, rankCode }) => formCode === "normal" && rankCode === "normal");
    return [{
      cropId: crop.seedId,
      name: crop.seedName.replace(/种子$/, ""),
      icon: variant?.icon ?? null,
      iconTier: variant && cropQuality(variant)?.tier,
      galaxyId: null,
      priceMin: price.priceMin,
      priceMax: price.priceMax,
    }];
  });

  const shop = load("shop");
  const tabTitle = new Map<number, string>(shop.tabs.map((tab) => [tab.id, tab.title]));
  const tabOrder = new Map(shop.tabs.map((tab, index) => [tab.id, index]));
  const groupTab = new Map<number, number>(shop.groups.map((group) => [group.id, group.tabId]));

  const items = new Map<number, Omit<MarketCatalog["shop"]["items"][number], "tabs"> & { tabIds: Set<number> }>();
  for (const row of shop.rows) {
    const item = lookupItem(row.itemId);
    if (!item) continue;
    const tabId = groupTab.get(row.groupId);
    const title = tabId === undefined ? undefined : tabTitle.get(tabId);
    const price = title !== PERSONAL_SHOP_SHELF && Number(row.rawField10) > 0 ? Number(row.rawField10) : null;
    const entry = items.get(row.itemId) ?? {
      itemId: row.itemId,
      name: item.name,
      icon: item.icon ?? null,
      qualityRank: item.decor?.qualityRank,
      price: null,
      tabIds: new Set<number>(),
    };
    if (price != null) entry.price = entry.price == null ? price : Math.min(entry.price, price);
    if (tabId != null && tabTitle.has(tabId)) entry.tabIds.add(tabId);
    items.set(row.itemId, entry);
  }

  const shopItems = [...items.values()]
    .map((entry) => ({
      itemId: entry.itemId,
      name: entry.name,
      icon: entry.icon,
      qualityRank: entry.qualityRank,
      price: entry.price,
      // 按 shop.tabs 的顺序输出货架标题
      tabs: [...entry.tabIds]
        .sort((a, b) => (tabOrder.get(a) ?? 0) - (tabOrder.get(b) ?? 0))
        .map((id) => tabTitle.get(id)!),
    }))
    .sort((a, b) => a.itemId - b.itemId);

  return {
    version: 1,
    crops: { galaxies: [], crops, priceMin: 1, priceMax: 99 },
    shop: { items: shopItems },
  };
}
