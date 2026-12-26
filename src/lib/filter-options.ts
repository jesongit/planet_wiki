// 构建时可用的筛选行数据（与客户端 filters.ts 的推导逻辑保持一致），
// 用于把筛选胶囊静态渲染进 HTML，消除运行时延迟。
import {
  pillDimensions,
  names,
  collectLabels,
  limitDimensions,
  SEASONS,
  compareFilterOptions,
  qualityDotClass,
  formatOptionLabel,
  noSortKinds,
  shopSortOptions,
  tvShoppingSortOptions,
  cookingValueSortOptions,
  craftValueSortOptions,
  cookingProficiencySort,
} from "./filter-config";

export interface PillData {
  val: string;
  label: string;
  dot?: string;
  active?: boolean;
  filterKey?: string;
  /** 排序按钮专用元数据 */
  field?: string;
  dir?: "asc" | "desc";
  toggleable?: boolean;
}

export interface FilterRowData {
  dim: string;
  label: string;
  aria: string;
  many: boolean;
  pills: PillData[];
}

export type OptionCard = Record<string, string | undefined> & { tier?: string };

export interface BuildFilterRowsOptions {
  /** false：不生成「排序」行（默认按 filter-config 的 noSortKinds 判断）。 */
  sort?: boolean;
  /** 当前页面额外提供的筛选字段及展示名称。 */
  extraDimensions?: Record<string, string>;
}

function dimensionPills(kind: string, key: string, cards: OptionCard[]): PillData[] {
  if (key === "collect") {
    const { missing, done } = collectLabels[kind];
    return [{ val: "missing", label: missing }, { val: "done", label: done }];
  }
  if (key === "craftable") return [{ val: "true", label: "可制作" }];
  if (key === "season") return SEASONS.map((season) => ({ val: season, label: season }));

  const values = [...new Set(cards.flatMap((card) => (card[key] || "").split("、")).filter(Boolean))];
  if (values.length <= 1 && !(kind === "creatures" && key === "weather")) return [];
  values.sort((a, b) => compareFilterOptions(kind, key, a, b));
  return values.map((value) => ({
    val: value,
    label: formatOptionLabel(key, value),
    dot: key === "quality" ? qualityDotClass(value) : undefined,
  }));
}

export function buildFilterRows(kind: string, cards: OptionCard[], opts: BuildFilterRowsOptions = {}): FilterRowData[] {
  const rows: FilterRowData[] = [];
  const collect = collectLabels[kind];
  const hasQuality = cards.some((c) => Boolean(c.tier || c.quality));
  const all: PillData = { val: "", label: "全部", active: true };

  const dimensions = new Set([...(pillDimensions[kind] ?? []), ...Object.keys(opts.extraDimensions ?? {})]);
  for (const key of dimensions) {
    const options = dimensionPills(kind, key, cards);
    if (!options.length) continue;
    const pills = [all, ...options];
    const label = opts.extraDimensions?.[key] ?? names[key] ?? key;
    rows.push({ dim: key, label, aria: label, many: pills.length > 14, pills });
  }

  const limits = limitDimensions[kind];
  if (limits) {
    const pills = [all, ...limits.flatMap((key) =>
      dimensionPills(kind, key, cards).map((pill) => ({ ...pill, filterKey: key })))];
    rows.push({ dim: "limits", label: "限制", aria: "限制", many: false, pills });
  } else if (collect) {
    rows.push({
      dim: "collect",
      label: collect.label,
      aria: `${collect.label}状态`,
      many: false,
      pills: [{ ...all, val: "all" }, ...dimensionPills(kind, "collect", cards)],
    });
  }

  // 生物按手账标记的星级进度筛选：4 表示焕彩，3 星档位同时包含焕彩。
  if (kind === "creatures") {
    rows.push({
      dim: "creatureStar",
      label: "星级",
      aria: "星级",
      many: false,
      pills: [all,
        { val: "1", label: "1星" }, { val: "2", label: "2星" },
        { val: "3", label: "3星（含焕彩）" }, { val: "4", label: "焕彩" }],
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
  if (collect) {
    sortOptions.push({ field: "missing", label: "标记", dir: "asc", toggleable: true });
  }
  if (kind === "cooking") sortOptions.push(cookingProficiencySort, ...cookingValueSortOptions);
  if (kind === "furniture") sortOptions.push(...craftValueSortOptions);
  const options = kind === "shop" ? shopSortOptions : kind === "tv-shopping" ? tvShoppingSortOptions : sortOptions;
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
