/**
 * /api/market/* 下未匹配到任何接口时返回 JSON 404
 * （否则 Pages 会回落到静态站的 HTML 404，前端拿不到可解析的错误体）。
 * 注意：Pages 只支持 `[[name]]` 可选通配，`[...name]` 是 Workers 路由的写法，wrangler 会报错。
 */
import { handle, notFoundResponse } from "../../_lib/http.ts";
import type { MarketContext } from "../../_lib/types.ts";

export const onRequest = (_ctx: MarketContext): Promise<Response> => handle(async () => notFoundResponse());
