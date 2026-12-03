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
  ["野外采集", "/gathering/"],
  ["生长链", "/gardening/chains/"],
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
  { label: "捕捉", links: linksFor("/creatures/") },
  { label: "种田", links: linksFor("/gardening/crops/") },
  { label: "养花", links: linksFor("/gardening/flowers/") },
  { label: "烹饪", links: linksFor("/cooking/") },
  { label: "家具", links: linksFor("/furniture/") },
  { label: "外观", links: linksFor("/appearance/") },
  { label: "友邻", links: linksFor("/neighbors/") },
  { label: "成就", links: linksFor("/achievements/") },
  {
    label: "套装",
    links: [
      ["家具", "/furniture/sets/"],
      ["外观", "/appearance/sets/"],
    ] as const,
  },
  {
    label: "更多",
    links: linksFor("/gathering/", "/gardening/chains/", "/world/", "/codex/", "/guides/", "/guides/notes/", "/quests/", "/shop/"),
  },
];
