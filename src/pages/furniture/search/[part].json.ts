import type { APIRoute } from "astro";
import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { furnitureCatalogCards } from "@/lib/catalog-order";
import { itemQuality } from "@/lib/catalog-quality";
import { furnitureCardShardSize, type FurnitureSearchRow } from "@/lib/furniture-search";
import FurnitureCard from "../_FurnitureCard.astro";

const cards = furnitureCatalogCards();

export function getStaticPaths() {
  return ["index", ...Array.from({ length: Math.ceil(cards.length / furnitureCardShardSize) }, (_, shard) => `cards-${shard}`)]
    .map((part) => ({ params: { part } }));
}

let container: ReturnType<typeof AstroContainer.create> | undefined;
const renderedCards = new Map<number, Promise<string>>();

function renderCard(index: number) {
  let html = renderedCards.get(index);
  if (!html) {
    container ??= AstroContainer.create();
    html = container.then((astro) => astro.renderToString(FurnitureCard, { props: { card: cards[index] } }));
    if (import.meta.env.PROD) renderedCards.set(index, html);
  }
  return html;
}

const entities: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'" };

// 家具卡片使用 Astro 转义的纯文本插值。去掉卡片标签并解码为与 DOM textContent 一致的文本。
function cardText(html: string) {
  const article = html.slice(html.indexOf("<article"), html.lastIndexOf("</article>") + "</article>".length);
  return article.replace(/<!--[\s\S]*?-->|<(?:"[^"]*"|'[^']*'|[^'"<>])*>/g, "")
    .replace(/&(amp|lt|gt|quot|#39);/g, (_, entity: string) => entities[entity])
    .replace(/\r\n?/g, "\n");
}

export const GET: APIRoute = async ({ params }) => {
  if (params.part === "index") {
    const rows = await Promise.all(cards.map(async ({ item, category, filterValues, inCodex }, index): Promise<FurnitureSearchRow> => {
      const quality = itemQuality(item.decorQualityRank);
      const text = [item.en, "", cardText(await renderCard(index))].join(" ").toLowerCase();
      const { subcategory, color, material } = filterValues;
      return [item.id, item.name, category, quality?.label ?? "", quality?.tier ?? "", item.group,
        item.craftable ? 1 : 0, inCodex ? 0 : 1, text, subcategory, color, material];
    }));
    return Response.json(rows);
  }

  const shard = Number(params.part?.slice("cards-".length));
  const start = shard * furnitureCardShardSize;
  const count = Math.min(furnitureCardShardSize, cards.length - start);
  return Response.json(await Promise.all(Array.from({ length: count }, (_, offset) => renderCard(start + offset))));
};
