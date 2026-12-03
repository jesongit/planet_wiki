/** @param {{ titleStatus: string, title: string | null }} task */
export function hasOriginalTitle(task) {
  return task.titleStatus === "原文" && Boolean(task.title?.trim());
}
