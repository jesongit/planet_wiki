import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

type Datasets = {
  achievements: typeof import("../../public/data/achievements.json");
  appearance: typeof import("../../public/data/appearance.json");
  cooking: typeof import("../../public/data/cooking.json");
  "cooking-notes": typeof import("../../public/data/cooking-notes.json");
  quests: import("../pages/quests/_quests").QuestData;
  shop: typeof import("../../public/data/shop.json");
  "guide-notes": typeof import("../../public/data/guide-notes.json");
  "weather-routes": typeof import("../../public/data/weather-routes.json");
  codex: { id: number; name: string; en: string; icon: string; description: { zh: string | null } | null; scientific_name_text: { zh: string | null } | null; research_objectives: Record<string, { zh: string | null }>; season_images: { url: string }[] }[];
  creatures: typeof import("../../public/data/creatures.json");
  events: typeof import("../../public/data/events.json");
  furniture: typeof import("../../public/data/furniture.json");
  gardening: typeof import("../../public/data/gardening.json");
  guides: typeof import("../../public/data/guides.json");
  meta: typeof import("../../public/data/meta.json");
  neighbors: typeof import("../../public/data/neighbors.json");
  world: typeof import("../../public/data/world.json");
  materials: Record<string, { name: string; en: string; source: string; sourceDesc?: string; status?: string; icon: string }>;
  "recipe-ingredients": { _status: Record<string, string> } & Record<string,
    { itemId: number; name: string; icon: string }[] | Record<string, string>>;
};

const publicDir = join(process.cwd(), "public");
const cache: Partial<Datasets> = {};
export function load<K extends keyof Datasets>(name: K): Datasets[K] {
  const path = join(publicDir, "data", name + ".json");
  return (cache[name] ??= name === "codex" && !existsSync(path) ? [] : JSON.parse(readFileSync(path, "utf8")));
}

export function asset(path?: string | null) {
  return path ? "/assets/" + path.replace(/^\/?(?:assets\/)?/, "") : undefined;
}

export function avatar(id: number) {
  const neighbor = load("neighbors").find((entry) => entry.npcId === id);
  if (neighbor && "avatar" in neighbor) return neighbor.avatar || undefined;
  if ("clientData" in load("meta")) return undefined;
  const path = "assets/png/UISprite/Load/Social/Img_Common_Npc_Avatar" + String(id).padStart(4, "0") + ".png";
  return existsSync(join(publicDir, path)) ? path : undefined;
}

export function groups<T>(rows: T[], key: (row: T) => string) {
  const result = new Map<string, T[]>();
  for (const row of rows) {
    const group = key(row);
    if (!result.has(group)) result.set(group, []);
    result.get(group)!.push(row);
  }
  return [...result];
}

export function shortRegion(v: string) {
  if (!v) return "";
  return v.replace(/星屿特产$/, "") || v;
}

export function shortWeather(v: string) {
  if (!v) return "";
  return v === "任意天气" ? "任意" : v;
}

export function shortAppliance(v: string) {
  if (!v) return "";
  return v === "通用厨具" ? "通用" : v;
}

export function shortTypeCn(v: string) {
  if (!v) return "";
  if (v === "常规菜谱") return "常规";
  if (v === "初始自带") return "初始";
  return v;
}

export const faq = (entries: { question: string; answer: string }[]) => ({
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: entries.map(({ question, answer }) => ({
    "@type": "Question",
    name: question,
    acceptedAnswer: { "@type": "Answer", text: answer },
  })),
});
