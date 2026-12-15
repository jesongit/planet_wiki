import { readFileSync } from 'node:fs';
import type { FieldSlug } from '../../lib/field-guides.ts';
import { groupLetters, type Friends } from '../../../apps/uni/src/pages/neighbors/letters.ts';

// 静态友邻档案与互动弹窗共用去重和同题区分规则，正文只在寄件人本人的页面输出。
export function neighborLetters(root = process.cwd()) {
  const { residents }: Friends = JSON.parse(readFileSync(`${root}/public/data/field/friends.json`, 'utf8'));
  return new Map(residents.map(({ npcId, letters }) => [npcId, groupLetters(letters).flatMap(group => group.items)]));
}

type Named = { name: string };
type Reward = Named & { quantity: number };
type Milestone = { threshold: number; rewards: Reward[] };
type Card = { title: string; lines: string[]; href?: string };
type Guide = { note: string; cards: Card[]; links: [string, string][] };

const names = (items: Named[]) => items.map(item => item.name).join('、');
const rewards = (items: Reward[]) => items.map(r => `${r.name} ×${r.quantity}`).join('、');
const date = (iso: string) => iso.slice(0, 16).replace('T', ' ');

const categoryNames: Record<string, string[]> = {
  creatures: ['鱼', '昆虫', '赶海生物'], crops: ['作物果实'], flowers: ['花'],
  furniture: ['家具'], appearance: ['服装'], cooking: ['烹饪制造'],
};

// 仅静态图鉴读取奖励表，不从静态渲染推断用户手账或领奖状态。
export function catalogRewards(kind: string, root = process.cwd()): Card[] {
  const selected = categoryNames[kind];
  if (!selected) return [];
  const { categories, seasons }: {
    categories: (Named & { milestones: Milestone[] })[];
    seasons: { condition: string; milestones: Milestone[] }[];
  } = JSON.parse(readFileSync(`${root}/public/data/field/recorder.json`, 'utf8'));
  const tiers = (ms: Milestone[], name?: string) => {
    const lines = new Map(ms.map(m => [m.threshold, rewards(m.rewards)]));
    // 与互动端一致，截图确认了两个礼券档位，表 98 与 103 的数量尚有分歧。
    if (name === '鱼' && lines.has(20) && lines.has(100)) {
      for (const step of [45, 70]) if (!lines.has(step)) lines.set(step, '万象礼券 · 数量待核实');
    }
    return [...lines].sort(([a], [b]) => a - b).map(([step, label]) => `${step} · ${label}`);
  };
  return [
    ...categories.filter(c => selected.includes(c.name)).map(c => ({ title: `${c.name === '鱼' ? '水生生物' : c.name} · 收集数量`, lines: tiers(c.milestones, c.name) })),
    ...(kind === 'creatures' ? seasons.map(c => ({ title: c.condition, lines: tiers(c.milestones) })) : []),
  ];
}

// Build only the useful no-script view. The interactive page fetches its own versioned file.
export function guideContent(slug: FieldSlug, root = process.cwd()): Guide {
  function read<T>(topic: FieldSlug): T {
    return JSON.parse(readFileSync(`${root}/public/data/field/${topic}.json`, 'utf8'));
  }
  switch (slug) {
    case 'season': {
      const { calendar, creatures, leaving, s1Note } = read<{
        calendar: { season: string; start: string; endExclusive: string }[];
        creatures: (Named & { id: number; s1?: boolean })[];
        leaving: Record<string, number[]>; s1Note: string;
      }>(slug);
      return {
        note: `以下时刻均为北京时间，结束时刻起切换季节。换季名单仅列常规地区。${s1Note}`,
        cards: [
          { title: '生态季日历', lines: calendar.map(c => `${c.season} · ${date(c.start)} 至 ${date(c.endExclusive)}`) },
          ...Object.entries(leaving).map(([season, ids]) => {
            const list = creatures.filter(c => !c.s1 && ids.includes(c.id));
            return { title: `${season}结束后离开 · ${list.length} 种`, lines: [names(list) || '本次换季没有离开的常规生物。'] };
          }),
        ], links: [['动物图鉴', '/creatures/'], ['星屿登陆', '/guides/islets/']],
      };
    }
    case 'uses': {
      const { items, recipes, furniture } = read<{
        items: Record<string, Named & { recipes: Record<string, number[]>; furniture: Record<string, number> }>;
        recipes: Record<string, Named & { slots: Record<string, { fixed: boolean; qty: number }> }>;
        furniture: Record<string, Named & { inHomepageCodex: boolean }>;
      }>(slug);
      const cards = ['41001', '30104', '30031'].map(id => {
        const item = items[id];
        const dishes = Object.entries(item.recipes).map(([key, slots]) => {
          const recipe = recipes[key];
          return `${recipe.name} · ` + slots.map(n => {
            const slot = recipe.slots[n];
            return `第${n}槽${slot.fixed ? '指定' : '可选'} ×${slot.qty}`;
          }).join('、');
        });
        const crafts = Object.entries(item.furniture).map(([key, qty]) => `${furniture[key].name} ×${qty}${furniture[key].inHomepageCodex ? '' : '（图鉴外）'}`);
        return { title: `${item.name} · ${dishes.length} 道菜 · ${crafts.length} 件家具`, lines: [...dishes, ...crafts] };
      });
      return { note: '可选槽只需使用一种符合条件的食材。家具后的数字为所需材料数量，图鉴外项目的取得条件待确认。', cards,
        links: [['菜肴图鉴', '/cooking/'], ['家具图鉴', '/furniture/'], ['三色锦鲤', '/creatures/41001/']] };
    }
    case 'luca': {
      const { levels } = read<{ levels: { level: number; buds: number | null; unlocks: { galaxy: string; title: string; description: string }[] }[] }>(slug);
      return { note: `露卡树共 ${levels.length} 级，已列出的奖励合计 ${levels.reduce((n, l) => n + (l.buds ?? 0), 0)} 露芽。分支按所在星系查看，部分功能还需完成相应任务才能解锁。`,
        cards: levels.map(l => ({ title: `${l.level} 级 · ${l.buds == null ? '初始等级' : `${l.buds} 露芽`}`,
          lines: l.unlocks.map(u => `${u.galaxy} · ${u.title}　${u.description}`) })), links: [['星海旅行', '/starsea-travel/']] };
    }
    case 'recorder': {
      const { levels } = read<{
        levels: { level: number; title: string; threshold: number | null; rewards: Reward[] }[];
      }>(slug);
      return { note: '按游戏内收藏分数对照等级、称号与奖励。', cards: [
        { title: '等级积分与称号', lines: levels.map(l => `${l.level} 级 · ${l.threshold == null ? '初始等级' : `${l.threshold} 分`} · ${l.title}${l.rewards.length ? `　${rewards(l.rewards)}` : ''}`) },
      ], links: [['图鉴标记进度', '/#wikiProgressSection']] };
    }
    case 'economy': {
      const { currencies, fishPrices, wardrobe } = read<{
        currencies: (Named & { desc: string; sources: string[]; uses: string[] })[];
        fishPrices: Record<string, number>; wardrobe: { items: (Named & { price: number })[] };
      }>(slug);
      const { creatures } = read<{ creatures: (Named & { id: number })[] }>('season');
      return { note: '鱼价为基础售价，服饰价格供查询，实际在售商品请在游戏内核对。', cards: [
        { title: '鱼类基础售价', lines: creatures.filter(c => fishPrices[c.id] != null).map(c => `${c.name} · ${fishPrices[c.id]} 碎钱`) },
        { title: '友邻服饰币 · 服饰示例', lines: wardrobe.items.slice(0, 8).map(i => `${i.name} · ${i.price} 友邻服饰币`) },
        ...currencies.map(c => ({ title: c.name, lines: [c.desc, ...c.sources.map(s => `来源 · ${s}`), ...c.uses.map(s => `用途 · ${s}`)].filter(Boolean) })),
      ], links: [['格连商店', '/shop/'], ['星海唤舟兑换', '/guides/voyage/']] };
    }
    case 'friends':
      return { note: '来信已移至各位友邻的档案。', cards: [], links: [['友邻档案', '/neighbors/']] };
    case 'souvenirs': {
      const d = read<{ routes: (Named & { totalCost: number; levels: { level: number; cost: number; cumulativeCost: number; rewards: (Named & { qty: number | null })[] }[] })[];
        notes: string[]; currency: Named; bell: Named; totalCost: number; exchanges: (Named & { cost: number; qty: number })[] }>(slug);
      return { note: `三条路线共需 ${d.totalCost} ${d.currency.name}。${d.notes.join('')}`, cards: [
        ...d.routes.map(r => ({ title: `${r.name} · ${r.totalCost} ${d.currency.name}`, lines: r.levels.map(l =>
          `第${l.level}档 · 消耗 ${l.cost}，累计 ${l.cumulativeCost}　${l.rewards.map(x => x.name + (x.qty == null ? '（数量待确认）' : ` ×${x.qty}`)).join('、')}`) })),
        { title: `${d.bell.name}兑换`, lines: d.exchanges.map(e => `${e.cost} 枚 · ${e.name} ×${e.qty}`) },
      ], links: [['星海奇季', '/world/']] };
    }
    case 'homes': {
      const d = read<{ totalCost: number; notes: string[]; currency: string; levels: (Named & { level: number; cost: number | null; outdoor: string; indoor: string; requiredScore: number | null })[];
        criteria: (Named & { cap: number | null; perUnit: number | null; tiers: { threshold: number; points: number }[] })[] }>(slug);
      return { note: `从初始住所升至最高级共需 ${d.totalCost} ${d.currency}。${d.notes.join('')}`, cards: [
        ...d.levels.map(l => ({ title: `${l.level} 级 · ${l.name}`, lines: [`室外 ${l.outdoor} · 室内 ${l.indoor}`, l.cost == null ? '初始住所' : `${l.cost} ${d.currency} · ${l.requiredScore == null ? '无评分门槛' : `需要 ${l.requiredScore} 分`}`] })),
        ...d.criteria.map(c => ({ title: `${c.name}${c.cap == null ? '' : ` · 上限 ${c.cap} 分`}`, lines: c.perUnit != null ? [`每件 ${c.perUnit} 分`] : c.tiers.map(t => `达到 ${t.threshold} · ${t.points} 分`) })),
      ], links: [['家装设计', '/guides/decoration/']] };
    }
    case 'hair': {
      const d = read<{ notes: string[]; colors: Named[]; flowers: Named[]; modes: (Named & { description: string; exchangeName: string; exchangeCost: number })[] }>(slug);
      return { note: d.notes.join(''), cards: [
        ...d.modes.map(m => ({ title: m.name, lines: [m.description, `兑换 · ${m.exchangeName} ×${m.exchangeCost}`] })),
        { title: '普通色系', lines: [names(d.colors)] }, { title: '染发花材', lines: [names(d.flowers)] },
      ], links: [['花卉图鉴', '/gardening/flowers/']] };
    }
    case 'cooking': {
      const d = read<{ stages: (Named & { bonusPercent: number; unlock: string | null })[] }>(slug);
      return { note: '在菜肴图鉴选择食材和熟练度，即可查看实时售价。', cards: [
        { title: '熟练度与售价加成', lines: d.stages.map(s => `${s.name} · ${s.bonusPercent}%${s.unlock ? ` · 解锁${s.unlock}` : ''}`) },
      ], links: [['菜肴图鉴', '/cooking/'], ['物品用途示例', '/gathering/?tool=uses#item-uses']] };
    }
    case 'voyage': {
      const { pools } = read<{ pools: (Named & { currencyName: string; setCost: number; poolCost: number; offers: (Named & { price: number; memberId?: number; memberName?: string })[] })[] }>(slug);
      return { note: '套装花费只计成员。整组花费另含其他兑换物，实际开放范围以游戏为准。', cards: pools.map(p => ({
        title: `${p.name} · 套装 ${p.setCost} ${p.currencyName}`, lines: [`整组 ${p.poolCost} ${p.currencyName}`, ...p.offers.filter(x => x.memberId).map(x => `${x.memberName ?? x.name} · ${x.price} ${p.currencyName}`)],
      })), links: [['服饰套装', '/appearance/sets/'], ['家具套装', '/furniture/sets/']] };
    }
    case 'islets': {
      const { landing, islands } = read<{ landing: Named & { quantity: number }; islands: (Named & { region: string; creatures: Named[]; resources: Named[] })[] }>(slug);
      return { note: `常规登陆消耗 ${landing.name} ×${landing.quantity}。下列星屿有直接关联的生物或资源记录，未列出的星屿仍可能有收获。`,
        cards: islands.filter(i => i.creatures.length || i.resources.length).map(i => ({ title: `${i.name} · ${i.region}`, lines: [names(i.creatures), names(i.resources)].filter(Boolean) })),
        links: [['星海旅行', '/starsea-travel/']] };
    }
    case 'codes': {
      const d = read<{ steps: string[]; region: string; offers: { title: string; reward: string; expiresAt: string; source: string; deadlineSource: string }[] }>(slug);
      return { note: `${d.region}。请在游戏内操作，实际领取资格以游戏提示为准。`,
        cards: [{ title: '游戏内领取路径', lines: [d.steps.join(' → ')] }, ...d.offers.map(o => ({
          title: o.title, lines: [o.reward, `领取截止 · ${date(o.expiresAt)}`, '截止时间据 17173 报道，按北京时间展示。'], href: o.source,
        }))], links: [['星海唤舟兑换', '/guides/voyage/'], ...d.offers.map((o): [string, string] => [`${o.title} · 17173 报道`, o.deadlineSource])] };
    }
  }
}
