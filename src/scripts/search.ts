import { all, el, button } from "./journal";
import { searchQuery } from "./search-query";
import type { SearchRow, SiteSearchIndex } from "../lib/site-search-index";

let index: Promise<SiteSearchIndex> | undefined;

function loadIndex() {
  return index ??= fetch("/data/search-index.json", { cache: "no-cache" }).then(async response => {
    if (!response.ok) throw Error("search-index");
    const data: SiteSearchIndex = await response.json();
    // 旧缓存将活动和已下线的票券合并在同一组，只保留活动锚点和活动标题。
    data.rows = data.rows.filter(([, , href]) => !href.startsWith("/#home-"));
    for (const [group, , href] of data.rows) if (href.startsWith("/#")) data.groups[group] = "活动";
    return data;
  }).catch(error => {
    index = undefined;
    throw error;
  });
}

export function search(root: HTMLElement, initialQuery = "") {
  const searchForm = el("form");
  searchForm.className = "panel-search-box";
  searchForm.setAttribute("role", "search");
  const input = el("input");
  input.type = "search";
  input.enterKeyHint = "search";
  input.className = "input-box";
  input.placeholder = "搜索名称、ID 或拼音首字母…";
  input.setAttribute("aria-label", "搜索关键词");
  input.value = initialQuery;
  const submit = el("button", "搜索");
  submit.type = "submit";
  submit.className = "btn btn-primary btn-sm search-submit";
  searchForm.append(input, submit);

  const results = el("div");
  results.className = "journal-results";
  root.replaceChildren(searchForm, results);
  input.focus();
  if (initialQuery) input.select();

  let loaded: SiteSearchIndex | undefined;
  let loading = false;
  let failed = false;
  let limit = 12;
  let query = initialQuery;

  async function load() {
    loading = true;
    try {
      loaded = await loadIndex();
    } catch {
      failed = true;
    } finally {
      loading = false;
    }
    if (searchForm.parentElement === root) render();
  }

  function render() {
    const { text: q, rank } = searchQuery(query);
    results.replaceChildren();
    if (!q) {
      const hint = el("div");
      hint.className = "search-empty-hint";
      hint.innerHTML =
        "输入关键词即可跨全站检索，例如：<strong>三色锦鲤</strong>、<strong>ssjl</strong>、<strong>41001</strong>";
      results.append(hint);
      return;
    }
    if (!loaded) {
      const hint = el("div", failed ? "图鉴加载失败，请稍后重试" : "正在加载全站搜索索引…");
      hint.className = "search-empty-hint";
      results.append(hint);
      if (failed) {
        const retry = button("重试", () => {
          failed = false;
          render();
        });
        retry.className = "btn btn-primary btn-sm";
        results.append(retry);
      } else if (!loading) {
        void load();
      }
      return;
    }
    const groups = new Map<number, { result: SearchRow; score: number }[]>();
    for (const result of loaded.rows) {
      const [group, name, , text, ids] = result;
      const score = rank(name, text, ids);
      if (score < 0) continue;
      if (!groups.has(group)) groups.set(group, []);
      groups.get(group)!.push({ result, score });
    }
    const rankedGroups = [...groups];
    for (const [, matches] of rankedGroups) matches.sort((a, b) => b.score - a.score);
    rankedGroups.sort(([, a], [, b]) => b[0].score - a[0].score);

    let more = false;
    for (const [groupIndex, matches] of rankedGroups) {
      const group = loaded.groups[groupIndex];
      const heading = el("h3", `${group} · ${matches.length}`);
      heading.className = "search-group-title";
      results.append(heading);
      matches.slice(0, limit).forEach(({ result: [, name, href] }) => {
        const link = el("a");
        link.href = href;
        link.className = "search-item";
        const nameSpan = el("strong", name);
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

  searchForm.addEventListener("submit", (event) => {
    event.preventDefault();
    query = input.value;
    failed = false;
    limit = 12;
    render();
  });
  root.onkeydown = (e) => {
    if (e.isComposing) return;
    const links = all<HTMLAnchorElement>("a", results);
    if (!links.length) return;
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    const i = links.indexOf(document.activeElement as HTMLAnchorElement);
    const next = e.key === "ArrowDown" ? i + 1 : i <= 0 ? links.length - 1 : i - 1;
    links[next % links.length].focus();
  };

  render();
}
