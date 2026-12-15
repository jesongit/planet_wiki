import type { codexSections } from '../../../../src/lib/navigation';
import type { CollectionMetric } from './home';

interface Reward { id: number; name: string; quantity: number }
interface Milestone { threshold: number; rewards: Reward[] }
interface Rank { level: number; title: string; threshold: number | null; rewards: Reward[] }
export interface RecorderData {
  levels: Rank[];
  categories: { name: string; milestones: Milestone[] }[];
  seasons: { name: string; condition: string; milestones: Milestone[] }[];
}
export type RewardKind = typeof codexSections[number][0];
export interface RewardSeason { creatures: { id: number; cat: string; s1?: boolean }[] }

const categories = {
  'crop-variants': '作物果实', flowers: '花', cooking: '烹饪制造', furniture: '家具', appearance: '服装',
} as const;

export function rewardGroups(kind: RewardKind, data: RecorderData, metrics: CollectionMetric[], season?: RewardSeason) {
  const metric = metrics.find(row => row.category === kind);
  if (!metric?.ids || kind === 'materials') return [];
  function group(name: string, counter: CollectionMetric, seasonal = false) {
    const source = seasonal ? data.seasons : data.categories;
    return { name, counter, seasonal, milestones: source.find(row => row.name === name)?.milestones ?? [] };
  }
  if (kind !== 'creatures') return [group(categories[kind], metric)];
  if (!season) return [];
  // 只取万象手账内的物种。沐雪季与分类重叠，独立按已核实的 SeasonCodexS1 计数。
  const eligible = new Set(metric.ids.split(','));
  const creatures = season.creatures.filter(row => eligible.has(String(row.id)));
  const subset = (test: (row: RewardSeason['creatures'][number]) => boolean) => {
    const ids = new Set(creatures.filter(test).map(row => row.id));
    return { ...metric, total: ids.size, ids: [...ids].join(',') };
  };
  return [
    group('鱼', subset(row => row.cat === '河鱼' || row.cat === '海鱼')),
    group('昆虫', subset(row => row.cat === '昆虫')),
    group('赶海生物', subset(row => row.cat === '赶海生物')),
    group('沐雪季万象', subset(row => row.s1 === true), true),
  ];
}

export function nextReward(milestones: Milestone[], marked: number) {
  return milestones.find(row => row.threshold > marked);
}

// 对照 currencies（礼券）与 codex（工具和家具），仅引用已核对的原图。称号保留文字。
const rewardImages: Record<number, [string, number]> = {
  200005: ['万象礼券', 41564],
  21500: ['缀绿铲子', 35155], 21501: ['缀绿钓竿', 43355], 21502: ['缀绿赶海钳', 55148],
  21503: ['缀绿捕虫网', 49816], 21504: ['缀绿洒水桶', 50837],
  1909: ['禾夏采薇地毯', 22939], 1910: ['禾夏芳甸地毯', 26782],
  1911: ['塔法炽野地毯', 57866], 1912: ['塔法繁英地毯', 65575], 2534: ['万象之书', 59956],
};

export function rewardIcon(reward?: Reward) {
  const entry = reward && rewardImages[reward.id];
  return entry && entry[0] === reward?.name ? `assets/standalone/${entry[1]}.png` : undefined;
}

const animalIcons: Record<string, string> = { '鱼': 'sea-fish', '昆虫': 'insect', '赶海生物': 'seafood' };

export function rewardProgress(group: ReturnType<typeof rewardGroups>[number], marked: number) {
  const stops = group.milestones.map(({ threshold, rewards }) => ({
    threshold, icon: rewardIcon(rewards[0]), label: rewardText(rewards),
  }));
  // 水生生物截图证实 20/45/70/100。98、103 两表均为 200005，45/70 数量冲突，
  // 只补展示档，不改原表或覆盖后续已核实的奖励。
  if (group.name === '鱼' && stops.some(r => r.threshold === 20) && stops.some(r => r.threshold === 100)) {
    for (const threshold of [45, 70]) {
      if (!stops.some(r => r.threshold === threshold)) stops.push({ threshold,
        icon: `assets/standalone/${rewardImages[200005][1]}.png`, label: '万象礼券 · 数量待核实' });
    }
    stops.sort((a, b) => a.threshold - b.threshold);
  }
  // 每段按实际档差分配宽度。窄屏下保留数字间距，段内填充仍与档位同步。
  const rows = stops.map((stop, i) => {
    const start = stops[i - 1]?.threshold ?? 0;
    const gap = stop.threshold - start;
    return { ...stop, gap, reached: marked >= stop.threshold,
      fill: Math.min(1, Math.max(0, (marked - start) / gap)) * 100 };
  });
  const next = rows.find(row => !row.reached);
  return { name: group.name, title: group.name === '鱼' ? '水生生物' : group.name,
    symbol: animalIcons[group.name] ? `assets/starsea-map/${animalIcons[group.name]}.png` : undefined,
    counter: group.counter, seasonal: group.seasonal, marked, next, rows, target: next?.threshold ?? group.counter.total };
}

export function scoreProgress(levels: Rank[], input: string) {
  const text = input.trim();
  if (!text || !levels.length) return null;
  const score = Number(text);
  if (!/^\d+$/.test(text) || !Number.isSafeInteger(score)) return null;
  const index = levels.findIndex(level => level.threshold !== null && level.threshold > score);
  if (index < 0) return { current: levels[levels.length - 1], next: null, gap: 0, percent: 100 };
  const next = levels[index];
  const current = levels[index - 1];
  const start = current.threshold ?? 0;
  const target = next.threshold!;
  return { current, next, gap: target - score, percent: Math.floor(100 * (score - start) / (target - start)) };
}

export function rewardText(rewards: Reward[]) {
  return rewards.map(r => r.name.startsWith('称号：') && r.quantity === 1 ? r.name : `${r.name} ×${r.quantity}`).join(' · ');
}
