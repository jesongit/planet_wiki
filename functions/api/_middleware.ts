type ApiContext = { env: { PREVIEW_API_LOCKED?: string }; request: Request; next(): Promise<Response> };

// 读榜也可能建表或回填缓存。预览绑定确认隔离前仅放行纯计算的周期查询。
export function onRequest({ env, request, next }: ApiContext) {
  if (env.PREVIEW_API_LOCKED !== '1') return next();
  if (request.method === 'GET' && new URL(request.url).pathname === '/api/market/state') return next();
  return Response.json({ error: { code: 'PREVIEW_API_LOCKED', message: '预览环境尚未配置独立存储，暂不开放此接口' } },
    { status: 503, headers: { 'Cache-Control': 'no-store' } });
}
