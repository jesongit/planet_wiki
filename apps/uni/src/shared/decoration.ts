import type { DesignItem } from "../../../../src/lib/decoration";

export function decorationChoices(ids: number[], items: Record<number, DesignItem>, themes: string[]) {
  return ids.map(id => {
    const { name, icon, themeTags, shopPrice } = items[id];
    const matches = themes.filter(theme => themeTags?.includes(theme));
    const status = !themes.length ? undefined
      : matches.length === themes.length ? { label: "完全符合要求", tone: "green" }
      : matches.length ? { label: "部分符合要求", tone: "gold" }
      : { label: "不符合要求", tone: "gray" };
    const matchTitle = matches.length ? `符合 ${matches.join("、")}` : `主题要求 ${themes.join("、")}`;
    const price = shopPrice === undefined ? undefined : `${shopPrice.toLocaleString("zh-CN")} 碎钱`;
    return {
      value: id, label: name, icon, matches, status, matchTitle, shopPrice, price,
      pickerLabel: [name, status?.label, price].filter(Boolean).join(" · "),
    };
  }).sort((a, b) => b.matches.length - a.matches.length
    || (a.shopPrice ?? Number.MAX_VALUE) - (b.shopPrice ?? Number.MAX_VALUE));
}

export type DecorationChoice = ReturnType<typeof decorationChoices>[number];
