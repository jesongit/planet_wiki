import { fetchJson } from "./http";

import type { SupplementalCatalogKind } from "../../../../src/lib/supplemental-catalogs";

type ChunkKind = "furniture" | "appearance";
type DataKey = "home" | "searchIndex" | "creatures" | "cooking" | "neighbors" | "gardening"
  | "achievements" | "events" | "world" | "shop" | "furnitureSets" | "furnitureIndex"
  | "appearanceSets" | "appearanceIndex" | "starseaTravel" | "cultivation" | "cookingValue" | "decoration"
  | "consignmentCatalog" | "actions" | "bazaar-shop" | "design-cards" | "loomix-shopping" | SupplementalCatalogKind;

interface Manifest {
  schemaVersion: 1;
  dataVersion: string;
  hash: string;
  basePath: string;
  files: Record<DataKey, string> & Record<`${ChunkKind}Chunks`, string[]>;
}

const requests = new Map<string, Promise<unknown>>();

function cachedJson<T>(path: string): Promise<T> {
  let request = requests.get(path);
  if (!request) {
    request = fetchJson<T>(path).catch(error => {
      requests.delete(path);
      throw error;
    });
    requests.set(path, request);
  }
  return request as Promise<T>;
}

export function loadManifest() {
  return cachedJson<Manifest>("/data/manifest.json");
}

export async function loadVersionedData<T>(key: DataKey) {
  const { basePath, files } = await loadManifest();
  return cachedJson<T>(`${basePath}/${files[key]}`);
}

export async function loadChunk<T>(kind: ChunkKind, chunkIndex: number) {
  const { basePath, files } = await loadManifest();
  const chunk = files[`${kind}Chunks`][chunkIndex];
  if (!chunk) throw new RangeError(`未知数据分块 ${kind} ${chunkIndex}`);
  return cachedJson<T>(`${basePath}/${chunk}`);
}
