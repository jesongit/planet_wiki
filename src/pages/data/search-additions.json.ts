import { load } from "@/lib/wiki";
import { namedTasks } from "../quests/_quests";
import { lookupItem } from "../shop/_items";

export function GET() {
  return Response.json({
    quests: [...namedTasks.values()].map(({ id, title }) => ({ id, title })),
    notes: load("guide-notes").map(({ id, topic, statement }) => ({ id, topic, statement })),
    shop: load("shop").rows.flatMap(({ rowId, itemId }) => {
      const name = lookupItem(itemId)?.name;
      return name ? [{ rowId, itemId, name }] : [];
    }),
  });
}
