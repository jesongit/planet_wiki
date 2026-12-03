import { load } from "@/lib/wiki";
import { hasOriginalTitle } from "@/lib/quest-title.mjs";

type Chapter = { id: number; title: string; taskIds: number[] };
type Task = {
  id: number; title: string | null; titleStatus: string; description: string | null;
  chapterIds: number[]; nextTaskIds: number[]; steps: { text: (string | null)[] }[];
  rewardGroups: { items: { itemId: number; qty: number }[] }[];
};

export type QuestData = { chapters: Chapter[]; tasks: Task[] };
export const { chapters, tasks } = load("quests");
export const taskById = new Map(tasks.map(task => [task.id, task]));
export const namedTasks = new Map(tasks.flatMap(task => {
  const title = task.title?.trim();
  if (!title || !hasOriginalTitle(task) || /^[(（]?test|待配置|占位/i.test(title)) return [];
  return [[task.id, { ...task, title }] as const];
}));
export const chapterById = new Map(chapters.map(chapter => [chapter.id, chapter]));
export const incoming = new Map<number, number[]>();
for (const task of namedTasks.values()) {
  for (const id of new Set(task.nextTaskIds)) {
    if (!incoming.has(id)) incoming.set(id, []);
    incoming.get(id)!.push(task.id);
  }
}
