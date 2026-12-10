// 构建时可用的筛选行数据（与客户端 filters.ts 的推导逻辑保持一致），
// 用于把筛选胶囊静态渲染进 HTML，消除运行时延迟。
import {
  pillDimensions,
  names,
  collectLabels,
  SEASONS,
  compareFilterOptions,
  qualityDotClass,
  formatOptionLabel,
  noSortKinds,
  shopSortOptions,
  tvShoppingSortOptions,
  cookingValueSortOptions,
  cookingProficiencySort,
} from "./filter-config";

export interface PillData {
  val: string;
  label: string;
  dot?: string;
  active?: boolean;
  /** 排序按钮专用元数据 */
  field?: string;
  dir?: "asc" | "desc";
  toggleable?: boolean;
}

export interface FilterRowData {
  /** 维度键，或 "collect" / "sort" */
  dim: string;
  label: string;
  aria: string;
  many: boolean;
  pills: PillData[];
  /** 天气限定等行需要挂在面板外层 */
  outside?: boolean;
}

export type OptionCard = Record<string, string | undefined> & { tier?: string };

export interface BuildFilterRowsOptions {
  /** false：不生成「排序」行（默认按 filter-config 的 noSortKinds 判断）。 */
  sort?: boolean;
}

export function buildFilterRows(kind: string, cards: OptionCard[], opts: BuildFilterRowsOptions = {}): FilterRowData[] {
  const rows: FilterRowData[] = [];
  const hasCollectState = Boolean(collectLabels[kind]);
  const hasQuality = cards.some((c) => Boolean(c.tier || c.quality));

  for (const key of pillDimensions[kind] || []) {
    if (key === "season") {
      rows.push({
        dim: "season",
        label: names[key] || key,
        aria: "选择季节",
        many: false,
        pills: [
          { val: "", label: "全部", active: true },
          ...SEASONS.map((s) => ({ val: s, label: s })),
        ],
      });
      continue;
    }

    const rawValues = [...new Set(cards.flatMap((c) => (c[key] || "").split("、")).filter(Boolean))];
    const creatureWeather = kind === "creatures" && key === "weather";
    if (rawValues.length <= 1 && !creatureWeather) continue;
    rawValues.sort((a, b) => compareFilterOptions(kind, key, a, b));

    const pills: PillData[] = [{ val: "", label: "全部", active: true }];
    for (const value of rawValues) {
      pills.push({
        val: value,
        label: formatOptionLabel(key, value),
        dot: key === "quality" && value ? qualityDotClass(value) : undefined,
      });
    }

    rows.push({
      dim: key,
      label: creatureWeather ? "天气" : names[key] || key,
      aria: creatureWeather ? "天气" : names[key] || key,
      many: pills.length > 14,
      pills,
      outside: creatureWeather,
    });
  }

  if (hasCollectState) {
    const meta = collectLabels[kind];
    rows.push({
      dim: "collect",
      label: meta.label,
      aria: `${meta.label}状态`,
      many: false,
      pills: [
        { val: "all", label: "全部", active: true },
        { val: "missing", label: meta.missing },
        { val: "done", label: meta.done },
      ],
    });
  }

  if (opts.sort === false || noSortKinds.has(kind)) return rows;

  const sortOptions: Array<{ field: string; label: string; dir: "asc" | "desc"; toggleable: boolean }> = [
    { field: "id", label: "默认", dir: "asc", toggleable: false },
    { field: "name", label: "名称", dir: "asc", toggleable: true },
  ];
  if (hasQuality) sortOptions.push({ field: "quality", label: "品质", dir: "desc", toggleable: true });
  // 数值型排序：仅当存在非空字段时出现（与 filters.ts 的运行时判断一致）。
  if (cards.some((c) => Boolean(c.days))) sortOptions.push({ field: "days", label: "成熟天数", dir: "asc", toggleable: true });
  if (cards.some((c) => Boolean(c.stamina))) {
    sortOptions.push({ field: "stamina", label: "力气", dir: "desc", toggleable: true });
  }
  if (hasCollectState) {
    sortOptions.push({ field: "missing", label: "标记", dir: "asc", toggleable: true });
  }
  if (kind === "cooking") sortOptions.push(cookingProficiencySort);
  const options = kind === "shop" ? shopSortOptions : kind === "tv-shopping" ? tvShoppingSortOptions
    : kind === "cooking-value" ? cookingValueSortOptions : sortOptions;
  rows.push({
    dim: "sort",
    label: "排序",
    aria: "排序方式",
    many: false,
    pills: options.map((o, i) => ({
      val: o.field,
      label: o.label,
      active: i === 0,
      field: o.field,
      dir: o.dir,
      toggleable: o.toggleable,
    })),
  });

  return rows;
}
