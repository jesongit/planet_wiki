import type { PillData } from "../../../../src/lib/filter-options.ts";

export function facetMatches(selection: string | undefined, value: string | string[] | undefined) {
  if (!selection || selection === "all") return true;
  const values = typeof value === "string" ? value.split("、") : value;
  const selected = selection.split("、");
  return values?.some(option => selected.includes(option)) ?? false;
}

export function filterPillActive(pill: PillData, selection = "") {
  if (pill.field) return selection ? selection.split(":")[0] === pill.field : Boolean(pill.active);
  if (!pill.val || pill.val === "all") return !selection;
  return selection.split("、").includes(pill.val);
}

export function filterPillValue(pill: PillData, selection = "") {
  if (pill.field) {
    if (pill.active && !pill.toggleable) return "";
    let direction = pill.dir;
    if (pill.toggleable && filterPillActive(pill, selection)) {
      direction = (selection.split(":")[1] || direction) === "asc" ? "desc" : "asc";
    }
    return `${pill.field}:${direction}`;
  }
  if (!pill.val || pill.val === "all") return "";
  const values = new Set(selection ? selection.split("、") : []);
  if (!values.delete(pill.val)) values.add(pill.val);
  return [...values].join("、");
}

export function filterPillLabel(pill: PillData, selection = "") {
  if (!pill.toggleable || !filterPillActive(pill, selection)) return pill.label;
  return `${pill.label} ${(selection.split(":")[1] || pill.dir) === "asc" ? "↑" : "↓"}`;
}
