// Public, read-only listings live in memory only. Never persist profiles, tokens or queries.
type Snapshot = { value: unknown; received: number; expires: number; server?: number };
const snapshots = new Map<string, Snapshot>();
const inFlight = new Map<string, Promise<unknown>>();
const displayAge = 60_000;
const reuseAge = 10_000;

export function invalidateMarkets() {
  snapshots.clear();
  inFlight.clear();
}

export function snapshot<T>(key: string, maxAge = displayAge, validate?: (value: unknown) => value is T): T | undefined {
  const hit = snapshots.get(key);
  if (!hit) return;
  const now = Date.now();
  const age = now - hit.received;
  if (age < 0 || now >= hit.expires || (validate && !validate(hit.value))) { snapshots.delete(key); return; }
  if (age >= maxAge) return;
  if (hit.server === undefined) return hit.value as T;
  return { ...(hit.value as object), now: new Date(hit.server + age).toISOString() } as T;
}

export function marketRead<T>(key: string, load: () => Promise<T>, fresh = false, parent?: string, validate?: (value: unknown) => value is T): Promise<T> {
  if (!fresh) {
    const pending = inFlight.get(key);
    if (pending) return pending as Promise<T>;
    const hit = snapshot<T>(key, reuseAge, validate);
    if (hit !== undefined) return Promise.resolve(hit);
  } else snapshots.delete(key);
  const dependency = parent ? snapshots.get(parent) : undefined;
  const started = Date.now();
  const request = load().then(value => {
    if (inFlight.get(key) !== request || (parent && (!dependency || dependency !== snapshots.get(parent)))) return value;
    const received = Date.now();
    const { now, resetAt } = value as { now?: string; resetAt?: string };
    const server = now ? Date.parse(now) : undefined;
    // A quote page inherits the exact lifetime of its index. Use server time to
    // avoid crossing a reset on devices whose clock is ahead or behind.
    const expires = dependency?.expires ?? Math.min(received + displayAge,
      started + Date.parse(resetAt ?? '') - (server ?? NaN));
    if (!parent) {
      for (const child of [...snapshots.keys(), ...inFlight.keys()]) {
        if (child.startsWith(key + '#')) { snapshots.delete(child); inFlight.delete(child); }
      }
    }
    if (expires > received) {
      snapshots.delete(key);
      if (snapshots.size >= 16) snapshots.delete(snapshots.keys().next().value!);
      snapshots.set(key, { value, server, received, expires });
    }
    return value;
  }).finally(() => { if (inFlight.get(key) === request) inFlight.delete(key); });
  inFlight.set(key, request);
  return request;
}
