import { buildSiteSearchIndex } from "@/lib/site-search-index";

export const prerender = true;

export function GET() {
  return Response.json(buildSiteSearchIndex());
}
