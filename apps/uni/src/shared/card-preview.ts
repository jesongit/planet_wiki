import { provide, ref, type InjectionKey } from 'vue';
import { isRelatedItem } from './related-item';

export const previewKey: InjectionKey<(href: string) => boolean> = Symbol('card-preview');
export const recipeTarget = (href: string) => Number(/^\/cooking\/#recipe-(\d+)$/.exec(href)?.[1]) || 0;

// 弹窗内部就地替换内容，优先于页面级预览。每层最多保存一个目标。
export function provideCardPreview() {
  const target = ref('');
  provide(previewKey, href => {
    if (!recipeTarget(href) && !isRelatedItem(href)) return false;
    if (!target.value) target.value = href;
    return true;
  });
  return target;
}
