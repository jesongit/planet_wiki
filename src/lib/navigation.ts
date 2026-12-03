export const sections = [
  ["首页", "/"],
  ["友邻", "/neighbors/"],
  ["动物", "/creatures/"],
  ["野外采集", "/gathering/"],
  ["农作物", "/gardening/crops/"],
  ["花艺花株", "/gardening/flowers/"],
  ["生长链", "/gardening/chains/"],
  ["菜谱", "/cooking/"],
  ["图鉴", "/furniture/"],
  ["套装", "/furniture/sets/"],
  ["图鉴", "/appearance/"],
  ["套装", "/appearance/sets/"],
  ["成就", "/achievements/"],
  ["星海奇季", "/world/"],
  ["拾光收藏", "/codex/"],
  ["生活指南", "/guides/"],
  ["机制速查", "/guides/notes/"],
  ["任务章节", "/quests/"],
  ["格连商店", "/shop/"],
] as const;

type SectionPath = (typeof sections)[number][1];
const linksFor = (...paths: SectionPath[]) => sections.filter(([, path]) => paths.includes(path));

export const navigation = [
  { label: "首页", links: linksFor("/") },
  { label: "动物", links: linksFor("/creatures/") },
  { label: "采集", links: linksFor("/gathering/", "/gardening/crops/", "/gardening/flowers/", "/gardening/chains/") },
  { label: "家具", links: linksFor("/furniture/", "/furniture/sets/") },
  { label: "菜谱", links: linksFor("/cooking/") },
  { label: "外观", links: linksFor("/appearance/", "/appearance/sets/") },
  { label: "友邻", links: linksFor("/neighbors/") },
  { label: "成就", links: linksFor("/achievements/") },
  { label: "更多", links: linksFor("/world/", "/codex/", "/guides/", "/guides/notes/", "/quests/", "/shop/") },
];
