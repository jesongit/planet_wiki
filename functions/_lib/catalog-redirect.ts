// 不指定片段，浏览器会沿用旧链接的 #letters 等定位信息。
export function redirectCatalogEntry(ctx: { request: Request; next: () => Promise<Response> }) {
  const url = new URL(ctx.request.url);
  const match = /^\/(creatures|neighbors)\/(\d+)\/?$/.exec(url.pathname);
  if (!match || !['GET','HEAD'].includes(ctx.request.method)) return ctx.next();
  url.pathname = `/${match[1]}/`;
  url.searchParams.set('id', match[2]);
  return Response.redirect(url.href, 301);
}
