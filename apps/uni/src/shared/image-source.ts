import { invalidateImage, requestImage } from './image-cache.ts';
import { thumbnailFor } from './thumbnails.ts';
import { firstIconFor } from './first-icons.ts';
import { recordPerf } from './performance.ts';

// uni-app forwards the virtual host's classes to the native component in ahc.
export interface ImageScope {
  properties?: { ahc?: string };
  createIntersectionObserver?: (options: { thresholds: number[] }) => UniNamespace.IntersectionObserver;
}
const icons = new Set([
  'set-cover-img', 'catalog-icon', 'pill-icon', 'catalog-price-icon', 'market-orb-image', 'journal-icon', 'thumb-sm',
  'shop-seed-icon', 'dish-image', 'market-price-icon', 'ingredient-image', 'design-item-icon',
  'material-image', 'flower-image', 'wiki-thumb', 'neighbor-gift-icon', 'search-entry-icon',
  'official-star-bullet', 'progress-card-star', 'btn-corner-star',
]);

function isIcon(scope: ImageScope | undefined) {
  return String(scope?.properties?.ahc ?? '').split(/\s+/).some(token => icons.has(token));
}

export function localIcon(scope: ImageScope | undefined, src?: string) {
  return src && isIcon(scope) ? firstIconFor(src) : undefined;
}

export function bindImage(scope: ImageScope | undefined, props: {
  src?: string; loading?: string; fetchpriority?: 'high' | 'low' | 'auto';
}, display: (src?: string) => void) {
  const original = props.src;
  let observer: UniNamespace.IntersectionObserver | undefined;
  let cancel: (() => void) | undefined;
  let stopped = false;
  const local = localIcon(scope, original);
  const cover = String(scope?.properties?.ahc ?? '').split(/\s+/).includes('set-cover-img');
  let requested = local ?? original;
  let shown: string | undefined;
  function visible(inside: boolean) {
    if (stopped || shown || !original) return;
    if (!inside) {
      cancel?.();
      cancel = undefined;
    } else if (!cancel) {
      requested = !cover && isIcon(scope) ? thumbnailFor(original) : original;
      cancel = requestImage(requested, src => {
        shown = src;
        observer?.disconnect();
        display(src);
      }, props.fetchpriority, original);
    }
  }
  // 套组的包内小图仅占位，进入视口后换成完整封面。普通图标仍只读包内文件。
  shown = cover ? undefined : local;
  display(local);
  if (!shown && props.loading !== 'lazy') visible(true);
  else if (!shown && original) {
    try {
      observer = scope!.createIntersectionObserver!({ thresholds: [0, 0.001] });
      observer.relativeToViewport({ top: 80, bottom: 240 })
        .observe('.wiki-native-image', res => visible(res.intersectionRatio > 0));
    } catch {
      // Without an observer leave visibility and download to native lazy-load.
      observer?.disconnect();
      shown = original;
      display(original);
    }
  }
  return {
    stop() {
      stopped = true;
      observer?.disconnect();
      cancel?.();
    },
    handleError() {
      if (!shown || stopped) return true;
      if (shown === original) {
        if (!cover || !local) return false;
        shown = local;
        display(local);
        return true;
      }
      if (shown === local && cover) return false;
      if (requested && shown !== requested) invalidateImage(shown);
      recordPerf('image.decodeFallback');
      shown = original;
      display(original);
      return true;
    },
  };
}
