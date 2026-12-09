import { state, labels, button, el, copy, dataset, save, toast, quantity } from "./journal";
import { BackupError, CODE_PATTERN, JOURNAL_VERSION, MAX_BACKUP_BYTES, SHARE_CODE_LENGTH, parseBackup } from "../lib/journal-backup";
import { createShareCode, importShareCode, makeImportLink, showImportError, snapshot } from "./journal-import";
import { restoreWithPreview } from "./journal-import-preview";
import { asset } from "../lib/asset-url";
import { catalogSearchHref } from "../lib/catalog-search";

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
  img.src = asset(src) ?? src;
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
      const neighbors = await dataset("neighbors");
      for (const entry of item.neighborSources ?? []) {
        const n = neighbors.find((x) => x.npcId === entry.npcId);
        if (n) tags.push({ text: entry.kind === "其他" ? entry.sourceText : n.name + entry.kind, color: "green" });
      }
      if (!tags.length && item.source) tags.push(pair(item.source, "gray")!);
      return { name: item.name, icon: item.icon, href: catalogSearchHref("/furniture/", item.name), tags };
    }
    case "appearance": {
      const item = (await dataset("appearance")).items.find((i) => i.id === id);
      if (!item) return null;
      return {
        name: item.name, icon: item.icon, href: catalogSearchHref("/appearance/", item.name),
        tags: [item.setName ? { text: item.setName, color: "purple" } : null, pair(item.source, "gray")].filter(Boolean) as TagPair[],
      };
    }
    case "crop-variants": {
      const v = (await dataset("gardening")).crops.flatMap((c) => c.variants).find((x) => x.plantId === id);
      if (!v) return null;
      return {
        name: v.fruitName || v.plantName, icon: v.icon, href: catalogSearchHref("/gardening/crops/", v.fruitName || v.plantName),
        tags: [pair(v.form && v.form !== "普通形态" ? v.form : "", ""), pair(v.mutation, "gold")].filter(Boolean) as TagPair[],
      };
    }
    case "flowers": {
      const f = (await dataset("gardening")).flowers.find((x) => x.plantId === id);
      if (!f) return null;
      return { name: f.plantName, icon: f.icon, href: catalogSearchHref("/gardening/flowers/", f.plantName), tags: [pair(f.source, "gray")].filter(Boolean) as TagPair[] };
    }
    case "achievement-tiers": {
      const [achId, tier] = wish.id.split("-");
      const a = (await dataset("achievements")).find((x) => String(x.id) === achId);
      if (!a) return null;
      const t = a.tiers.find((x) => String(x.tier) === tier);
      return {
        name: `${a.name} · 第 ${tier} 档`, icon: "", href: `/achievements/#achievement-${achId}`,
        tags: [pair(a.minor, "gold"), pair(t ? `第 ${t.tier} 档：${t.target}` : "", "")].filter(Boolean) as TagPair[],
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
    title.href = catalogSearchHref("/furniture/", item?.name || id);
    row.append(
      title,
      controls(
        styledBtn("−", "secondary", () => quantity(id, qty - 1)),
        styledBtn("+", "secondary", () => quantity(id, qty + 1)),
        styledBtn("移除", "ghost", () => quantity(id, 0)),
      ),
    );
    root.append(row);
    (item?.mats ?? []).forEach((m) => {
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
    const icon = iconImg(m.icon, "pill-icon");
    if (icon) pill.append(icon);
    pill.append(`${m.name} `, el("strong", `×${m.qty}`));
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

function shareCodeForm(...fileActions: HTMLButtonElement[]) {
  const input = el("input");
  input.type = "text";
  input.maxLength = SHARE_CODE_LENGTH;
  input.autocomplete = "one-time-code";
  input.autocapitalize = "off";
  input.spellcheck = false;
  input.setAttribute("aria-label", "输入或粘贴六位分享码");

  // 用原生输入控件接收光标、键盘和粘贴事件，六格只负责外观。
  const slots = Array.from({ length: SHARE_CODE_LENGTH }, () => el("span"));
  const field = el("div");
  field.className = "backup-code-field";
  const cells = el("div");
  cells.className = "backup-code-cells";
  cells.setAttribute("aria-hidden", "true");
  cells.append(...slots);
  field.append(input, cells);

  const merge = styledBtn("合并分享码", "secondary", () => void importCode(true));
  const submit = el("button", "导入分享码");
  submit.type = "submit";
  submit.className = "btn btn-primary btn-sm";
  let importing = false;
  let pastedCode = false;
  function sync() {
    const code = input.value;
    const last = slots.length - 1;
    const active = Math.min(input.selectionStart ?? code.length, last);
    slots.forEach((slot, index) => {
      slot.textContent = index === last ? code.slice(index) : (code[index] ?? "");
      slot.toggleAttribute("data-active", index === active);
    });
    cells.toggleAttribute("data-long-code", code.length > SHARE_CODE_LENGTH);
    submit.disabled = importing || (!pastedCode && code.length < SHARE_CODE_LENGTH) || !CODE_PATTERN.test(code);
    merge.disabled = submit.disabled;
  }
  input.oninput = () => {
    pastedCode = false;
    const clean = input.value.replace(/[^A-Za-z0-9_-]/g, "");
    if (input.value !== clean) input.value = clean;
    sync();
  };
  input.onpaste = event => {
    const code = event.clipboardData?.getData("text/plain").trim();
    if (!code || !CODE_PATTERN.test(code)) return;
    // 服务可能复用其他长度的旧码，粘贴时保留完整内容。
    event.preventDefault();
    input.value = code;
    pastedCode = true;
    sync();
  };
  for (const event of ["focus", "select", "keyup", "click"]) input.addEventListener(event, sync);
  sync();

  const form = el("form");
  form.className = "backup-code-form";
  form.append(field, controls(...fileActions, merge, submit));
  form.onsubmit = event => {
    event.preventDefault();
    void importCode(false);
  };
  async function importCode(merge: boolean) {
    if (submit.disabled) return;
    importing = true;
    sync();
    try {
      if (await importShareCode(input.value, merge)) toast(merge ? "已合并手账备份" : "已恢复手账备份");
    } catch (error) {
      showImportError(error);
    } finally {
      importing = false;
      sync();
    }
  }
  return form;
}

export function backup(root: HTMLElement) {
  const download = styledBtn("下载备份", "secondary", () => {
    const link = el("a");
    const json = JSON.stringify(snapshot(), null, 2);
    link.href = URL.createObjectURL(new Blob([json], { type: "application/json" }));
    link.download = `planet-wiki-v${JOURNAL_VERSION}.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  });
  const generateLink = styledBtn("生成导入链接", "secondary", () => copyGenerated(generateLink, makeImportLink));
  const generateCode = styledBtn("生成分享码", "primary", () => copyGenerated(generateCode, createShareCode));
  async function copyGenerated(trigger: HTMLButtonElement, generate: () => Promise<string>) {
    trigger.disabled = true;
    try {
      await copy(generate());
    } catch (error) {
      showImportError(error);
    } finally {
      trigger.disabled = false;
    }
  }
  const exportButtons = controls(download, generateLink, generateCode);
  exportButtons.classList.add("backup-export-controls");
  const fileInput = el("input");
  fileInput.type = "file";
  fileInput.accept = ".json,application/json";
  fileInput.hidden = true;
  let mergeFileOnSelect = false;
  function pickBackup(merge: boolean) {
    mergeFileOnSelect = merge;
    fileInput.click();
  }
  const mergeFile = styledBtn("合并备份", "secondary", () => pickBackup(true));
  const importFile = styledBtn("导入备份", "secondary", () => pickBackup(false));
  fileInput.onchange = async () => {
    const file = fileInput.files?.[0];
    const merge = mergeFileOnSelect;
    fileInput.value = "";
    if (!file) return;
    mergeFile.disabled = importFile.disabled = true;
    try {
      if (file.size > MAX_BACKUP_BYTES) throw new BackupError("备份文件太大，无法导入");
      const backup = parseBackup(await file.text());
      if (await restoreWithPreview(backup, { merge })) toast(merge ? "已合并手账备份" : "已恢复手账备份");
    } catch (error) {
      showImportError(error);
    } finally {
      mergeFile.disabled = importFile.disabled = false;
    }
  };
  root.replaceChildren(exportButtons, shareCodeForm(mergeFile, importFile), fileInput);
}
