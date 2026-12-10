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

export interface MergeCounts {
  inserted: number;
  merged: number;
  skipped: number;
}

/** 玩家与同步共用。一个提交的条目使用同一 at，未确认的价格冲突会拒绝整次提交。 */
export function mergePost(
  channel: MarketChannel,
  submission: MarketSubmission,
  previous: { post: PostMetadata; items: ReadonlyMap<number, MarketItem> } | null,
  mode: "interactive" | "confirmed" | "batch",
): { conflicts: CropConflict[] } | { post: PostMetadata; items: MarketItem[]; counts: MergeCounts } {
  const { at, profile } = submission;
  const conflicts: CropConflict[] = [];
  const changes: MarketItem[] = [];
  const counts: MergeCounts = { inserted: 0, merged: 0, skipped: 0 };
  for (const item of submission.items) {
    const current = previous?.items.get(item.catalogId);
    const price = channel === "shop" ? null : item.price!;
    if (!current) {
      counts.inserted++;
    } else if (at <= current.updatedAt || (channel === "crops" && current.price === price)) {
      counts.skipped++;
      continue;
    } else if (mode === "interactive" && price !== null && current.price !== null) {
      conflicts.push({ cropId: item.catalogId, price, previousPrice: current.price });
      continue;
    } else {
      counts.merged++;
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
    counts,
  };
}

export interface ExistingPost {
  identity: string;
  id: string;
  post: PostMetadata;
  items: ReadonlyMap<number, MarketItem>;
}

export interface PostUpsert {
  identity: string;
  id: string;
  post: PostMetadata;
}

/** 接收已校验的提交；null 代表校验失败。新 ID 由调用方提供，规划过程不读写外部状态。 */
export function planSubmissions(
  channel: MarketChannel,
  submissions: readonly (MarketSubmission | null)[],
  existing: readonly ExistingPost[],
  newIds: ReadonlyMap<string, string>,
  mode: "interactive" | "confirmed" | "batch" = "batch",
) {
  const stats = { inserted: 0, merged: 0, skipped: 0, invalid: 0 };
  const previous = new Map(existing.map((row) => [row.identity, row]));
  const planned = new Map<string, PostUpsert & { items: Map<number, MarketItem>; changes: Map<number, MarketItem> }>();
  for (const submission of submissions) {
    if (!submission) {
      stats.invalid++;
      continue;
    }
    const identity = identityKey(submission.profile);
    const current = planned.get(identity) ?? previous.get(identity);
    const result = mergePost(channel, submission, current ?? null, mode);
    if ("conflicts" in result) return result;
    stats.inserted += result.counts.inserted;
    stats.merged += result.counts.merged;
    stats.skipped += result.counts.skipped;
    const id = current?.id ?? newIds.get(identity);
    if (!id) throw new Error("同步合并缺少新发布 ID");
    const state = planned.get(identity) ?? { identity, id, post: result.post, items: new Map(current?.items), changes: new Map() };
    state.post = result.post;
    for (const item of result.items) {
      state.items.set(item.catalogId, item);
      state.changes.set(item.catalogId, item);
    }
    planned.set(identity, state);
  }

  const postsToUpsert: PostUpsert[] = [];
  const itemsToUpsert: (MarketItem & { postId: string })[] = [];
  for (const { identity, id, post, changes } of planned.values()) {
    const original = previous.get(identity)?.post;
    if (!original || post.profileAt !== original.profileAt || post.updatedAt !== original.updatedAt) {
      postsToUpsert.push({ identity, id, post });
    }
    for (const item of changes.values()) itemsToUpsert.push({ ...item, postId: id });
  }
  return { postsToUpsert, itemsToUpsert, stats, postId: planned.values().next().value?.id };
}

export function cropConflictMessage(conflicts: CropConflict[], cropName: (cropId: number) => string): string {
  const listed = conflicts.slice(0, 3);
  const oldPairs = listed.map((c) => `${cropName(c.cropId)} ${c.previousPrice}`).join("、");
  const newPrices = listed.map((c) => c.price).join("、");
  const more = conflicts.length > listed.length ? `（等 ${conflicts.length} 种作物）` : "";
  return `这个星空码/UID 已经报过 ${oldPairs}，你要改成 ${newPrices}${more}。确认要改吗？`;
}
