import type { MarketChannel, Publisher } from "./types.ts";

/** UID 优先，只有星空码时按小写星空码归组。 */
export function identityKey(profile: Pick<Publisher, "starCode" | "uid">): string {
  const uid = profile.uid.trim();
  return uid ? `u:${uid}` : `s:${profile.starCode.trim().toLowerCase()}`;
}

export interface MarketSubmission {
  profile: Publisher;
  at: number;
  items: { catalogId: number; price?: number; inside?: boolean }[];
}

export interface MarketItem {
  catalogId: number;
  price: number | null;
  updatedAt: number;
  inside?: boolean;
}

export interface PostMetadata {
  profile: Publisher;
  profileAt: number;
  createdAt: number;
  updatedAt: number;
}

export interface CropConflict {
  cropId: number;
  price: number;
  previousPrice: number;
}

/** 同一次提交的所有条目共用 at。未确认的价格冲突会拒绝整次提交。 */
export function mergePost(
  channel: MarketChannel,
  submission: MarketSubmission,
  previous: { post: PostMetadata; items: ReadonlyMap<number, MarketItem> } | null,
  mode: "interactive" | "confirmed",
): { conflicts: CropConflict[] } | { post: PostMetadata; items: MarketItem[] } {
  const { at, profile } = submission;
  const conflicts: CropConflict[] = [];
  const changes: MarketItem[] = [];
  for (const item of submission.items) {
    const current = previous?.items.get(item.catalogId);
    const price = channel === "shop" ? null : item.price!;
    if (current) {
      if (at <= current.updatedAt || (channel === "crops" && current.price === price)) continue;
      if (mode === "interactive" && price !== null && current.price !== null) {
        conflicts.push({ cropId: item.catalogId, price, previousPrice: current.price });
        continue;
      }
    }
    const change: MarketItem = { catalogId: item.catalogId, price, updatedAt: at };
    if (channel === "shop" && (item.inside ?? current?.inside)) change.inside = true;
    changes.push(change);
  }
  if (conflicts.length) return { conflicts };

  const current = previous?.post;
  const newerProfile = !current || at > current.profileAt;
  return {
    post: {
      profile: newerProfile ? profile : current.profile,
      profileAt: newerProfile ? at : current.profileAt,
      createdAt: current?.createdAt ?? at,
      updatedAt: current && !changes.length ? current.updatedAt : Math.max(current?.updatedAt ?? at, at),
    },
    items: changes,
  };
}

export interface ExistingPost {
  identity: string;
  id: string;
  post: PostMetadata;
  items: ReadonlyMap<number, MarketItem>;
}

export function cropConflictMessage(conflicts: CropConflict[], cropName: (cropId: number) => string): string {
  const listed = conflicts.slice(0, 3);
  const oldPairs = listed.map((c) => `${cropName(c.cropId)} ${c.previousPrice}`).join("、");
  const newPrices = listed.map((c) => c.price).join("、");
  const more = conflicts.length > listed.length ? `（等 ${conflicts.length} 种作物）` : "";
  return `这个星空码/UID 已经报过 ${oldPairs}，你要改成 ${newPrices}${more}。确认要改吗？`;
}
