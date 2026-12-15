import { senderId } from '../../shared/neighbor-letters.ts';

export interface Letter { id: number; title: string; body: string }
export interface Correspondent { npcId: number; name: string; letterCount?: number; letters?: Letter[] }
export interface Friends { residents: (Correspondent & { letters: Letter[] })[] }

export function hasLetters(person: Correspondent) {
  return (person.letters?.length ?? person.letterCount ?? senderId(person.npcId)) > 0;
}

export async function readLetters(person: Correspondent, load: () => Promise<Friends>) {
  // 新详情已包含同一批正文。只有旧版详情或不带正文的列表需要专题数据。
  if (person.letters) return person.letters;
  const { residents } = await load();
  return residents.find(row => row.npcId === person.npcId && row.name === person.name)?.letters ?? [];
}

// 按已逐封核对的正文场景归档。信中提到的天数不能视为实际解锁要求。
function topic(id: number) {
  if ([2001, 2002, 2004, 2005, 2006, 2007, 3402, 3403, 3404, 3405, 3406].includes(id)) return '背包已满';
  if (id >= 3104 && id <= 3139) return '礼物回赠';
  if ([3410, 3415, 3416].includes(id)) return '到访邀请';
  if (id >= 3501 && id <= 3516) return '你的生日';
  if (id >= 8100 && id <= 8121) return '友邻生日';
  if (id >= 4001 && id <= 4011) return '整理房间';
  if ([60, 63, 66].includes(Math.floor(id / 100)) && id % 100 < 10) return '相识纪念';
  return '其他来信';
}

export function groupLetters(letters: Letter[], query = '') {
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const content = new Set<string>();
  const groups = new Map<string, Letter[]>();
  for (const letter of letters) {
    const title = topic(letter.id);
    if (!letter.body.trim()) continue;
    if (terms.length && !terms.every(term => `${title} ${letter.title} ${letter.body}`.toLowerCase().includes(term))) continue;
    // 艾莎莎尼 5004/5005 同题同文只展示一次；幻雪 2001/2002 等同题异文需分别保留。
    const key = JSON.stringify([letter.title, letter.body]);
    if (content.has(key)) continue;
    content.add(key);
    if (!groups.has(title)) groups.set(title, []);
    groups.get(title)!.push(letter);
  }
  return [...groups].map(([title, rows]) => {
    const items = rows.map(item => {
      const same = rows.filter(row => row.title === item.title);
      const label = same.length > 1 ? `${item.title} · ${same.indexOf(item) + 1}` : item.title;
      return { ...item, label };
    });
    return { title, items };
  });
}
