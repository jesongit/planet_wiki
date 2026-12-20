import { senderId } from '../../../shared/neighbor-letters.ts';

export function friendDestination(params: { id?: string; q?: string }) {
  const id = senderId(params.id);
  const q = params.q?.trim();
  const search = q ? `q=${encodeURIComponent(q)}` : '';
  return {
    id: id || undefined,
    web: id ? `/neighbors/?id=${id}${search ? `&${search}` : ''}#letters` : '/neighbors/' + (search ? `?${search}` : ''),
    mini: id ? `/pages/neighbors/index?id=${id}&anchor=letters${search ? `&${search}` : ''}`
      : '/pages/neighbors/index' + (search ? `?${search}` : ''),
  };
}
