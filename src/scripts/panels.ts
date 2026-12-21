import { state, button, el, copy, dataset, save, toast, quantity } from "./journal";
import { BackupError, shortLink, validJournalProfile } from "../lib/journal-backup";
import { uploadNotice } from "./journal-backup-client";
import { syncJournalBackup, uploadJournalBackup, showImportError } from "./journal-import";
import { readProfile, readHistory } from "./market-shared";
import { journalProfile, journalProfileKey } from '../lib/journal-profile';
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

function readBackupProfile() {
  let saved: unknown;
  try { saved = JSON.parse(localStorage.getItem(journalProfileKey) ?? 'null'); } catch { /* 无可用记录 */ }
  return journalProfile(saved, readProfile(), readHistory());
}

export function backup(root: HTMLElement) {
  const profile = readBackupProfile();
  let boundUid = profile.uid;
  const fields = (["nick", "starCode", "uid"] as const).map(name => {
    const label = el("label");
    label.className = "market-field";
    const title = el("span", name === "nick" ? "昵称" : name === "starCode" ? "星空码" : "UID");
    title.className = "market-field-label";
    const input = el("input");
    input.type = "text";
    input.className = "market-input";
    input.placeholder = name === "uid" ? "必填，1–20 位数字" : "选填";
    if (name === "uid") input.inputMode = "numeric";
    input.value = profile[name];
    input.maxLength = name === "nick" ? 16 : name === "starCode" ? 32 : 20;
    input.setAttribute("data-backup-profile", name);
    label.append(title, input);
    return input;
  });
  const readFields = () => ({ nick: fields[0].value.trim(), starCode: fields[1].value.trim(), uid: fields[2].value });
  for (const input of fields) input.oninput = () => {
    if (input !== fields[2]) boundUid = fields[2].value;
    else if (boundUid && boundUid !== fields[2].value) {
      fields[0].value = fields[1].value = boundUid = "";
    }
    try { localStorage.setItem(journalProfileKey, JSON.stringify(readFields())); }
    catch { toast('本机无法保存用户信息'); }
  };
  async function run(uid: string, action: (checkUid: () => void) => Promise<void>) {
    const checkUid = () => {
      if (!root.contains(fields[2]) || !root.closest('dialog[open]') || readFields().uid !== uid || readBackupProfile().uid !== uid) {
        throw new BackupError("备份面板已关闭或本机 UID 已变更，请重新打开核对");
      }
    };
    boundUid = uid;
    const controls = [...fields, upload, sync];
    for (const control of controls) control.disabled = true;
    try {
      checkUid();
      await action(checkUid);
    } catch (error) { showImportError(error); }
    finally { for (const control of controls) control.disabled = false; }
  }
  const upload = styledBtn("上传备份", "primary", async () => {
    const current = readFields();
    if (!validJournalProfile(current)) { toast("UID 为 1–20 位数字，昵称和星空码可留空"); return; }
    if (!window.confirm(uploadNotice(current))) return;
    await run(current.uid, async checkUid => {
      const uid = await uploadJournalBackup(current);
      checkUid();
      await copy(shortLink(uid));
    });
  });
  const sync = styledBtn("同步备份", "secondary", async () => {
    const value = readFields().uid;
    if (!/^\d{1,20}$/.test(value)) { toast("请填写有效的 UID"); return; }
    await run(value, async checkUid => {
      if (await syncJournalBackup(value, checkUid)) toast("已合并手账备份");
    });
  });
  const profileBox = el("div");
  profileBox.className = "market-profile backup-profile";
  profileBox.append(...fields.map(field => field.parentElement!));
  upload.className = "btn-storybook btn-storybook-yellow";
  sync.className = "btn-storybook";
  const actions = controls(upload, sync);
  actions.className = "backup-actions";
  root.replaceChildren(profileBox, actions);
}
