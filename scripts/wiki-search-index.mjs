import { fieldGuides } from "../src/lib/field-guides.ts";
import { sections } from "../src/lib/navigation.ts";
import { supplementalAlias } from "../src/lib/supplemental-catalogs.ts";
import Pinyin from "tiny-pinyin";
import { catalogSearchHref } from "../src/lib/catalog-search.ts";
import { catalogPageHref, catalogPageSize } from "../src/lib/catalog-page.ts";
import { starseaIslandHref, starseaListPath, starseaMapPath } from "../src/lib/starsea-travel.ts";
import { creatureDetailUrl, creaturePage, resolveLegacyPath } from "../apps/uni/src/shared/routes.ts";

export function buildSearchIndex({ creatures, cooking, furniture, appearance, gardening, neighbors, events, world, achievements, shop, avatar, supplemental, starseaTravel }) {
  const index = [];
  const page = (section, id, view = "detail") => `/pages/${section}/${view}?id=${encodeURIComponent(id)}`;
  function add(kind, id, name, href, uniPath, { en, sub, displayNumber, itemId, icon, aliases } = {}) {
    const parts = Pinyin.parse(name);
    const normalize = text => text.toLowerCase().replace(/[^a-z0-9]/g, "");
    const initials = normalize(parts.map(({ type, target }) => type === 2 ? target[0] : target).join(""));
    const full = normalize(parts.map(({ target }) => target).join(""));
    index.push({
      id, kind, name, en: en || undefined, py: initials === full ? full : `${initials} ${full}`,
      sub: sub || undefined, aliases, displayNumber, itemId, icon: icon || undefined, href, uniPath: resolveLegacyPath(href) ?? uniPath,
    });
  }

  for (const { id, name, en, icon, cat, creatureDisplayNumber } of creatures) {
    add("creature", id, name, creatureDetailUrl(id), creaturePage(id), {
      en, icon, sub: cat, displayNumber: creatureDisplayNumber?.number,
    });
  }
  for (const { id, name, en, icon, appliance } of cooking.recipes) {
    add("recipe", id, name, `/cooking/#recipe-${id}`, page("cooking", id, "index"), { en, icon, sub: appliance });
  }
  for (const { id, name, icon } of cooking.otherFoods) {
    add("other-food", id, name, `/cooking/#food-${id}`, page("cooking", id, "index") + "&kind=other-food", { icon });
  }
  for (const [kind, { items, sets }] of [["furniture", furniture], ["appearance", appearance]]) {
    const ordered = items.toSorted((a, b) => Number(b.inHomepageCodex) - Number(a.inHomepageCodex) || a.id - b.id);
    for (const [index, { id, name, en, icon, setName }] of ordered.entries()) {
      const href = catalogPageHref(kind, Math.floor(index / catalogPageSize) + 1) + `#item-${id}`;
      add(kind, id, name, href, page(kind, id), { en, icon, sub: setName });
    }
    for (const { id, name, en, icon } of sets) {
      add(`${kind}-set`, id, name, `/${kind}/sets/${id}/`, page(kind, id, "set"), { en, icon });
    }
  }
  for (const { seedId, seedName, icon, variants } of gardening.crops) {
    add("crop", seedId, seedName, `/gardening/crops/#crop-${seedId}`, page("gardening", seedId, "crops"), { icon });
    for (const { plantId, fruitName, plantName, icon, form } of variants) {
      const name = fruitName || plantName;
      add("crop-variant", plantId, name, catalogSearchHref("/gardening/crops/", name),
        page("gardening", seedId, "crops") + `&variant=${plantId}`, { icon, sub: form });
    }
  }
  for (const { plantId, plantName, icon } of gardening.flowers) {
    add("flower", plantId, plantName, catalogSearchHref("/gardening/flowers/", plantName),
      page("gardening", plantId, "flowers"), { icon });
  }
  for (const { id, name, en, icon, category } of gardening.gathering) {
    add("gathering", id, name, catalogSearchHref("/gathering/", name), page("gathering", id), { en, icon, sub: category });
  }
  for (const { seedId, seedName, icon } of gardening.chains) {
    add("growth-chain", seedId, seedName, catalogSearchHref("/gardening/chains/", seedName),
      page("gardening", seedId, "chains"), { icon });
  }
  for (const { npcId, name, en } of neighbors) {
    add("neighbor", npcId, name, `/neighbors/?id=${npcId}`, page("neighbors", npcId, "index"), { en, icon: avatar(npcId) });
  }
  for (const { id, name, minor } of achievements) {
    add("achievement", id, name, `/achievements/#achievement-${id}`, page("achievements", id, "index"), { sub: minor });
  }
  for (const [kind, entries] of [["event", events.activities], ["milestone", events.milestones]]) {
    for (const { id, title, coverImage, category } of entries) {
      add(kind, id, title, `/#${id}`, page("events", id, "index") + `&kind=${kind}`, { icon: coverImage, sub: category });
    }
  }
  add("world-season", "season", world.season.name, "/world/", "/pages/world/index");
  for (const { id, title, titleEn, volume, photoImage, cardImage } of world.season.chapters) {
    add("world-chapter", id, title, `/world/#chapter-${id}`, page("world", id, "index") + "&kind=chapter",
      { en: titleEn, sub: volume, icon: photoImage || cardImage });
  }
  for (const { id, name, nameEn, theme, images } of world.islands) {
    add("world-island", id, name, `/world/#island-${id}`, page("world", id, "index") + "&kind=island",
      { en: nameEn, sub: theme, icon: images[0]?.url });
  }
  for (const { id, name, titleEn, images } of world.activities) {
    add("world-activity", id, name, `/world/#activity-${id}`, page("world", id, "index") + "&kind=activity",
      { en: titleEn, icon: images[0]?.url });
  }
  for (const { channel, items } of world.tvShopping) {
    for (const { id, name, icon, anchor } of items) {
      add("world-tv", anchor, name, `/world/#${anchor}`, page("world", id, "index") + "&kind=tv", { icon, sub: channel });
    }
  }
  for (const { itemId, shelfId, name, icon, shelf, rowIds } of shop) {
    add("shop", `${itemId}:${shelfId}`, name, catalogSearchHref("/shop/", name),
      page("shop", rowIds[0], "index"), { icon, sub: shelf });
  }
  const titles = new Map(sections.map(([name, href]) => [href, name]));
  for (const [kind, entries] of Object.entries(supplemental)) {
    const href = "/" + kind + "/";
    for (const { id, name, en, icon, anchor, category, channel } of entries) {
      add(kind, kind === "loomix-shopping" ? anchor : id, name, href + "#" + anchor, undefined,
        { en, icon, itemId: typeof id === "number" ? id : undefined, sub: channel || category || titles.get(href),
          aliases: supplementalAlias(kind, id, name) });
    }
  }
  for (const { id, name, nameEn, region, zone, islandType, themeRaw } of starseaTravel.islands) {
    const sub = [...new Set([region, zone, islandType, themeRaw].filter(Boolean))].join(" · ");
    add("starsea-island", id, name, starseaIslandHref(id), undefined, { en: nameEn, sub });
  }
  add("page", "/guides/", titles.get("/guides/"), "/guides/");
  for (const { slug, title, entryHref, group, aliases } of fieldGuides) {
    if (slug !== "codes") add("page", entryHref, title, entryHref, undefined, { sub: group, aliases });
  }
  titles.set(starseaListPath, "岛屿列表");
  for (const href of ["/guides/appraisal/", "/guides/decoration/", "/gardening/cultivation/", starseaMapPath, starseaListPath,
    "/mutual/", ...Object.keys(supplemental).map(kind => "/" + kind + "/")]) {
    add("page", href, titles.get(href), href);
  }
  return index;
}
