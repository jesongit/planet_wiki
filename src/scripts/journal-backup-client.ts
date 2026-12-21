import {
  BackupError, CODE_PATTERN, REF_PATTERN, SHORT_GROUP, SHORT_ORIGIN, TOKEN_PATTERN, parseBackup, shortLink,
  validJournalProfile, type JournalBackup, type JournalProfile,
} from "../lib/journal-backup.ts";

export function profileText({ nick, starCode, uid }: JournalProfile) {
  return `UID ${uid} · 昵称 ${nick || '未填'} · 星空码 ${starCode || '未填'}`;
}

export function uploadNotice(profile: JournalProfile) {
  return `${profileText(profile)}\n将上传以上信息、图鉴标记和星级，替换该 UID 在本次范围内的备份。保留其他端独有的分组、仅合并分组和焕彩。备份有效期为 30 天，知道 UID 的人都能读取和更新。确认上传并复制链接？`;
}

type TokenReply = { token: string };
interface BackupClient {
  encodeBackup(backup: JournalBackup): Promise<string>;
  decodeBackup(token: string): Promise<JournalBackup>;
  importLinkValue(input: string): string | null;
  postJournalBackup(token: string): Promise<{ code: string; link: string }>;
  journalBackupValue(query: { uid: string } | { ref: string }): Promise<TokenReply>;
  journalShareValue(query: { code: string } | { ref: string }): Promise<TokenReply>;
}

// H5、小程序和旧网页只在传输方式与编解码实现上有区别，UID 和旧码各走自己的接口。
export function journalBackupClient(client: BackupClient) {
  async function uploadJournalBackup(backup: JournalBackup) {
    if (!validJournalProfile(backup.profile)) throw new BackupError("请核对备份中的 UID 和用户信息");
    const uid = backup.profile.uid;
    const token = await client.encodeBackup(backup);
    const reply = await client.postJournalBackup(token);
    if (reply?.code !== uid || reply.link !== shortLink(uid)) throw new BackupError("上传结果与提交的 UID 不匹配，请核对备份");
    return uid;
  }

  async function resolveToken(token: string, source: 'uid' | 'legacy') {
    if (typeof token === 'string' && REF_PATTERN.test(token)) {
      const read = source === 'uid' ? client.journalBackupValue : client.journalShareValue;
      token = (await read({ ref: token }))?.token;
    }
    if (typeof token !== 'string' || !TOKEN_PATTERN.test(token)) throw new BackupError("请输入有效的导入链接或 JSON 备份");
    return client.decodeBackup(token);
  }

  async function resolveUidBackup(uid: string) {
    if (typeof uid !== 'string' || !/^\d{1,20}$/.test(uid)) throw new BackupError("UID 应为 1–20 位数字");
    const reply = await client.journalBackupValue({ uid });
    const backup = await resolveToken(reply?.token, 'uid');
    if (backup.profile?.uid !== uid) throw new BackupError("备份与当前 UID 不匹配");
    return backup;
  }

  async function resolveLegacyShareCode(code: string) {
    if (typeof code !== 'string' || !CODE_PATTERN.test(code)) throw new BackupError("旧分享码格式有误");
    const reply = await client.journalShareValue({ code });
    return resolveToken(reply?.token, 'legacy');
  }

  async function resolveShareInput(input: string) {
    const value = input.trim();
    if (value.startsWith('{') || value.startsWith('[')) return parseBackup(value);
    const uidPrefix = `${SHORT_ORIGIN}/${SHORT_GROUP}/`;
    if (value.startsWith(uidPrefix)) return resolveUidBackup(value.slice(uidPrefix.length));
    if (value.startsWith(SHORT_ORIGIN + '/')) return resolveLegacyShareCode(value.slice(SHORT_ORIGIN.length + 1));
    const token = /^https?:\/\//i.test(value) ? client.importLinkValue(value) ?? '' : value;
    return resolveToken(token, 'legacy');
  }

  return { uploadJournalBackup, resolveUidBackup, resolveLegacyShareCode, resolveShareInput };
}
