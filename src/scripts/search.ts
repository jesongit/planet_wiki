import { all, dataset, el, button } from "./journal";

interface Result {
  group: string;
  name: string;
  href: string;
  text: string;
}

function words(value: unknown): string {
  if (typeof value === "string") return /^(assets\/|https?:\/\/)/.test(value) ? "" : value;
  return value && typeof value === "object"
    ? Object.values(value).map(words).filter(Boolean).join(" ")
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
    guides,
    events,
    world,
    achievements,
    additions,
  ] = await Promise.all([
    dataset("creatures"),
    dataset("cooking"),
    dataset("furniture"),
    dataset("appearance"),
    dataset("gardening"),
    dataset("neighbors"),
    dataset("guides"),
    dataset("events"),
    dataset("world"),
    dataset("achievements"),
    fetch("/data/search-additions.json").then(response => {
      if (!response.ok) throw Error("search-additions");
      return response.json() as Promise<{
        quests: { id: number; title: string }[];
        notes: { id: string; topic: string; statement: string }[];
        shop: { rowId: number; itemId: number; name?: string }[];
      }>;
    }),
  ]);
  const rows: Result[] = [];
  function add(group: string, name: string, href: string, data: unknown) {
    rows.push({ group, name, href, text: words(data).toLowerCase() });
  }
  animals.forEach((r) => add("动物图鉴", r.name, "/creatures/" + r.id + "/", r));
  recipes.forEach((r) => add("烹饪菜谱", r.name, "/cooking/" + r.id + "/", r));
  for (const [catalog, group, path] of [
    [furniture, "家具与套组", "/furniture/"],
    [appearance, "外观与套组", "/appearance/"],
  ] as const) {
    catalog.items.forEach((r) => add(group, r.name, path + "#item-" + r.id, r));
    catalog.sets.forEach((r) => add(group, r.name, path + "sets/" + r.id + "/", r));
  }
  plants.crops.forEach((r) => {
    add("种田 · 农作物", r.seedName, "/gardening/crops/#crop-" + r.seedId, r);
    r.variants.forEach((v) =>
      add("种田 · 农作物", v.fruitName || v.plantName, "/gardening/crops/#entry-crop-variants-" + v.plantId, v),
    );
  });
  plants.flowers
    .filter((r) => Boolean(r.source?.trim()))
    .forEach((r) => add("养花", r.plantName, "/gardening/flowers/#flower-" + r.plantId, r));
  plants.gathering.forEach((r) => add("野外采集", r.name, "/gathering/#gather-" + r.id, r));
  plants.chains.forEach((r) => add("种田 · 生长链", r.seedName, "/gardening/chains/#chain-" + r.seedId, r));
  plants.tips.forEach(t => {
    if ("template" in t && t.template === true) return;
    add("培育提示", t.text, "/guides/#tips-" + encodeURIComponent(t.topic), t.topic);
  });
  neighbors.forEach((r) => add("友邻档案", r.name, "/neighbors/" + r.npcId + "/", r));
  guides.forEach((r) => add("生活指南", r.question, "/guides/" + r.slug + "/", r));
  events.codes.forEach((r) => add("兑换码与活动", r.code, "/#home-code-" + r.id, r));
  events.activities.forEach((r) => add("兑换码与活动", r.title, "/#" + r.id, r));
  events.milestones.forEach((r) => add("兑换码与活动", r.title, "/#" + r.id, r));
  achievements.forEach((r) => add("成就与星海奇季", r.name, "/achievements/#achievement-" + r.id, r));
  const season = (name: string, anchor: string, data: unknown) =>
    add("成就与星海奇季", name, "/world/" + anchor, data);
  season(world.season.name, "", world.season);
  world.season.chapters.forEach((r) => season(r.title, "#chapter-" + r.id, r));
  world.islands.forEach((r) => season(r.name, "#island-" + r.id, r));
  world.activities.forEach((r) => season(r.name, "#activity-" + r.id, r));
  world.tvShopping.forEach(s => {
    s.items.forEach(item => season(item.name, "#" + item.anchor, [s.channel, item]));
  });
  additions.quests.forEach(r => add("任务章节", r.title, "/quests/" + r.id + "/", String(r.id)));
  additions.notes.forEach(r => add("机制速查", r.statement || r.topic, "/guides/notes/#" + r.id, r.topic));
  additions.shop.forEach(r => add("格连商店", r.name || "#" + r.itemId, "/shop/#" + r.rowId, String(r.itemId)));
  return rows;
}

let index: Promise<Result[]> | undefined;

export function search(root: HTMLElement, initialQuery = "") {
  const inputWrap = el("div");
  inputWrap.className = "panel-search-box";
  const input = el("input");
  input.type = "search";
  input.className = "input-box";
  input.placeholder = "输入名称、材料、来源、兑换码或问答正文...";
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
    const q = input.value.trim().toLowerCase();
    results.replaceChildren();
    if (!q) {
      const hint = el("div");
      hint.className = "search-empty-hint";
      hint.innerHTML =
        "输入关键词即可跨全站检索，例如：<strong>三色锦鲤</strong>、<strong>花果茶</strong>、<strong>云果</strong>、<strong>麦田拾穗</strong>、<strong>XBGD1204</strong>";
      results.append(hint);
      return;
    }
    const groups = new Map<string, Result[]>();
    for (const r of rows) {
      if (!r.name.toLowerCase().includes(q) && !r.text.includes(q)) continue;
      if (!groups.has(r.group)) groups.set(r.group, []);
      groups.get(r.group)!.push(r);
    }
    let more = false;
    for (const [group, matches] of groups) {
      const heading = el("h3", `${group} · ${matches.length}`);
      heading.className = "search-group-title";
      results.append(heading);
      matches.sort(
        (a, b) => Number(b.name.toLowerCase().includes(q)) - Number(a.name.toLowerCase().includes(q)),
      );
      matches.slice(0, limit).forEach((r) => {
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
