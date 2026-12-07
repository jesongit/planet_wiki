import { all, dataset, el, button } from "./journal";
import { searchQuery } from "./search-query";
import { catalogSearchHref } from "../lib/catalog-search";
import { neighborGiftTags } from "../lib/neighbor-gift-tags";
import { neighborEncounters } from "../lib/neighbor-encounters";
import { starseaIslandHref } from "../lib/starsea-travel";
import { supplementalCatalogs, supplementalEntryId } from "../lib/supplemental-catalogs";

interface Result {
  group: string;
  name: string;
  href: string;
  text: string;
  ids: string;
}

function words(value: unknown): string {
  if (typeof value === "string") return /^(assets\/|https?:\/\/)/.test(value) ? "" : value;
  return value && typeof value === "object"
    ? Object.entries(value).filter(([key]) => !/^(?:id|.*Id|.*Ids)$/.test(key)).map(([, child]) => words(child)).filter(Boolean).join(" ")
    : "";
}

async function build() {
  const [
    animals,
    recipes,
    furniture,
    appearance,
    plants,
    neighbors,
    events,
    world,
    islandResources,
    achievements,
    bazaar,
    actions,
    additions,
    supplemental,
  ] = await Promise.all([
    dataset("creatures"),
    dataset("cooking"),
    dataset("furniture"),
    dataset("appearance"),
    dataset("gardening"),
    dataset("neighbors"),
    dataset("events"),
    dataset("world"),
    dataset("starsea-travel"),
    dataset("achievements"),
    dataset("bazaar-shop"),
    dataset("actions"),
    fetch("/data/search-additions.json").then(response => {
      if (!response.ok) throw Error("search-additions");
      return response.json() as Promise<{
        creatureDisplayNumbers?: Record<number, number>;
        otherFoods?: { id: number; name: string }[];
        shop: { rowId: number; itemId: number; name?: string }[];
      }>;
    }),
    Promise.all(supplementalCatalogs.map(async ({ kind, title }) => ({ kind, title, entries: await dataset(kind) }))),
  ]);
  const rows: Result[] = [];
  function add(group: string, name: string, href: string, data: unknown, ...ids: (string | number | null | undefined)[]) {
    rows.push({ group, name, href, text: words(data).toLowerCase(), ids: ids.join(" ") });
  }
  for (const { kind, title, entries } of supplemental) {
    for (const entry of entries) {
      add(title, entry.name, `/${kind}/#${supplementalEntryId(entry.id)}`, entry, entry.id, entry.itemId);
    }
  }
  animals.forEach((r) => add("动物图鉴", r.name, "/creatures/" + r.id + "/", r, r.id, additions.creatureDisplayNumbers?.[r.id]));
  recipes.forEach((r) => add("烹饪菜谱", r.name, "/cooking/" + r.id + "/", r, r.id, r.productId));
  additions.otherFoods?.forEach((r) => add("其他食物恢复力气", r.name, "/cooking/#food-" + r.id, r, r.id));
  for (const [catalog, group, path] of [
    [furniture, "家具与套组", "/furniture/"],
    [appearance, "外观与套组", "/appearance/"],
  ] as const) {
    catalog.items.forEach((r) => add(group, r.name, catalogSearchHref(path, r.name), r, r.id));
    catalog.sets.forEach((r) => add(group, r.name, path + "sets/" + r.id + "/", r, r.id));
  }
  furniture.items.forEach(({ cardId, cardName, cardSource, name }) => {
    if (cardId != null && cardName) add("创想卡", cardName, `/design-cards/#design-card-${cardId}`, [name, cardSource], cardId);
  });
  bazaar.forEach((r) => add("街市商店", r.name, `/bazaar-shop/#bazaar-${r.id}`, r, r.id, r.offerId));
  const bazaarActionIds = new Set(bazaar.filter(({ action }) => action).map(({ id }) => id));
  actions.forEach((r) => add("动作", r.name, `/actions/#action-${r.id}`, [r, bazaarActionIds.has(r.id) ? "街市商店兑换" : ""], r.id));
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
  neighbors.forEach((r) => {
    add("友邻档案", r.name, `/neighbors/${r.npcId}/`, [r, neighborGiftTags[r.npcId], neighborEncounters[r.npcId]?.area], r.npcId);
  });
  events.codes.forEach((r) => add("兑换码与活动", r.code, "/#home-code-" + r.id, r, r.id));
  events.activities.forEach((r) => add("兑换码与活动", r.title, "/#" + r.id, r, r.id));
  events.milestones.forEach((r) => add("兑换码与活动", r.title, "/#" + r.id, r, r.id));
  achievements.forEach((r) => add("成就与星海奇季", r.name, "/achievements/#achievement-" + r.id, r, r.id));
  const season = (name: string, anchor: string, data: unknown, ...ids: (string | number)[]) =>
    add("成就与星海奇季", name, "/world/" + anchor, data, ...ids);
  season(world.season.name, "", world.season);
  world.season.chapters.forEach((r) => season(r.title, "#chapter-" + r.id, r, r.id));
  const resourcesByIsland = new Map(islandResources.map((island) => [island.id, island]));
  world.islands.forEach((r) => add("星海旅行", r.name, starseaIslandHref(r.id), [r.region, r.theme, r.nameEn, resourcesByIsland.get(r.id)], r.id));
  world.activities.forEach((r) => season(r.name, "#activity-" + r.id, r, r.id));
  world.tvShopping.forEach(s => {
    s.items.forEach(item => add("络米购物", item.name, "/loomix-shopping/#" + item.anchor, [s.channel, item], item.id));
  });
  additions.shop.forEach(r => add("格连商店", r.name || "#" + r.itemId, r.name ? catalogSearchHref("/shop/", r.name) : "/shop/#" + r.rowId, r, r.itemId, r.rowId));
  return rows;
}

let index: Promise<Result[]> | undefined;

export function search(root: HTMLElement, initialQuery = "") {
  const inputWrap = el("div");
  inputWrap.className = "panel-search-box";
  const input = el("input");
  input.type = "search";
  input.className = "input-box";
  input.placeholder = "搜索名称、ID、拼音首字母或兑换码…";
  input.setAttribute("aria-label", "搜索关键词");
  input.value = initialQuery;
  inputWrap.append(input);

  const results = el("div");
  results.className = "journal-results";
  const loading = el("div", "正在建立全站搜索索引…");
  loading.className = "search-empty-hint";
  results.append(loading);

  root.replaceChildren(inputWrap, results);
  input.focus();
  if (initialQuery) input.select();

  let rows: Result[] | undefined;
  let limit = 12;

  function render() {
    if (!rows) return;
    const { text: q, rank } = searchQuery(input.value);
    results.replaceChildren();
    if (!q) {
      const hint = el("div");
      hint.className = "search-empty-hint";
      hint.innerHTML =
        "输入关键词即可跨全站检索，例如：<strong>三色锦鲤</strong>、<strong>ssjl</strong>、<strong>41001</strong>、<strong>XBGD1204</strong>";
      results.append(hint);
      return;
    }
    const groups = new Map<string, { result: Result; score: number }[]>();
    for (const result of rows) {
      const score = rank(result.name, result.text, result.ids);
      if (score < 0) continue;
      if (!groups.has(result.group)) groups.set(result.group, []);
      groups.get(result.group)!.push({ result, score });
    }
    const rankedGroups = [...groups];
    for (const [, matches] of rankedGroups) matches.sort((a, b) => b.score - a.score);
    rankedGroups.sort(([, a], [, b]) => b[0].score - a[0].score);

    let more = false;
    for (const [group, matches] of rankedGroups) {
      const heading = el("h3", `${group} · ${matches.length}`);
      heading.className = "search-group-title";
      results.append(heading);
      matches.slice(0, limit).forEach(({ result: r }) => {
        const link = el("a");
        link.href = r.href;
        link.className = "search-item";
        const nameSpan = el("strong", r.name);
        const badge = el("span", group);
        badge.className = "tag tag-xs";
        link.append(nameSpan, badge);
        results.append(link);
      });
      more ||= matches.length > limit;
    }
    if (!groups.size) {
      const empty = el("div", "没有找到匹配条目，换个关键词试试吧");
      empty.className = "search-empty-hint";
      results.append(empty);
    }
    if (more) {
      const moreBtn = button("显示更多结果", () => {
        limit += 30;
        render();
      });
      moreBtn.className = "btn btn-secondary btn-sm";
      moreBtn.style.marginTop = "10px";
      results.append(moreBtn);
    }
  }

  input.oninput = () => {
    limit = 12;
    render();
  };
  root.onkeydown = (e) => {
    if (e.isComposing) return;
    const links = all<HTMLAnchorElement>("a", results);
    if (!links.length) return;
    if (e.key === "Enter" && e.target === input) {
      e.preventDefault();
      links[0].click();
    }
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    const i = links.indexOf(document.activeElement as HTMLAnchorElement);
    const next = e.key === "ArrowDown" ? i + 1 : i <= 0 ? links.length - 1 : i - 1;
    links[next % links.length].focus();
  };

  index ??= build().catch((error) => {
    index = undefined;
    throw error;
  });
  index
    .then((data) => {
      rows = data;
      render();
    })
    .catch(() => {
      const err = el("div", "图鉴加载失败，请稍后重试");
      err.className = "search-empty-hint";
      const retry = button("重试", () => search(root, input.value));
      retry.className = "btn btn-primary btn-sm";
      results.replaceChildren(err, retry);
    });
}
