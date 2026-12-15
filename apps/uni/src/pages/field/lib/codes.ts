export interface Offer {
  title: string; code: string; reward: string; expiresAt: string; source: string; deadlineSource: string;
}
export interface Guide { region: string; timeNote: string; steps: string[]; offers: Offer[] }
export function canCopy(offer: Offer, now: number) {
  return Boolean(offer.code.trim()) && now < Date.parse(offer.expiresAt);
}
export function beijing(iso: string) {
  const date = Date.parse(iso);
  if (!Number.isFinite(date)) return '待核实';
  return new Date(date + 8 * 3600000).toISOString().slice(0, 19).replace('T', ' ');
}
export function remaining(iso: string, now: number) {
  const seconds = Math.ceil((Date.parse(iso) - now) / 1000);
  if (!Number.isFinite(seconds)) return '期限待核实';
  if (seconds <= 0) return '已到期';
  const days = Math.floor(seconds / 86400);
  const clock = [Math.floor(seconds / 3600) % 24, Math.floor(seconds / 60) % 60, seconds % 60]
    .map(n => String(n).padStart(2, '0')).join(':');
  return `剩余 ${days ? days + ' 天 ' : ''}${clock}`;
}
