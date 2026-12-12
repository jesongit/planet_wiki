import { state, button, el, copy, dataset, save, toast, quantity } from "./journal";
import { BackupError, CODE_PATTERN, JOURNAL_VERSION, MAX_BACKUP_BYTES, SHARE_CODE_LENGTH, parseBackup } from "../lib/journal-backup";
import { createShareCode, importShareCode, makeImportLink, showImportError, snapshot } from "./journal-import";
import { restoreWithPreview } from "./journal-import-preview";
import { asset } from "../lib/asset-url";
import { catalogSearchHref } from "../lib/catalog-search";
import { materialsShareText } from "../lib/wiki-share-text";
import { copyShareText } from "./share-text";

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

export async function materials(root: HTMLElement) {
  if (!Object.keys(state.craftBag).length) {
    const empty = el("div", "制作材料清单还是空的，可在「全部家具」DIY 卡片中点击「+ 材料清单」加入。");
    empty.className = "search-empty-hint";
    root.replaceChildren(empty);
    return;
  }
  const furniture = await dataset("furniture");
  const plan: { name: string; qty: number }[] = [];
  const totals = new Map<number, { name: string; qty: number; icon: string }>();
  root.replaceChildren();

  const planHead = el("h3", "已选制作计划");
  planHead.className = "search-group-title";
  root.append(planHead);

  for (const [id, qty] of Object.entries(state.craftBag)) {
    const item = furniture.items.find((i) => i.id === Number(id) && i.craftable);
    plan.push({ name: item?.name || id, qty });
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
      styledBtn("分享", "primary", () => void copyShareText(materialsShareText(plan, [...totals.values()]), toast)),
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
