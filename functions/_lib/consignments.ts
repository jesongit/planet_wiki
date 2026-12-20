import type { ConsignmentInput, ConsignmentSizeTag } from "../../src/lib/consignment.ts";
import { HttpError } from "./http.ts";
import type { Publisher } from "./types.ts";

export interface ConsignmentListing {
  id: string;
  period: string;
  profile: Publisher;
  entry: ConsignmentInput;
  createdAt: number;
  updatedAt: number;
}

export interface ConsignmentGroupKey {
  key: string;
  itemId: number;
  sizeTag: ConsignmentSizeTag | "";
  shiny: 0 | 1;
}

export interface ConsignmentQuoteCursor {
  period: string;
  key: string;
  price: number;
  updatedAt: number;
  id: string;
}

export function consignmentPeriodChanged(): HttpError {
  return new HttpError(409, "PERIOD_CHANGED", "寄售架已刷新，请重新载入后再操作");
}

export function isConsignmentId(id: string): boolean {
  return /^[A-Za-z0-9_-]{16}$/.test(id);
}
