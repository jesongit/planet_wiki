export interface EcologicalSeason {
  season: string;
  start: string;
  endExclusive: string;
}
export interface SeasonalCreature {
  id: number;
  name: string;
  cat: string;
  region: string;
  habitat: string;
  season: string;
  time: string;
  weather: string;
  s1?: boolean;
}
export interface SeasonData {
  calendar: EcologicalSeason[];
  creatures: SeasonalCreature[];
  leaving: Record<string, number[]>;
  s1Note: string;
}
export const seasons = ['春季', '夏季', '秋季', '冬季'];
export const seasonOptions = [
  { key: 'current', label: '跟随当前' },
  ...['spring', 'summer', 'autumn', 'winter'].map((key, i) => ({ key, label: seasons[i] })),
];

export function seasonQuery(query: Record<string, string | undefined>, legacy = false) {
  const key = seasonOptions.find(option => option.key === query.season)?.key;
  // 旧首页只带 leaving，旧专题本身意味着跟随当前。仅 missing/now 仍属普通图鉴。
  const season = key ?? (legacy || query.leaving === '1' ? 'current' : '');
  return {
    season,
    s1: season && query.s1 === '1' ? '1' : '0',
    leaving: query.leaving === '1' ? '1' : '0',
    missing: query.missing === '1' ? '1' : '0',
  };
}

export function seasonName(key: string, current?: EcologicalSeason) {
  if (key === 'current') return current?.season ?? '';
  return seasonOptions.find(option => option.key === key)?.label ?? '';
}

// 季节范围由清单 ID 决定，不能再由普通图鉴的多选季节重复裁剪。
export function seasonFacets(picks: Record<string, string>) {
  const time = picks.time?.split('、') ?? [];
  if (!time.includes('全天') && time.some(value => value === '白天' || value === '夜晚')) time.push('全天');
  return { ...picks, season: '', time: time.join('、') };
}
export function activeSeason(calendar: EcologicalSeason[], now: number) {
  return calendar.find(row => Date.parse(row.start) <= now && now < Date.parse(row.endExclusive));
}
export function seasonCountdown(end: string, now: number) {
  const minutes = Math.max(0, Math.ceil((Date.parse(end) - now) / 60000));
  const days = Math.floor(minutes / 1440);
  const hours = Math.floor(minutes % 1440 / 60);
  return days ? `${days} 天 ${hours} 小时` : `${hours} 小时 ${minutes % 60} 分钟`;
}
export function seasonList(data: SeasonData, season: string, includeS1: boolean, collected: (id: number) => boolean) {
  if (!seasons.includes(season)) return [];
  const leaving = new Set(data.leaving[season]);
  return data.creatures.filter(row => (includeS1 || !row.s1) &&
    (row.season === '全年' || row.season.split('、').includes(season)))
    .map(row => ({ ...row, leaving: leaving.has(row.id), missing: !collected(row.id) }));
}
export interface SeasonFilter {
  missing: boolean;
  leaving: boolean;
  period: string;
  weather: string;
  cat: string;
}
export function filterSeason(list: ReturnType<typeof seasonList>, filters: SeasonFilter) {
  return list.filter(row => (!filters.missing || row.missing) && (!filters.leaving || row.leaving)
    && (!filters.cat || row.cat === filters.cat)
    && (!filters.period || row.time === '全天' || row.time === filters.period)
    && (!filters.weather || row.weather === filters.weather));
}
