import { getJournal, postJournal } from '../../_lib/journal-service.ts';

// 已发布的客户端仍使用默认分组。即使旧码全是数字，也不能读写 UID 备份。
export const onRequestPost = postJournal('legacy');
export const onRequestGet = getJournal('legacy');
