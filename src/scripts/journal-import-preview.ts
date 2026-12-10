import { BackupError, effectiveCookingStar, effectiveCreatureStar, labels, mergeJournalBackup, type JournalBackup } from "../lib/journal-backup";
import { button, el, reload, restore, state } from "./journal";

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

type Comparison = { label: string; current: number; incoming: number; added: number; removed: number };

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
    if (!changes.hasChildNodes()) changes.textContent = "无变化";
  }
  return result;
}

function compareStars<Level extends number>(
  label: string,
  currentIds: string[] | undefined,
  incomingIds: string[] | undefined,
  currentStars: Record<string, Level>,
  incomingStars: Record<string, Level>,
  effectiveStar: (marked: boolean, stored: Level | undefined) => number,
): Comparison {
  const result: Comparison = { label, current: 0, incoming: 0, added: 0, removed: 0 };
  const current = new Set(currentIds);
  const incoming = new Set(incomingIds);
  for (const id of new Set([...current, ...incoming])) {
    const before = effectiveStar(current.has(id), Object.hasOwn(currentStars, id) ? currentStars[id] : undefined);
    const after = effectiveStar(incoming.has(id), Object.hasOwn(incomingStars, id) ? incomingStars[id] : undefined);
    result.current += before;
    result.incoming += after;
    result.added += Math.max(0, after - before);
    result.removed += Math.max(0, before - after);
  }
  return result;
}

function comparison(backup: JournalBackup) {
  const groups = collectGroups(backup);
  const progress = groups.reduce((total, item) => ({
    label: total.label, current: total.current + item.current, incoming: total.incoming + item.incoming,
    added: total.added + item.added, removed: total.removed + item.removed,
  }), { label: "标记进度", current: 0, incoming: 0, added: 0, removed: 0 });
  const results: Comparison[] = [
    progress,
    compareStars("生物星级（星）", state.collected.creatures, backup.collected.creatures,
      state.creatureStars, backup.creatureStars, effectiveCreatureStar),
    compareStars("菜肴熟练度（星）", state.collected.cooking, backup.collected.cooking,
      state.cookingStars, backup.cookingStars, effectiveCookingStar),
  ];
  const content: HTMLElement[] = [table(results, "手账导入前后对比")];
  if (groups.length) {
    const details = el("details");
    details.className = "backup-compare-details";
    details.append(el("summary", "查看各图鉴的标记变化"), table(groups, "各图鉴的标记变化"));
    content.push(details);
  }
  return content;
}

export async function restoreWithPreview(backup: JournalBackup, { autoWhenEmpty = false, merge = false } = {}) {
  reload();
  const hasData = Object.keys(state.creatureStars).length || Object.keys(state.cookingStars).length
    || Object.values(state.collected).some(ids => ids.length > 0);
  const dialog = document.querySelector<HTMLDialogElement>('dialog[data-panel="backup-confirm"]')!;
  if (dialog.open) throw new BackupError("请先完成当前的导入确认");
  if (autoWhenEmpty && !hasData) {
    restore(backup);
    return true;
  }

  const root = dialog.querySelector<HTMLElement>("[data-panel-content]")!;
  dialog.querySelector<HTMLElement>(".journal-panel-hint")!.textContent = merge
    ? "合并图鉴标记与星级，同一条目以备份为准。材料清单留在本设备。"
    : "导入会替换本设备的图鉴标记与星级。材料清单留在本设备。";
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
