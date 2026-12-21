import type { JournalProfile } from './journal-backup.ts';

export const journalProfileKey = 'pp_wiki_journal_profile';
export const marketHistoryKey = 'pp_wiki_market_profiles';

function fields(value: unknown): JournalProfile | undefined {
  if (!value || typeof value !== 'object') return;
  const { nick, starCode, uid } = value as Partial<JournalProfile>;
  if (typeof nick === 'string' && typeof starCode === 'string' && typeof uid === 'string') {
    return { nick, starCode, uid };
  }
}

export function journalProfile(saved: unknown, current: JournalProfile, history: unknown): JournalProfile {
  // 用户主动清空也是一次编辑，不能再用最近发布的名片覆盖。
  const edited = fields(saved);
  if (edited) return edited;
  const accounts = new Map<string, JournalProfile>();
  for (const row of [current, ...(Array.isArray(history) ? history : [])]) {
    const card = fields(row);
    if (!card) continue;
    const uid = card.uid.trim();
    const starCode = card.starCode.trim();
    if (!uid && !starCode) continue;
    const id = uid ? `u:${uid}` : `s:${starCode.toLowerCase()}`;
    if (!accounts.has(id)) accounts.set(id, { nick: card.nick.trim(), starCode, uid });
    if (accounts.size > 1) break;
  }
  return accounts.size === 1 ? accounts.values().next().value! : { nick: '', starCode: '', uid: '' };
}
