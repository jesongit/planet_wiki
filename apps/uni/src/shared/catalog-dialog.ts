import { ref } from 'vue';
// #ifdef H5
import { nextTick } from 'vue';
import { onShow, onHide, onUnload } from '@dcloudio/uni-app';
// #endif

export function useCatalogDialog() {
  const detailId = ref(0);
  // #ifdef H5
  // 弹窗与列表共用 uni 页面实例，返回时保留筛选、页码和滚动位置。
  let owner = '';
  function restore(event: PopStateEvent) {
    if (!owner || event.state?.catalogOwner !== owner) return;
    event.stopImmediatePropagation();
    detailId.value = Number(new URL(location.href).searchParams.get('id')) || 0;
    // 原生 dialog 锁定 body 时，移动浏览器可能将视口重置到顶部。
    if (!detailId.value) void nextTick(() => window.scrollTo(0, event.state.catalogTop));
  }
  function detach() { window.removeEventListener('popstate', restore, true); }
  onShow(() => {
    owner = history.state?.catalogOwner || '';
    window.addEventListener('popstate', restore, true);
  });
  onHide(detach);
  onUnload(detach);
  // #endif
  function openDetail(id: number) {
    // #ifdef H5
    const url = new URL(location.href);
    url.searchParams.set('id', String(id));
    if (!detailId.value) {
      owner = `${Date.now()}-${Math.random()}`;
      history.replaceState({ ...history.state, catalogOwner: owner, catalogTop: window.scrollY }, '');
      history.pushState({ ...history.state, catalogDialog: true }, '', url);
    } else history.replaceState(history.state, '', url);
    // #endif
    detailId.value = id;
  }
  function closeDetail() {
    // #ifdef H5
    if (history.state?.catalogDialog) {
      history.back();
      return;
    }
    const url = new URL(location.href);
    url.pathname = url.pathname.replace(/^\/(creatures|neighbors)\/\d+\/?$/, '/$1/');
    url.searchParams.delete('id');
    if (url.hash === '#letters' || url.searchParams.get('anchor') === 'letters') {
      url.hash = '';
      url.searchParams.delete('anchor');
      url.searchParams.delete('q');
    }
    history.replaceState(history.state, '', url);
    // #endif
    detailId.value = 0;
  }
  return { detailId, openDetail, closeDetail };
}
