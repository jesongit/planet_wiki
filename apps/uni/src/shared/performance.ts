type Fields = Record<string, string | number | boolean>;
type PerfEvent = { name: string; time: number; detail: Fields };
const recent: PerfEvent[] = [];
let observer: ((event: PerfEvent) => void) | undefined;

/** Small, in-memory diagnostics only. Never include queries, item IDs or account data. */
export function recordPerf(name: string, detail: Fields = {}) {
  const event = { name, detail, time: Date.now() };
  if (recent.length >= 200) recent.splice(0, 50);
  recent.push(event);
  observer?.(event);
}

export function observePerformance(callback: (event: PerfEvent) => void) {
  observer = callback;
}

export function performanceSnapshot() {
  return recent.map(({ name, time, detail }) => ({ name, time, detail: { ...detail } }));
}
