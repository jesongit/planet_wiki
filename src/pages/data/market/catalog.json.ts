import { buildMarketCatalog } from "@/lib/market-catalog";

/** 构建期生成 /data/market/catalog.json（互助频道词表，见 docs/mutual-market-plan.md §2）。 */
export function GET() {
  return Response.json(buildMarketCatalog());
}
