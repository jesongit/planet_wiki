// sections：全站路径表，供 BaseLayout 面包屑（父级）与下方 navigation 取链接使用。
// 菜单上已移除的条目仍需保留在此，以便子页（如 /cooking/xxx/）生成正确的面包屑。
export const sections = [
  ["首页", "/"],
  ["捕捉", "/creatures/"],
  ["种田", "/gardening/crops/"],
  ["养花", "/gardening/flowers/"],
  ["烹饪", "/cooking/"],
  ["家具", "/furniture/"],
  ["家具套装", "/furniture/sets/"],
  ["外观", "/appearance/"],
  ["外观套装", "/appearance/sets/"],
  ["友邻", "/neighbors/"],
  ["成就", "/achievements/"],
  ["野外采集大全", "/gathering/all/"],
  ["生长链", "/gardening/chains/"],
  ["星海奇季", "/world/"],
  ["格连商店", "/shop/"],
  ["互助", "/mutual/"],
  ["今日菜价", "/mutual/crops/"],
  ["格连商店", "/mutual/shop/"],
] as const;

type SectionPath = (typeof sections)[number][1];
const linksFor = (...paths: SectionPath[]) => sections.filter(([, path]) => paths.includes(path));

// 「图鉴」一级菜单的独立专题入口。
// 每项：[id, 完整名称（页面标题 / 无障碍名称 / 面包屑用，如「生物图鉴」）, 路径, 菜单显示名（下拉与抽屉里用的短名，如「生物」）]
export const codexSections = [
  ["creatures", "生物图鉴", "/creatures/", "生物"],
  ["crop-variants", "作物图鉴", "/gardening/crops/", "作物"],
  ["flowers", "花卉图鉴", "/gardening/flowers/", "花卉"],
  ["cooking", "菜肴图鉴", "/cooking/", "菜肴"],
  ["furniture", "家具图鉴", "/furniture/", "家具"],
  ["appearance", "服饰图鉴", "/appearance/", "服饰"],
  ["shop", "格连商店图鉴", "/shop/", "商店"],
  ["materials", "其他图鉴", "/gathering/", "其他"],
] as const;
// 导航菜单用第 4 项（菜单显示名）；完整名称仍保留在 codexSections 第 2 项
export const codexLinks = codexSections.map(([, , href, menuLabel]) => [menuLabel, href] as const);
export const CODEX_NAV_LABEL = "图鉴";

export const navigation = [
  { label: "首页", links: linksFor("/") },
  { label: CODEX_NAV_LABEL, links: codexLinks },
  { label: "友邻", links: linksFor("/neighbors/") },
  { label: "成就", links: linksFor("/achievements/") },
  {
    // 互助频道：玩家自报的实时数据（今日菜价 / 格连商店上架），不参与构建
    label: "互助",
    links: [
      ["今日菜价", "/mutual/crops/"],
      ["格连商店", "/mutual/shop/"],
    ] as const,
  },
  {
    label: "套装",
    // 仅菜单显示名（桌面下拉 + 手机抽屉共用 navigation）；页面标题 / 面包屑用上方 sections 的「家具套装」「外观套装」
    links: [
      ["家具", "/furniture/sets/"],
      ["服饰", "/appearance/sets/"],
    ] as const,
  },
  {
    label: "更多",
    links: linksFor("/gardening/chains/", "/world/"),
  },
];

const allNavHrefs: readonly string[] = navigation.flatMap((g) => g.links.map(([, href]) => href));

/**
 * 某个菜单链接是否为「当前所在项」：精确匹配，或当前路径位于其子路径下
 * （如 /creatures/12/ 命中 /creatures/；多个链接同时为前缀时取最长者，如 /furniture/sets/ 只命中套装页）。
 */
export function isNavLinkCurrent(href: string, activeNav: string | undefined) {
  if (activeNav === undefined) return false;
  if (activeNav === href) return true;
  if (href === "/" || !activeNav.startsWith(href)) return false;
  return !allNavHrefs.some((other) => other !== href && other.length > href.length && activeNav.startsWith(other));
}

/** 判断某个一级菜单在给定 activeNav 下是否应高亮 */
export function isNavGroupActive(group: (typeof navigation)[number], activeNav: string | undefined) {
  return group.links.some(([, href]) => isNavLinkCurrent(href, activeNav));
}
