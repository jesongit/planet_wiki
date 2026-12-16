import { notFoundResponse } from "../../_lib/http.ts";
import type { MarketContext } from "../../_lib/types.ts";
import { handleReaction } from "../../_lib/reaction.ts";

export const onRequestPost = (ctx: MarketContext): Promise<Response> =>
  ctx.env.MARKET_STORAGE === 'legacy' ? handleReaction(ctx, "report") : Promise.resolve(notFoundResponse());
