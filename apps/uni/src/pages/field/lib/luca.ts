interface Unlock {
  galaxy: string;
  title: string;
  description: string;
  gains: { name: string; quantity: number }[];
}

export interface LucaData {
  galaxies: string[];
  levels: { level: number; buds: number | null; unlocks: Unlock[] }[];
}

export function growthRoute(data: LucaData, galaxy: string) {
  return data.levels.map(({ level, buds, unlocks }) => {
    const unlock = unlocks.find(row => row.galaxy === galaxy || row.galaxy === '通用');
    if (!unlock) throw new Error('缺少星系的解锁信息');
    const gainsText = unlock.gains.map(g => `${g.name} +${g.quantity}`).join(' · ');
    return { ...unlock, level, buds, gainsText };
  });
}

type Step = ReturnType<typeof growthRoute>[number];

export function upcomingGrowth(route: Step[], level: number) {
  const future = route.filter(row => row.level > level);
  const gains = new Map<string, { name: string; total: number; first: number }>();
  for (const row of future) {
    for (const gain of row.gains) {
      const group = gains.get(gain.name) ?? { name: gain.name, total: 0, first: row.level };
      group.total += gain.quantity;
      gains.set(gain.name, group);
    }
  }
  return {
    next: future[0],
    gains: Array.from(gains.values()),
    buds: future.reduce((sum, row) => sum + (row.buds ?? 0), 0),
  };
}

export function filterGrowth(route: Step[], level: number, filter: string, query: string) {
  const text = query.trim();
  const exact = /^(?:第)?(\d+)级?$/.exec(text);
  return route.filter(row => {
    if (filter === '后续等级' && row.level <= level) return false;
    if (filter === '星系专属' && row.galaxy === '通用') return false;
    if (filter === '重要解锁' && (row.title === '露芽' || route.some(other => other.level < row.level && other.title === row.title))) return false;
    if (exact) return row.level === Number(exact[1]);
    return !text || [row.title, row.description, row.gainsText, row.buds === null ? '' : '露芽', row.level === 13 ? '任务' : ''].join(' ').includes(text);
  });
}
