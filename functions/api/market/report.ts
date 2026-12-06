import type { MarketContext } from "../../_lib/types.ts";
import { handleReaction } from "../../_lib/reaction.ts";

export const onRequestPost = (ctx: MarketContext): Promise<Response> => handleReaction(ctx, "report");
