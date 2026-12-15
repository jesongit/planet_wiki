import type { IslandResource, IslandResources, StarseaMap } from "../../../../src/lib/starsea-travel";

import type { CreatureStar } from '../../../../src/lib/journal-backup';
import { creatureLevel, isCollected, toggleCollected, toggleCreatureStar } from './journal.ts';
import type { ItemMark } from './item-collection';

export function islandMark({ id, markKind: kind, plantId, referenceOnly }: IslandResource): ItemMark | undefined {
  if (!id || referenceOnly) return;
  switch (kind) {
    case 'flowers':
    case 'crop-variants':
      return plantId ? { kind, id: plantId, alias: { kind: 'codex', id } } : undefined;
    case 'codex':
    case 'gathering':
      return { kind, id, alias: { kind: kind === 'codex' ? 'gathering' : 'codex', id } };
    case 'creatures':
    case 'design-cards':
      return { kind, id };
  }
}

export const islandStarHint = '点星星设置星级，再点当前星级取消。长按生物图标 3 秒标记焕彩。';

export function islandItemState(item: IslandResource) {
  const mark = islandMark(item);
  const checked = !!mark && (isCollected(mark.kind, mark.id) || !!(mark.alias && isCollected(mark.alias.kind, mark.alias.id)));
  return { mark, checked };
}

export function toggleIslandMark(item: IslandResource) {
  const mark = islandMark(item);
  if (!mark || mark.kind === 'creatures') return;
  return toggleCollected(mark.kind, mark.id, mark.alias);
}

// 生物必须显式选星。焕彩只能改回指定的普通星级，不能用收藏开关直接清空。
export async function chooseIslandStar(item: IslandResource, level: CreatureStar, stillCurrent = () => true) {
  const mark = islandMark(item);
  if (mark?.kind !== 'creatures') return;
  const { id } = mark;
  const current = creatureLevel(id);
  if (current === 4 && level === 4) return;
  if (current === 4 || (current > 1 && current === level)) {
    const radiant = current === 4;
    const result = await uni.showModal({
      title: radiant ? '移除焕彩标记？' : `移除${current} 星标记？`,
      content: radiant ? `将「${item.name}」改为普通 ${level} 星。` : `将同步清除生物图鉴中「${item.name}」的 ${current} 星记录。`,
      confirmText: radiant ? '确认更改' : '确认移除',
    });
    if (!result.confirm || !stillCurrent() || creatureLevel(id) !== current) return;
  }
  toggleCreatureStar(id, level);
}

export interface TravelIsland {
  id: number;
  name: string;
  nameEn: string;
  region: string;
  zone?: string;
  islandType?: string;
  themeRaw?: string;
  mapped: boolean;
  resources?: IslandResources;
  islet?: { weights: number[] };
}

export interface TravelData {
  landing?: { itemId: number; name: string; quantity: number };
  islands: TravelIsland[];
  maps: {
    id: string;
    name: string;
    background: NonNullable<StarseaMap["background"]>;
    points: { id: number; name: string; x: number; y: number; icon: string; unlockVisits?: 0 | 8 }[];
    encounters: { neighborId: number; neighbor: string; island: string; note?: string }[];
  }[];
  seeds: (IslandResource & { islandId: number; island: string; source: string })[];
}
