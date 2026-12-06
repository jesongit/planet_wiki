/**
 * 首页兑换码排序（SSR 与客户端共用；客户端 DOM 版见 wiki-client.ts sortCodeTickets）。
 * 仅在同一个区服内排序，区服之间的先后保持首次出现顺序。
 *  1) 未兑换且有截止时间：按截止从近到远，已过期的排在组内最后；
 *  2) 未兑换且截止未知：长期（permanent）在前，未标注（unmarked）在后；
 *  3) 已兑换的排在最后（组内同样按截止从近到远，未知的在后）。
 */
export type SortableCode = { region: string; endTime?: string | null; validityType?: string; redeemed?: boolean };

function sortKey(x: SortableCode, now: number): [number, number, number] {
  const parsed = x.endTime ? Date.parse(x.endTime) : NaN;
  const end = Number.isFinite(parsed) ? parsed : null;
  if (x.redeemed) return end === null ? [1, 1, 0] : [1, 0, end];
  if (end === null) return [0, x.validityType === "permanent" ? 2 : 3, 0];
  return [0, end < now ? 1 : 0, end];
}

export function sortCodes<T extends SortableCode>(list: readonly T[], now = Date.now()): T[] {
  const regions = [...new Set(list.map((c) => c.region))];
  const keys = new Map(list.map((c) => [c, sortKey(c, now)] as const));
  return list
    .map((c, i) => [c, i] as const)
    .sort(([a, ai], [b, bi]) => {
      const ra = regions.indexOf(a.region);
      const rb = regions.indexOf(b.region);
      if (ra !== rb) return ra - rb;
      const ka = keys.get(a)!;
      const kb = keys.get(b)!;
      for (let i = 0; i < 3; i++) if (ka[i] !== kb[i]) return ka[i] - kb[i];
      return ai - bi; // 其余保持原顺序（稳定排序）
    })
    .map(([c]) => c);
}
