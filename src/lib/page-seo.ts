import { SITE_NAME } from './site';

const topics: Record<string, string> = {
  '/': '攻略与图鉴大全',
  '/creatures/': '动物图鉴与捕捉条件',
  '/cooking/': '菜谱大全与烹饪配方',
  '/furniture/': '家具图鉴与制作材料',
  '/appearance/': '服饰图鉴与获取方法',
  '/neighbors/': '友邻生日与礼物喜好',
  '/gardening/crops/': '作物图鉴与变异颜色',
  '/gardening/flowers/': '花卉图鉴与杂交路线',
  '/gardening/cultivation/': '作物培育与花卉杂交攻略',
  '/gathering/': '野外采集与材料图鉴',
  '/mutual/': '今日菜价与交易市场',
  '/achievements/': '成就大全与达成条件',
  '/shop/': '格连商店商品与价格查询',
};

export function pageSeo(path: string, title: string, summary: string, names: string[] = []) {
  const page = path.match(/\/page\/(\d+)\/$/)?.[1];
  const section = path.replace(/page\/\d+\/$/, '');
  const topic = topics[section] ?? title;
  const label = page ? `第${page}页` : '';
  const examples = [...new Set(names)].slice(0, 3);
  const content = examples.length ? `${label || '本页'}收录${examples.join('、')}${names.length > examples.length ? '等' : ''}。` : '';
  return {
    fullTitle: path === '/404.html' ? `${title} · ${SITE_NAME}` : `星布谷地${topic}${label && ' ' + label}｜${SITE_NAME}`,
    description: (summary.includes('星布谷地') || path === '/404.html' ? summary : `《星布谷地》${topic}。${summary}`) + content,
    label,
  };
}

export function setSummary(kind: string, set: { name: string; members: { name: string }[] }) {
  const examples = set.members.slice(0, 3).map(item => item.name).join('、');
  return `《星布谷地》${set.name}${kind}套组共 ${set.members.length} 件，包含${examples}${set.members.length > 3 ? '等' : ''}。查看各部件的颜色、材质和获取方式。`;
}
