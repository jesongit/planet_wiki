import { load } from "@/lib/wiki";
import { lookupItem } from "../shop/_items";

export function GET() {
  return Response.json({
    shop: load("shop").rows.flatMap(({ rowId, itemId }) => {
      const name = lookupItem(itemId)?.name;
      return name ? [{ rowId, itemId, name }] : [];
    }),
  });
}
