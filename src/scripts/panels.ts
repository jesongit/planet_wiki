import { state, labels, button, el, copy, dataset, collected, restore, save, toast } from "./journal";

function controls(...buttons: HTMLButtonElement[]) {
  const bar = el("div");
  bar.className = "journal-controls";
  bar.append(...buttons);
  return bar;
}

function styledBtn(text: string, variant: "primary" | "secondary" | "ghost", click: () => void) {
  const btn = button(text, click);
  btn.className = `btn btn-${variant} btn-sm`;
  return btn;
}

function iconImg(src: string, cls: string) {
  if (!src) return null;
  const img = document.createElement("img");
  // 数据集路径形如 assets/standalone/xx.png，站点伺服在 /assets/ 下，需归一化为绝对路径
  img.src = "/assets/" + src.replace(/^\/?(?:assets\/)?/, "");
  img.alt = "";
  img.loading = "lazy";
  img.className = cls;
  return img;
}

// 旧数据兼容：展示时再过滤一次分类/难度类与无信息标签
const SKIP_TAGS = /^(全天|全年|任意|任意天气|任意时段|全年四季|—|周期未明文|获取方式待确认|←.*)$/;
const CATEGORY_TAGS = /^(常规|稀有|传说|普通|简单|一般|饮品|汤品|菜品|小吃|饮品与汤品|主食|菜品与主食|工具台|工具|装饰|座椅|表面装饰|地面装饰|墙面装饰)$/;
function wishTags(wish: { tags?: string[]; tagColors?: string[] }) {
  const pairs = (wish.tags ?? []).map((t, i) => ({ text: t, color: wish.tagColors?.[i] || "" }));
  return pairs.filter((p) => p.text && !SKIP_TAGS.test(p.text) && !CATEGORY_TAGS.test(p.text));
}

interface TagPair { text: string; color: string }

function pair(text: unknown, color: string): TagPair | null {
  const t = typeof text === "string" ? text.trim() : "";
  return t && !SKIP_TAGS.test(t) ? { text: t, color } : null;
}

type WishInfo = { name: string; icon: string; href: string; tags: TagPair[] };

// 只凭 kind + id 从数据集现查卡片信息（与搜索索引同源），旧快照仅作兜底
async function resolveWish(wish: { kind: string; id: string }): Promise<WishInfo | null> {
  const id = Number(wish.id);
  switch (wish.kind) {
    case "creatures": {
      const a = (await dataset("creatures")).find((r) => r.id === id);
      if (!a) return null;
      return {
        name: a.name, icon: a.icon, href: `/creatures/${a.id}/`,
        tags: [pair(a.region, ""), pair(a.habitat, "green"), pair(a.time, "gold"), pair(a.weather, "blue"), pair(a.season, "purple")].filter(Boolean) as TagPair[],
      };
    }
    case "cooking": {
      const r = (await dataset("cooking")).find((x) => x.id === id);
      if (!r) return null;
      return {
        name: r.name, icon: r.icon, href: `/cooking/${r.id}/`,
        tags: [pair(r.typeCn, "gold"), pair(r.obtain, "green"), r.isMiracle ? { text: "奇迹菜", color: "gold" } : null].filter(Boolean) as TagPair[],
      };
    }
    case "furniture": {
      const item = (await dataset("furniture")).items.find((i) => i.id === id);
      if (!item) return null;
      const tags: TagPair[] = [];
      const additions = await fetch("/data/search-additions.json").then((res) => res.json() as Promise<{ quests: { id: number; title: string }[] }>);
      for (const q of item.questSources ?? []) {
        const t = additions.quests.find((x) => x.id === q.taskId);
        if (t) tags.push({ text: "任务 · " + t.title, color: "blue" });
      }
      const neighbors = await dataset("neighbors");
      for (const entry of item.neighborSources ?? []) {
        const n = neighbors.find((x) => x.npcId === entry.npcId);
        if (n) tags.push({ text: entry.kind === "其他" ? entry.sourceText : n.name + entry.kind, color: "green" });
      }
      if (!tags.length && item.source) tags.push(pair(item.source, "gray")!);
      return { name: item.name, icon: item.icon, href: `/furniture/#item-${item.id}`, tags };
    }
    case "appearance": {
      const item = (await dataset("appearance")).items.find((i) => i.id === id);
      if (!item) return null;
      return {
        name: item.name, icon: item.icon, href: `/appearance/#item-${item.id}`,
        tags: [item.setName ? { text: item.setName, color: "purple" } : null, pair(item.source, "gray")].filter(Boolean) as TagPair[],
      };
    }
    case "crop-variants": {
      const v = (await dataset("gardening")).crops.flatMap((c) => c.variants).find((x) => x.plantId === id);
      if (!v) return null;
      return {
        name: v.fruitName || v.plantName, icon: v.icon, href: `/gardening/crops/#entry-crop-variants-${v.plantId}`,
        tags: [pair(v.form && v.form !== "普通形态" ? v.form : "", ""), pair(v.mutation, "gold")].filter(Boolean) as TagPair[],
      };
    }
    case "flowers": {
      const f = (await dataset("gardening")).flowers.find((x) => x.plantId === id);
      if (!f) return null;
      return { name: f.plantName, icon: f.icon, href: `/gardening/flowers/#flower-${f.plantId}`, tags: [pair(f.source, "gray")].filter(Boolean) as TagPair[] };
    }
    case "achievement-tiers": {
      const [achId, tier] = wish.id.split("-");
      const a = (await dataset("achievements")).find((x) => String(x.id) === achId);
      if (!a) return null;
      const t = a.tiers.find((x) => String(x.tier) === tier);
      return {
        name: `${a.name} · 第 ${tier} 档`, icon: "", href: `/achievements/#achievement-${achId}`,
        tags: [pair(a.minor, "gold"), pair(t ? `${t.tier}档 · ${t.target}` : "", "")].filter(Boolean) as TagPair[],
      };
    }
    case "affinity": {
      const [npcId, idx] = wish.id.split("-").map(Number);
      const n = (await dataset("neighbors")).find((x) => x.npcId === npcId);
      const a = n?.affinity?.[idx];
      if (!n || !a) return null;
      return {
        name: `${n.name} · 等级 ${a.tier} ${a.title}`, icon: n.avatar || "", href: `/neighbors/${npcId}/`,
        tags: [pair(`Lv.${a.tier}`, "gold"), pair([a.cond, a.hint].filter(Boolean).join(" · "), "")].filter(Boolean) as TagPair[],
      };
    }
    case "codes": {
      const c = (await dataset("events")).codes.find((x) => String(x.id) === wish.id);
      if (!c) return null;
      return { name: c.code, icon: "", href: `/#home-code-${c.id}`, tags: [pair(c.reward, "gold"), pair(c.region, "")].filter(Boolean) as TagPair[] };
    }
    default:
      return null;
  }
}

export async function wishlist(root: HTMLElement) {
  root.replaceChildren();
  if (!state.wishlist.length) {
    const empty = el("div", "心愿单还是空的，可在任意图鉴卡片中点亮「☆ 心愿单」星标。");
    empty.className = "search-empty-hint";
    root.append(empty);
    return;
  }
  const resolved = await Promise.all(
    state.wishlist.map(async (wish) => ({ wish, info: await resolveWish(wish).catch(() => null) })),
  );
  const lines = ["我的心愿单"];
  for (const [kind, title] of Object.entries(labels)) {
    const rows = resolved.filter((r) => r.wish.kind === kind);
    if (!rows.length) continue;
    const h = el("h3", `${title} · ${rows.length}`);
    h.className = "search-group-title";
    root.append(h);
    lines.push("【" + title + "】");
    for (const { wish, info } of rows) {
      const name = info?.name ?? wish.name;
      const iconSrc = info?.icon ?? wish.icon;
      const href = info?.href ?? wish.href;
      const tags = info ? info.tags : wishTags(wish);
      const row = el("div");
      row.className = "journal-row";
      const link = el("a");
      link.href = href;
      link.className = "journal-row-link";
      const icon = iconImg(iconSrc, "journal-icon");
      if (icon) link.append(icon);
      link.append(el("strong", name));
      for (const { text, color } of tags) {
        const pill = el("span", text);
        pill.className = "tag tag-xs" + (color ? ` tag-${color}` : "");
        link.append(pill);
      }
      const rm = styledBtn("移除", "ghost", () => {
        state.wishlist = state.wishlist.filter((w) => w !== wish);
        save("wishlist");
      });
      row.append(link, rm);
      root.append(row);
      lines.push(name + (tags.length ? " · " + tags.map((t) => t.text).join(" · ") : ""));
    }
  }
  root.append(
    controls(
      styledBtn("复制心愿单", "primary", () => copy(lines.join("\n"))),
      styledBtn("清空心愿单", "ghost", () => {
        if (confirm("清空所有心愿单条目？")) {
          state.wishlist = [];
          save("wishlist");
        }
      }),
    ),
  );
}

export function quantity(id: string, qty: number) {
  if (qty > 0) state.craftBag[id] = qty;
  else delete state.craftBag[id];
  return save("craftBag");
}

export async function materials(root: HTMLElement) {
  if (!Object.keys(state.craftBag).length) {
    const empty = el("div", "制作材料清单还是空的，可在「全部家具」DIY 卡片中点击「+ 材料清单」加入。");
    empty.className = "search-empty-hint";
    root.replaceChildren(empty);
    return;
  }
  const furniture = await dataset("furniture");
  const totals = new Map<number, { name: string; qty: number; icon: string }>();
  root.replaceChildren();

  const planHead = el("h3", "已选制作计划");
  planHead.className = "search-group-title";
  root.append(planHead);

  for (const [id, qty] of Object.entries(state.craftBag)) {
    const item = furniture.items.find((i) => i.id === Number(id) && i.craftable);
    const row = el("div");
    row.className = "journal-row";
    const title = el("a", `${item?.name || id} ×${qty}`);
    title.className = "journal-row-link";
    const icon = iconImg(item?.icon || "", "journal-icon");
    if (icon) title.prepend(icon);
    title.href = "/furniture/#item-" + id;
    row.append(
      title,
      controls(
        styledBtn("−", "secondary", () => quantity(id, qty - 1)),
        styledBtn("+", "secondary", () => quantity(id, qty + 1)),
        styledBtn("移除", "ghost", () => quantity(id, 0)),
      ),
    );
    root.append(row);
    item?.mats.forEach((m) => {
      const total = totals.get(m.id) || { name: m.name, qty: 0, icon: m.icon || "" };
      total.qty += qty * m.qty;
      totals.set(m.id, total);
    });
  }

  const lines = Array.from(totals.values(), (m) => m.name + " ×" + m.qty);
  const pillWrap = el("div");
  pillWrap.className = "mat-list";
  pillWrap.style.margin = "8px 0 14px";
  totals.forEach((m) => {
    const pill = el("span");
    pill.className = "mat-pill";
    pill.innerHTML = `${m.icon ? `<img class="pill-icon" src="/assets/${m.icon.replace(/^\/?(?:assets\/)?/, "")}" alt="" loading="lazy">` : ""}${m.name} <strong>×${m.qty}</strong>`;
    pillWrap.append(pill);
  });

  const sumHead = el("h3", "所需基础材料汇总");
  sumHead.className = "search-group-title";
  root.append(
    sumHead,
    pillWrap,
    controls(
      styledBtn("复制材料汇总", "primary", () => copy(["制作材料清单", ...lines].join("\n"))),
      styledBtn("清空材料清单", "ghost", () => {
        if (confirm("清空所有制作计划？")) {
          state.craftBag = {};
          save("craftBag");
        }
      }),
    ),
  );
}

async function missingReport() {
  const [animals, recipes, furniture, appearance, plants] = await Promise.all([
    dataset("creatures"),
    dataset("cooking"),
    dataset("furniture"),
    dataset("appearance"),
    dataset("gardening"),
  ]);
  const lines = ["星布谷地 · 我的缺漏清单"];
  function group(title: string, names: string[]) {
    lines.push("", "【" + title + " · " + names.length + "】", names.join("、") || "无");
  }
  function missing(kind: string, items: { id: number; name: string }[]) {
    return items.filter((i) => !collected(kind, String(i.id))).map((i) => i.name);
  }
  group("未收录动物", missing("creatures", animals));
  group("未解锁菜谱", missing("cooking", recipes));
  group(
    "未收集 DIY 家具",
    missing(
      "furniture",
      furniture.items.filter((i) => i.craftable),
    ),
  );
  group("未收集外观", missing("appearance", appearance.items));
  for (const [kind, title, sets] of [
    ["furniture", "家具套组缺件", furniture.sets],
    ["appearance", "服装套组缺件", appearance.sets],
  ] as const) {
    lines.push("", "【" + title + "】");
    const rows = sets.flatMap((s) => {
      const names = missing(kind, s.members);
      return names.length ? [s.name + "：" + names.join("、")] : [];
    });
    lines.push(...(rows.length ? rows : ["无"]));
  }
  group(
    "未收集花株",
    missing(
      "flowers",
      plants.flowers.map((f) => ({ id: f.plantId, name: f.plantName })),
    ),
  );
  group(
    "我的心愿单",
    state.wishlist.map((w) => w.name),
  );
  return lines.join("\n");
}

export function backup(root: HTMLElement) {
  const json = () => JSON.stringify({ version: 3, ...state }, null, 2);
  const area = el("textarea");
  area.className = "input-box";
  area.removeAttribute("placeholder");
  area.setAttribute("aria-label", "备份文本");

  const areaWrap = el("div");
  areaWrap.className = "backup-textarea-wrap";
  const areaHint = el("span", "在此粘贴备份文本");
  areaHint.className = "backup-textarea-hint";
  areaHint.setAttribute("aria-hidden", "true");
  const syncHint = () => {
    areaHint.hidden = area.value.length > 0 || document.activeElement === area;
  };
  area.addEventListener("focus", syncHint);
  area.addEventListener("blur", syncHint);
  area.addEventListener("input", syncHint);
  areaWrap.append(area, areaHint);

  const file = el("input");
  file.type = "file";
  file.accept = ".json,application/json";
  file.hidden = true;
  file.setAttribute("aria-hidden", "true");
  file.setAttribute("tabindex", "-1");

  const dropZone = el("button", "点击选择备份文件，或拖拽到此处");
  dropZone.type = "button";
  dropZone.className = "backup-dropzone";
  dropZone.onclick = () => file.click();
  dropZone.ondragover = (e) => {
    e.preventDefault();
    dropZone.classList.add("is-dragover");
  };
  dropZone.ondragleave = () => dropZone.classList.remove("is-dragover");
  dropZone.ondrop = (e) => {
    e.preventDefault();
    dropZone.classList.remove("is-dragover");
    const dropped = e.dataTransfer?.files?.[0];
    if (dropped) readBackupFile(dropped);
  };

  function importText(raw: string) {
    try {
      restore(raw);
      toast("已恢复手账备份");
    } catch {
      toast("导入失败，请检查 v3 备份格式与浏览器存储空间");
    }
  }
  function readBackupFile(selected: File) {
    selected
      .text()
      .then(importText)
      .catch(() => toast("无法读取备份文件"));
  }
  file.onchange = () => {
    const selected = file.files?.[0];
    if (selected) readBackupFile(selected);
    file.value = "";
  };

  const report = el("textarea");
  report.className = "input-box";
  report.readOnly = true;
  report.hidden = true;
  report.setAttribute("aria-label", "缺漏清单文本");

  const copyReport = styledBtn("复制缺漏清单", "secondary", () => copy(report.value));
  copyReport.hidden = true;

  const generate = styledBtn("生成缺漏清单", "primary", async () => {
    try {
      report.value = await missingReport();
      report.hidden = copyReport.hidden = false;
    } catch {
      toast("缺漏清单数据加载失败，请重试");
    }
  });

  const importRow = el("div");
  importRow.className = "journal-controls backup-import-row";
  const genGroup = el("div");
  genGroup.className = "backup-gen-group";
  genGroup.append(generate, copyReport);
  importRow.append(
    styledBtn("导入粘贴文本", "secondary", () => importText(area.value)),
    genGroup,
  );

  const h1 = el("h3", "导出手账备份");
  h1.className = "search-group-title";
  const h2 = el("h3", "恢复备份");
  h2.className = "search-group-title";

  const tip = el("p", "支持选择本地备份文件（或拖拽 JSON 到上方区域），也可以在下方粘贴备份文本。导入后当前收集进度、心愿单和材料清单将被备份替换。");
  tip.className = "detail-text";

  root.replaceChildren(
    h1,
    controls(
      styledBtn("下载 JSON 文件", "primary", () => {
        const link = el("a");
        link.href = URL.createObjectURL(new Blob([json()], { type: "application/json" }));
        link.download = "planet-wiki-v3.json";
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 1000);
      }),
      styledBtn("复制备份文本", "secondary", () => copy(json())),
    ),
    h2,
    tip,
    dropZone,
    file,
    areaWrap,
    importRow,
    report,
  );
}
