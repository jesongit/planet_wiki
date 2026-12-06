import { load } from "./wiki";

const codex = load("codex");
const suites = new Map(codex.filter((item) => item.configuredMembers?.length).map((item) => [item.id, item]));
const memberOrder = new Map<number, { suiteId: number; index: number }>();
for (const item of codex) {
  const suiteId = item.configuredSuite?.id;
  if (suiteId === undefined) continue;
  const index = suites.get(suiteId)?.configuredMembers?.findIndex(({ id }) => id === item.id) ?? -1;
  if (index >= 0) memberOrder.set(item.id, { suiteId, index });
}

// 图鉴中的顺序来自套组成员配置，显示编号另用于搜索。
export function compareCodexMembers(a: number, b: number, preferredSuites: readonly number[] = []) {
  const first = memberOrder.get(a);
  const second = memberOrder.get(b);
  if (!first || !second) return Number(!first) - Number(!second) || a - b;
  const firstPriority = preferredSuites.indexOf(first.suiteId);
  const secondPriority = preferredSuites.indexOf(second.suiteId);
  if (firstPriority >= 0 || secondPriority >= 0) {
    const priority = (firstPriority < 0 ? preferredSuites.length : firstPriority)
      - (secondPriority < 0 ? preferredSuites.length : secondPriority);
    if (priority) return priority;
  }
  return first.suiteId - second.suiteId || first.index - second.index || a - b;
}

export function codexSuiteId(id: number) {
  return memberOrder.get(id)?.suiteId;
}
