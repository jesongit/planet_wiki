const topics = [
  ['season', '换季清单', '查换季后会离开的生物，筛选手账里还没收集的种类。', '万象收藏'],
  ['uses', '物品用途', '用手里的食材和材料反查菜谱与可制作的家具。', '万象收藏'],
  ['cooking', '烹饪熟练度', '对照熟练度阶段，查看烹饪时解锁的能力。', '种植烹饪'],
  ['luca', '露卡树成长', '按星系和等级查找下一次解锁的功能与奖励。', '家园搭配'],
  ['recorder', '记录员登记奖励', '按万象收藏分数查询等级、称号与登记奖励。', '万象收藏'],
  ['homes', '房屋升级与评分', '算一算升级还要攒多少碎钱，核对房屋评分门槛。', '家园搭配'],
  ['friends', '友邻来信', '按友邻查阅来自星海的信件。', '星海探索'],
  ['souvenirs', '沐雪季纪念礼', '比较三位友邻的纪念礼与雪泉阿奇宝消耗。', '星海探索'],
  ['islets', '星屿登陆', '按资源和生物查找星屿，查看登陆消耗。', '星海探索'],
  ['economy', '货币与兑换道具', '查找货币用途、兑换道具和鱼类售价。', '交易与兑换'],
  ['hair', '染发与花材', '查找染发用的花朵、花签与相关道具。', '种植烹饪'],
  ['voyage', '星海唤舟兑换', '查看唤舟系列和兑换物品，核对套装花费。', '星海探索'],
  ['codes', '福利领取指南', '查看游戏内的兑换入口和领取说明。', '交易与兑换'],
] as const;

export type FieldSlug = typeof topics[number][0];
export type FieldKey = `field${Capitalize<FieldSlug>}`;
// href 保留静态页、旧分享和分包注册，目录和搜索统一使用 entryHref。
const embedded: Partial<Record<FieldSlug, string>> = {
  season: '/creatures/?season=current',
  uses: '/gathering/?tool=uses',
  friends: '/neighbors/',
  cooking: '/cooking/?tool=cooking',
  hair: '/gardening/flowers/?tool=hair',
  homes: '/guides/decoration/?tool=homes',
};
export const fieldGuides = topics.map(([slug, title, summary, group]) => ({
  slug, title, summary, group,
  aliases: slug === 'recorder' ? '记录员奖励 记录员等级与奖励'
    : slug === 'friends' ? '全部来信 搜索全部来信' : undefined,
  href: `/guides/${slug}/` as const,
  entryHref: embedded[slug] ?? `/guides/${slug}/`,
  key: `field${slug[0].toUpperCase()}${slug.slice(1)}` as FieldKey,
}));

// 换季、用途和来信在相应图鉴或档案内操作，露卡树与登记奖励归入快捷菜单。
const directory = fieldGuides.filter(({ slug }) => !['season', 'uses', 'friends', 'luca', 'recorder'].includes(slug));
function group(title: typeof topics[number][3], links: [string, string][]) {
  return { title, guides: directory.filter(guide => guide.group === title), links };
}
export const fieldGroups = [
  group('种植烹饪', [['菜肴图鉴', '/cooking/'], ['花卉图鉴', '/gardening/flowers/'], ['种植培育', '/gardening/cultivation/']]),
  group('家园搭配', [['家具图鉴', '/furniture/'], ['家装设计', '/guides/decoration/'], ['服饰图鉴', '/appearance/']]),
  group('星海探索', [['友邻', '/neighbors/'], ['星海旅行', '/starsea-travel/'], ['星海奇季', '/world/']]),
  group('交易与兑换', [['交易市场', '/mutual/'], ['格连商店', '/shop/'], ['梗力查询', '/guides/appraisal/']]),
];
