import { fieldGuides } from '../../../../src/lib/field-guides.ts';
import type { DataKey } from './data';
import { resolveLegacyPath } from './routes.ts';

type EntryKey = DataKey | 'creaturesIndex' | 'neighborsIndex';

// 直达页面和站内切换共用相同首屏清单。不按目录猜测详情分片，也不预取可选标签页。
export function webEntry(path: string) {
  const route = resolveLegacyPath(path);
  if (!route) return;
  const [base, query] = route.split('#', 1)[0].split('?');
  const [, , kind, page] = base.split('/');
  const module = `pages-${kind}-${page === 'index' ? kind : page}`;
  const keys: EntryKey[] = [];
  switch (kind) {
    case 'index': keys.push('home'); break;
    case 'field': {
      const guide = fieldGuides.find(({ slug }) => slug === page);
      if (guide && !['season', 'uses', 'friends'].includes(page)) keys.push(guide.key);
      break;
    }
    case 'catalog': keys.push(new URLSearchParams(query).get('view') as DataKey); break;
    case 'starsea-travel': keys.push('starseaTravel'); break;
    case 'cooking': keys.push('cooking', 'cookingValue'); break;
    case 'guides': if (page === 'decoration') keys.push('decoration'); break;
    case 'gardening': if (page !== 'cultivation') keys.push('gardening'); break;
    case 'gathering': keys.push('gardening'); break;
    case 'creatures': case 'neighbors': keys.push(page === 'index' ? `${kind}Index` : kind); break;
    case 'furniture': case 'appearance': keys.push(page === 'index' ? `${kind}Index` : `${kind}Sets`); break;
    case 'about': case 'mutual': case 'errors': break;
    default: keys.push(kind as DataKey);
  }
  return { module, keys };
}
