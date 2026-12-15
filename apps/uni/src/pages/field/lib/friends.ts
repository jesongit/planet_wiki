import { senderId } from '../../../shared/neighbor-letters.ts';

export function friendDestination(params: { id?: string; q?: string }) {
  const id = senderId(params.id);
  const q = params.q?.trim();
  const search = q ? `q=${encodeURIComponent(q)}` : '';
  return {
    id: id || undefined,
    web: (id ? `/neighbors/${id}/` : '/neighbors/') + (search ? `?${search}` : '') + (id ? '#letters' : ''),
    mini: id ? `/pages/neighbors/detail?id=${id}&anchor=letters${search ? `&${search}` : ''}`
      : '/pages/neighbors/index' + (search ? `?${search}` : ''),
  };
}
