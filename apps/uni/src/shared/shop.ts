export interface ShopCondition {
  counter: string;
  goals: number[];
  goalIndex: number;
  threshold?: number;
  tasks: { id: number; title?: string }[];
  items: { id: number; name?: string }[];
  chefLevel?: number;
  habitatId?: number;
  requiredTrackers?: number;
}

interface ShopOffer {
  rowId: number;
  groupId: number;
  price: number;
  daily: boolean;
  conditions: ShopCondition[];
}

export interface ShopProduct {
  itemId: number; shelfId: number; shelf: string; name: string; price: number; rowIds: number[];
  icon?: string; href?: string; quality?: { label: string; tier: string }; offers: ShopOffer[];
}

export interface ShopData {
  shelves: { id: number; title: string }[];
  groups: { id: number; shelfId: number; pages: { id: number; daily: boolean }[] }[];
  products: ShopProduct[];
}

export function shopConditionText(condition: ShopCondition) {
  const tasks = condition.tasks.map(task => task.title || `任务 #${task.id}`).join("、");
  const goal = condition.goals[condition.goalIndex];
  switch (condition.counter) {
    case "finishTaskCount": return `完成 ${tasks}（目标 ${goal}）`;
    case "taskStage": return `达到任务阶段 ${tasks}`;
    case "bagItemChange": return `${condition.items.map(item => item.name || `道具 #${item.id}`).join("、")}累计变动 ${goal}`;
    case "chefLevelGreaterOrEqual": return `厨师等级达到 ${condition.chefLevel} 级`;
    case "habitatRestored": return `修复生境 #${condition.habitatId}`;
    case "trackersSatisfiedCount": return `完成 ${condition.requiredTrackers} 项指定目标中的 ${goal} 项`;
    default: return `${condition.counter} · 目标 ${goal}`;
  }
}
