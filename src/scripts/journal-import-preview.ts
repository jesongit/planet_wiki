import { BackupError, effectiveCreatureStar, labels, mergeJournalBackup, type JournalBackup } from "../lib/journal-backup";
import { button, dataset, el, reload, restore, state } from "./journal";

function membership<T>(current: Map<T, unknown>, incoming: Map<T, unknown>) {
  let added = 0;
  let removed = 0;
  for (const id of incoming.keys()) if (!current.has(id)) added++;
  for (const id of current.keys()) if (!incoming.has(id)) removed++;
  return { added, removed };
}

function ids(values: string[]) {
  return new Map(values.map(id => [id, true]));
}

function collectGroups(backup: JournalBackup) {
  return Object.entries(labels).flatMap(([kind, label]) => {
    const current = ids(state.collected[kind] ?? []);
    const incoming = ids(backup.collected[kind] ?? []);
    return current.size || incoming.size ? [{ label, current: current.size, incoming: incoming.size, ...membership(current, incoming) }] : [];
  });
}

type Comparison = { label: string; current: number; incoming: number; added: number; removed: number; detail?: string };

function table(rows: Comparison[], label: string) {
  const result = el("table");
  result.className = "backup-compare-table";
  result.setAttribute("aria-label", label);
  const headings = result.createTHead().insertRow();
  for (const title of ["项目", "当前手账", "导入后", "变化"]) {
    const cell = el("th", title);
    cell.scope = "col";
    headings.append(cell);
  }
  const body = result.createTBody();
  for (const item of rows) {
    const row = body.insertRow();
    const title = el("th", item.label);
    title.scope = "row";
    row.append(title, el("td", item.current.toLocaleString("zh-CN")), el("td", item.incoming.toLocaleString("zh-CN")));
    const changes = row.insertCell();
    if (item.added) {
      const text = el("span", `新增 ${item.added}`);
      text.className = "backup-compare-added";
      changes.append(text);
    }
    if (item.removed) {
      const text = el("span", `移除 ${item.removed}`);
      text.className = "backup-compare-removed";
      changes.append(text);
    }
    if (item.detail) changes.append(el("span", item.detail));
    if (!changes.hasChildNodes()) changes.textContent = "无变化";
  }
  return result;
}

function comparison(backup: JournalBackup) {
  const groups = collectGroups(backup);
  const progress = groups.reduce((total, item) => ({
    label: total.label, current: total.current + item.current, incoming: total.incoming + item.incoming,
    added: total.added + item.added, removed: total.removed + item.removed,
  }), { label: "标记进度", current: 0, incoming: 0, added: 0, removed: 0 });
  const wishes = (entries: JournalBackup["wishlist"]) => new Map(entries.map(wish => [JSON.stringify([wish.kind, wish.id]), wish]));
  const currentWishes = wishes(state.wishlist);
  const incomingWishes = wishes(backup.wishlist);
  const updatedWishes = [...incomingWishes].filter(([id, wish]) => {
    const before = currentWishes.get(id);
    return before && (before.name !== wish.name || before.sub !== wish.sub || before.href !== wish.href || before.icon !== wish.icon
      || JSON.stringify(before.tags) !== JSON.stringify(wish.tags) || JSON.stringify(before.tagColors) !== JSON.stringify(wish.tagColors));
  });
  const currentBag = new Map(Object.entries(state.craftBag));
  const incomingBag = new Map(Object.entries(backup.craftBag));
  const craftChanges = [...new Set([...currentBag.keys(), ...incomingBag.keys()])].flatMap(id => {
    const before = currentBag.get(id) ?? 0;
    const after = incomingBag.get(id) ?? 0;
    return before === after ? [] : [{ id, before, after }];
  });
  const adjusted = craftChanges.filter(({ before, after }) => before && after).length;
  const wishDiff = membership(currentWishes, incomingWishes);
  const stars: Comparison = { label: "生物星级（星）", current: 0, incoming: 0, added: 0, removed: 0 };
  const currentCreatures = new Set(state.collected.creatures);
  const incomingCreatures = new Set(backup.collected.creatures);
  for (const id of new Set([...currentCreatures, ...incomingCreatures])) {
    const before = effectiveCreatureStar(currentCreatures.has(id), state.creatureStars[id]);
    const after = effectiveCreatureStar(incomingCreatures.has(id), backup.creatureStars[id]);
    stars.current += before;
    stars.incoming += after;
    stars.added += Math.max(0, after - before);
    stars.removed += Math.max(0, before - after);
  }
  const results: Comparison[] = [
    progress,
    stars,
    { label: "心愿单", current: currentWishes.size, incoming: incomingWishes.size, ...wishDiff,
      detail: updatedWishes.length ? `${updatedWishes.length} 项资料更新` : undefined },
    { label: "材料清单", current: currentBag.size, incoming: incomingBag.size, ...membership(currentBag, incomingBag),
      detail: adjusted ? `${adjusted} 项数量调整` : undefined },
  ];
  const content: HTMLElement[] = [table(results, "手账导入前后对比")];
  if (groups.length) {
    const details = el("details");
    details.className = "backup-compare-details";
    details.append(el("summary", "查看各图鉴的标记变化"), table(groups, "各图鉴的标记变化"));
    content.push(details);
  }
  if (wishDiff.added || wishDiff.removed || updatedWishes.length) {
    const details = el("details");
    details.className = "backup-compare-details";
    details.append(el("summary", "查看心愿单变化"));
    details.addEventListener("toggle", () => {
      const list = el("ul");
      for (const [id, wish] of incomingWishes) {
        if (!currentWishes.has(id)) list.append(el("li", `新增 ${wish.name || wish.id}`));
      }
      for (const [id, wish] of currentWishes) {
        if (!incomingWishes.has(id)) list.append(el("li", `移除 ${wish.name || wish.id}`));
      }
      for (const [, wish] of updatedWishes) list.append(el("li", `资料更新 ${wish.name || wish.id}`));
      details.append(list);
    }, { once: true });
    content.push(details);
  }
  if (craftChanges.length) {
    const details = el("details");
    details.className = "backup-compare-details";
    details.append(el("summary", "查看材料清单中的制作数量变化"));
    details.addEventListener("toggle", () => {
      const list = el("ul");
      const entries = craftChanges.map(({ id, before, after }) => {
        const name = el("span", `#${id}`);
        const item = el("li");
        item.append(name, `　${before} → ${after}`);
        list.append(item);
        return { id, name };
      });
      details.append(list);
      void dataset("furniture").then(({ items }) => {
        const names = new Map(items.map(item => [String(item.id), item.name]));
        for (const { id, name } of entries) name.textContent = names.get(id) ?? `#${id}`;
      }).catch(() => {});
    }, { once: true });
    content.push(details);
  }
  return content;
}

export async function restoreWithPreview(backup: JournalBackup, { autoWhenEmpty = false, merge = false } = {}) {
  reload();
  const hasData = state.wishlist.length || Object.keys(state.craftBag).length
    || Object.keys(state.creatureStars).length || Object.values(state.collected).some(ids => ids.length > 0);
  const dialog = document.querySelector<HTMLDialogElement>('dialog[data-panel="backup-confirm"]')!;
  if (dialog.open) throw new BackupError("请先完成当前的导入确认");
  if (autoWhenEmpty && !hasData) {
    restore(backup);
    return true;
  }

  const root = dialog.querySelector<HTMLElement>("[data-panel-content]")!;
  dialog.querySelector<HTMLElement>(".journal-panel-hint")!.textContent = merge
    ? "合并会保留两端各自独有的条目，冲突时以导入的备份为准。"
    : "导入会替换当前手账，请先核对下方的变化。";
  const version = el("p", `项目数据版本　${document.documentElement.dataset.projectVersion ?? "未知"} → ${backup.dataVersion ?? "旧备份未记录"}`);
  version.className = "journal-panel-hint backup-compare-version";
  const summary = el("div");
  const result = () => merge ? mergeJournalBackup(state, backup) : backup;
  const draw = () => summary.replaceChildren(...comparison(result()));
  draw();
  const status = el("p");
  status.className = "backup-compare-removed";
  status.setAttribute("role", "alert");
  status.hidden = true;
  const cancel = button("取消", () => dialog.close());
  cancel.className = "btn btn-secondary btn-sm";
  cancel.autofocus = true;
  const apply = button(merge ? "确认合并" : "确认导入", () => {
    try {
      restore(result());
      dialog.close("imported");
    } catch (error) {
      status.textContent = error instanceof BackupError ? error.message : "暂时无法导入备份";
      status.hidden = false;
    }
  });
  apply.className = "btn btn-primary btn-sm";
  const actions = el("div");
  actions.className = "journal-controls backup-compare-actions";
  actions.append(cancel, apply);
  root.replaceChildren(version, summary, status, actions);
  dialog.returnValue = "";
  dialog.showModal();
  document.addEventListener("journalchange", draw);
  return new Promise<boolean>(resolve => dialog.addEventListener("close", () => {
    document.removeEventListener("journalchange", draw);
    resolve(dialog.returnValue === "imported");
  }, { once: true }));
}
