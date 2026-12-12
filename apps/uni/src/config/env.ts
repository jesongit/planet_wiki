import { legacyOrigin } from "../shared/routes.ts";

let defaultBase = "";
// #ifndef H5
defaultBase = legacyOrigin;
// #endif

export const API_BASE = (import.meta.env?.VITE_API_BASE ?? defaultBase).replace(/\/$/, "");
export const DATA_BASE = (import.meta.env?.VITE_DATA_BASE ?? defaultBase).replace(/\/$/, "");
export const ASSET_BASE = (import.meta.env?.VITE_ASSET_BASE ?? defaultBase).replace(/\/$/, "");
