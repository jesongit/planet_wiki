import { load } from "./wiki";

const codex = load("codex");
const suites = new Map(codex.filter((item) => item.configuredMembers?.length).map((item) => [item.id, item]));
const suiteIds = new Map<number, number>();
for (const item of codex) {
  const suiteId = item.configuredSuite?.id;
  if (suiteId === undefined) continue;
  if (suites.get(suiteId)?.configuredMembers?.some(({ id }) => id === item.id)) {
    suiteIds.set(item.id, suiteId);
  }
}

export function codexSuiteId(id: number) {
  return suiteIds.get(id);
}

export function compareCodexSuites(a: number, b: number) {
  return (codexSuiteId(a) ?? Number.MAX_SAFE_INTEGER) - (codexSuiteId(b) ?? Number.MAX_SAFE_INTEGER);
}
