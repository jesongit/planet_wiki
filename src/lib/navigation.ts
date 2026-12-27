import { supplementalCatalogs } from "./supplemental-catalogs.ts";

const supplementalLinks = supplementalCatalogs.map(({ kind, title }) => [title, `/${kind}/`] as const);

// sections：全站路径表，供 BaseLayout 面包屑（父级）与下方 navigation 取链接使用。
// 菜单上已移除的父级条目仍需保留在此，以便子页生成正确的面包屑。
export const sections = [
  ["首页", "/"],
  ["捕捉", "/creatures/"],
  ["种田", "/gardening/crops/"],
  ["养花", "/gardening/flowers/"],
  ["烹饪", "/cooking/"],
  ["家具", "/furniture/"],
  ["家具套装", "/furniture/sets/"],
  ["外观", "/appearance/"],
  ["服饰套装", "/appearance/sets/"],
  ["友邻", "/neighbors/"],
  ["成就", "/achievements/"],
  ["野外采集大全", "/gathering/all/"],
  ["生长链", "/gardening/chains/"],
  ["星海旅行", "/starsea-travel/"],
  ["星海奇季", "/world/"],
  ["络米购物", "/loomix-shopping/"],
  ["种植培育", "/gardening/cultivation/"],
  ["玩法指南", "/guides/"],
  ["梗力查询", "/guides/appraisal/"],
  ["家装设计", "/guides/decoration/"],
  ["露卡树成长", "/guides/luca/"],
  ["记录员登记奖励", "/guides/recorder/"],
  ["格连商店", "/shop/"],
  ["创想卡", "/design-cards/"],
  ["街市商店", "/bazaar-shop/"],
  ["动作", "/actions/"],
  ...supplementalLinks,
  ["市场", "/mutual/"],
  ["关于", "/about/"],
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
  ["materials", "其他图鉴", "/gathering/", "其他"],
] as const;
// 导航菜单用第 4 项（菜单显示名）；完整名称仍保留在 codexSections 第 2 项
export const codexLinks = codexSections.map(([, , href, menuLabel]) => [menuLabel, href] as const);
export const CODEX_NAV_LABEL = "万象收藏";

// 游戏资料包只收录游戏栏目，站点说明等独立页面由前端添加。
export const gameNavigation = [
  { label: "首页", links: linksFor("/") },
  { label: "市场", links: linksFor("/mutual/") },
  { label: "成就", links: linksFor("/achievements/") },
  { label: CODEX_NAV_LABEL, links: codexLinks },
  { label: "友邻", links: linksFor("/neighbors/") },
  {
    label: "攻略",
    links: [...linksFor("/guides/", "/starsea-travel/"), ...linksFor("/gardening/cultivation/", "/guides/decoration/", "/guides/appraisal/")],
  },
  {
    label: "图鉴",
    links: [...linksFor("/loomix-shopping/", "/shop/", "/design-cards/", "/bazaar-shop/", "/actions/"), ...supplementalLinks],
  },
  {
    label: "其他",
    links: linksFor("/gardening/chains/", "/world/", "/furniture/sets/", "/appearance/sets/", "/guides/luca/", "/guides/recorder/"),
  },
];

const about = { label: "关于", links: linksFor("/about/") };
export const navigation = [...gameNavigation, about];

export const marketTabs = [["crops", "今日菜价"], ["consignments", "物品寄售"], ["shop", "格连商店"]] as const;
export const marketHref = (channel: string) => `/mutual/#${channel}`;

// 首页与抽屉共用市场页签，其他分组沿用站内路径和名称。
const marketLinks = marketTabs.map(([channel, label]) => [label, marketHref(channel)] as const);
export const homeNavigation = [
  { label: "交易市场", tone: "yellow", icon: "standalone/58952.png", links: marketLinks },
  { label: "种植烹饪", tone: "green", icon: "standalone/22263.png", links: linksFor("/gardening/chains/", "/gardening/cultivation/") },
  { label: "家园搭配", tone: "purple", icon: "standalone/19788.png", links: linksFor("/furniture/sets/", "/appearance/sets/", "/guides/decoration/") },
  { label: "探索成长", tone: "blue", icon: "official/mascot-smile.png", links: linksFor("/neighbors/", "/starsea-travel/", "/world/", "/guides/luca/", "/guides/recorder/") },
];

// 桌面保留市场入口，抽屉直接进入各个页签。
export const mobileNavigation = [
  { label: "", links: gameNavigation.flatMap(({ label, links }) => links.length === 1 && links[0][1] !== "/mutual/" ? [[label, links[0][1]] as const] : []) },
  { label: "市场", links: marketLinks },
  ...gameNavigation.filter(({ links }) => links.length > 1),
  { label: "", links: about.links },
];

const allNavHrefs: readonly string[] = navigation.flatMap((g) => g.links.map(([, href]) => href));

/**
 * 某个菜单链接是否为「当前所在项」：精确匹配，或当前路径位于其子路径下
 * （如 /creatures/12/ 命中 /creatures/；多个链接同时为前缀时取最长者，如 /furniture/sets/ 只命中套装页）。
 */
export function isNavLinkCurrent(href: string, activeNav: string | undefined) {
  if (activeNav === undefined) return false;
  if (href.startsWith("/mutual/#")) {
    if (activeNav === "/mutual/") return href === marketHref("crops");
    return href === activeNav || href.replace("#", "") + "/" === activeNav;
  }
  if (activeNav === href) return true;
  if (href === "/" || !activeNav.startsWith(href)) return false;
  return !allNavHrefs.some((other) => other !== href && other.length > href.length && activeNav.startsWith(other));
}

/** 判断某个一级菜单在给定 activeNav 下是否应高亮 */
export function isNavGroupActive(group: (typeof navigation)[number], activeNav: string | undefined) {
  return group.links.some(([, href]) => isNavLinkCurrent(href, activeNav));
}
