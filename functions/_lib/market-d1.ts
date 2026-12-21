import type { D1Database, KVNamespace } from '@cloudflare/workers-types';
import { sha256Hex } from './crypto.ts';
import { assertRateLimit, HttpError, RATE_LIMIT_MAX, RATE_LIMIT_WINDOW_MS } from './http.ts';
import { cropPeriod, shopPeriod } from './period.ts';

// Production writes require D1. The KV-only branch supports existing local fixtures.
export type MarketStore = D1Market | KVNamespace;
const table = 'planet_market_v2';
const publicKey = (channel: string, period: string) => `market:public:v1:${channel}:${period}`;

// Stream the decoder across boundaries so emoji and CJK characters cannot be split.
export function snapshotParts(text: string) {
  const bytes = new TextEncoder().encode(text);
  const decoder = new TextDecoder('utf-8', { fatal: true });
  const parts: string[] = [];
  const size = 900 * 1024;
  for (let i = 0; i < bytes.length; i += size) {
    parts.push(decoder.decode(bytes.subarray(i, i + size), { stream: i + size < bytes.length }));
  }
  return parts;
}

export async function snapshotDigest(db: D1Database, channel: string, period: string): Promise<string | null> {
  return db.prepare(`SELECT payload FROM ${table} WHERE bucket=? AND part=-1`)
    .bind(publicKey(channel, period)).first<string>('payload');
}

export async function saveSnapshot(db: D1Database, channel: string, period: string, resetAt: number, text: string) {
  const bucket = publicKey(channel, period);
  const hash = await sha256Hex(text);
  const previous = await snapshotDigest(db, channel, period);
  if (previous === hash) return false;
  // D1 batch is one transaction. A single ordered SELECT sees either full version.
  const parts = snapshotParts(text);
  await db.batch([
    db.prepare(`DELETE FROM ${table} WHERE bucket=? AND part>=?`).bind(bucket, parts.length),
    ...[hash, ...parts].map((part, i) => db.prepare(`INSERT INTO ${table}(bucket,part,payload,expires) VALUES(?,?,?,?)
      ON CONFLICT(bucket,part) DO UPDATE SET payload=excluded.payload WHERE payload<>excluded.payload`)
      .bind(bucket, i - 1, part, resetAt + 300000)),
    db.prepare(`DELETE FROM ${table} WHERE rowid IN (SELECT rowid FROM ${table} WHERE expires<? LIMIT 64)`).bind(Date.now()),
  ]);
  return true;
}

export class D1Market {
  readonly db: D1Database;
  private readonly transition?: { kv?: KVNamespace };
  private started?: Promise<number>;
  constructor(db: D1Database, transition?: { kv?: KVNamespace }) {
    this.db = db;
    this.transition = transition;
  }

  // 所有节点共用一次切换时间。标记不能被周期清理删除，否则下次冷启动会再次开启 KV。
  private async transitionTime() {
    const bucket = 'market:transition:kv-to-d1:20261221';
    const select = this.db.prepare(`SELECT payload FROM ${table} WHERE bucket=? AND part=-1`).bind(bucket);
    let value = await select.first<string>('payload');
    if (value === null) {
      const [, stored] = await this.db.batch<{payload:string}>([
        this.db.prepare(`INSERT OR IGNORE INTO ${table}(bucket,part,payload,expires) VALUES(?,-1,?,?)`)
          .bind(bucket, String(Date.now()), Number.MAX_SAFE_INTEGER),
        select,
      ]);
      value = stored.results[0]?.payload;
    }
    const at = Number(value);
    if (!Number.isSafeInteger(at) || at <= 0) throw new HttpError(503, 'NOT_CONFIGURED', '市场切换时间异常');
    return at;
  }

  async legacyPlayers(channel: string, period: string) {
    if (!this.transition) return;
    const at = await (this.started ??= this.transitionTime());
    const resolve = channel === 'crops' ? cropPeriod : shopPeriod;
    const first = resolve(at);
    if (period !== first.period || Date.now() >= Date.parse(first.resetAt)) return;
    if (!this.transition.kv) throw new HttpError(503, 'NOT_CONFIGURED', '过渡期市场投稿存储尚未配置');
    return this.transition.kv;
  }

  private async parts(bucket: string) {
    const { results, meta } = await this.db.prepare(`SELECT payload FROM ${table} WHERE bucket=? AND part>=0 ORDER BY part`)
      .bind(bucket).all<{payload: string}>();
    if (meta.rows_read > 20) console.warn('[market] read budget', { rows: meta.rows_read });
    return results.map(row => row.payload);
  }

  async snapshot<T>(channel: string, period: string): Promise<T | null> {
    const parts = await this.parts(publicKey(channel, period));
    return parts.length ? JSON.parse(parts.join('')) : null;
  }

  // Immutable player events are packed by channel and period. SQLite appends inside
  // one statement; two concurrent writers never replace each other's changes.
  async append(bucket: string, id: string, text: string, expires: number) {
    if (!/^[a-zA-Z0-9_:-]{1,180}$/.test(id)) throw new Error('Invalid event id');
    const path = `$."${id}"`;
    await this.db.prepare(`INSERT INTO ${table}(bucket,part,payload,expires)
      VALUES(?1,COALESCE((SELECT part + (length(CAST(payload AS BLOB)) >= 1200000)
        FROM ${table} WHERE bucket=?1 ORDER BY part DESC LIMIT 1),0),json_object(?2,json(?3)),?4)
      ON CONFLICT(bucket,part) DO UPDATE SET payload=json_insert(payload,?5,json(?3))
      WHERE json_type(payload,?5) IS NULL`).bind(bucket, id, text, expires, path).run();
  }

  async events<T>(bucket: string): Promise<Map<string,T>> {
    const result = new Map<string,T>();
    for (const page of await this.parts(bucket)) {
      for (const [id, value] of Object.entries(JSON.parse(page) as Record<string,T>)) result.set(id, value);
    }
    return result;
  }

  async limit(scope: string, identity: string) {
    const now = Date.now();
    const bucket = Math.floor(now / RATE_LIMIT_WINDOW_MS);
    const expires = (bucket + 1) * RATE_LIMIT_WINDOW_MS;
    const actor = `${scope}:${bucket}:${await sha256Hex(identity)}`;
    const [record] = await this.db.batch<{hits:number}>([
      this.db.prepare(`INSERT INTO planet_limit_v2(actor,hits,expires) VALUES(?,1,?)
        ON CONFLICT(actor) DO UPDATE SET hits=hits+1 WHERE hits<? RETURNING hits`).bind(actor, expires, RATE_LIMIT_MAX),
      this.db.prepare('DELETE FROM planet_limit_v2 WHERE rowid IN (SELECT rowid FROM planet_limit_v2 WHERE expires<=? LIMIT 8)').bind(now),
      this.db.prepare(`DELETE FROM ${table} WHERE rowid IN (SELECT rowid FROM ${table} WHERE expires<=? LIMIT 8)`).bind(now),
    ]);
    const count = record.results[0]?.hits ?? RATE_LIMIT_MAX + 1;
    assertRateLimit({ allowed: count <= RATE_LIMIT_MAX, count, retryAfterSec: Math.ceil((expires-now)/1000) });
  }
}
