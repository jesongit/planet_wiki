import type { validateConsignment } from "../../src/lib/consignment.ts";
import { consignmentPeriodChanged, isConsignmentId } from "./consignments.ts";
import { badRequest, HttpError, notFound, readJsonBody } from "./http.ts";
import { shopPeriod } from "./period.ts";
import { pathParam } from "./pipeline.ts";
import type { MarketContext } from "./types.ts";
import { normalizeProfile } from "./validate.ts";

export function requireConsignmentProfile(input: unknown) {
  const profile = normalizeProfile(input);
  if (!profile.ok) throw badRequest(profile.error);
  return profile.value;
}

export async function readConsignmentBody(request: Request): Promise<Record<string, unknown>> {
  const input = await readJsonBody(request);
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    throw new HttpError(400, "INVALID_BODY", "寄售请求格式不正确");
  }
  return input as Record<string, unknown>;
}

function validateEntry(validate: typeof validateConsignment, input: unknown, field: string) {
  const entry = validate(input);
  if (!entry.ok) throw new HttpError(400, "INVALID_FIELD", entry.error, entry.field ? `${field}.${entry.field}` : field);
  return entry.value;
}

export async function requireConsignmentEntry(input: unknown, field: string) {
  const { validateConsignment } = await import("../../src/lib/consignment.ts");
  return validateEntry(validateConsignment, input, field);
}

export async function requireConsignmentEntries(input: unknown) {
  if (!Array.isArray(input) || input.length === 0 || input.length > 30) {
    throw new HttpError(400, "INVALID_FIELD", "每次请提交 1–30 条寄售信息", "entries");
  }
  const { validateConsignment } = await import("../../src/lib/consignment.ts");
  return input.map((entry, index) => validateEntry(validateConsignment, entry, `entries[${index}]`));
}

export function currentConsignmentPeriod(input: unknown, now: number) {
  const period = shopPeriod(now);
  if (input !== undefined && input !== period.period) throw consignmentPeriodChanged();
  return period;
}

export function requireConsignmentId(ctx: MarketContext): string {
  const id = pathParam(ctx, "id");
  if (!isConsignmentId(id)) throw notFound("找不到这条寄售信息");
  return id;
}

export function requireConsignmentOwner(ctx: MarketContext, body: Record<string, unknown>) {
  const id = requireConsignmentId(ctx);
  const profile = requireConsignmentProfile(body.profile);
  const { editToken } = body;
  if (typeof editToken !== "string" || !/^[A-Za-z0-9_-]{32}$/.test(editToken)) {
    throw new HttpError(400, "INVALID_FIELD", "缺少有效的寄售管理凭据", "editToken");
  }
  return { id, profile, editToken };
}
