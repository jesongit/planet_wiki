import { getJournal, postJournal } from '../../_lib/journal-service.ts';

export const onRequestPost = postJournal('uid');
export const onRequestGet = getJournal('uid');
