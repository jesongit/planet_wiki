type MiniPage = { route?: string; options?: Record<string, string | undefined> };
type Destination = { path: string; query: Record<string, string>; url: string };

const parentLists: Record<string, string> = {
  ...Object.fromEntries(['appearance', 'furniture'].flatMap(kind => [
    [`/pages/${kind}/set-detail`, `/pages/${kind}/sets`],
    [`/pages/${kind}/sets`, `/pages/${kind}/index`],
  ])),
};

function route(page: MiniPage) {
  return '/' + (page.route ?? '').replace(/^\//, '');
}

// 普通栏目切换留出详情、外链的栈空间，微信最多允许十层。
const sectionLimit = 5;
let pending = false;

export async function openMiniPage({ path, query, url }: Destination, menu = false) {
  if (pending) return;
  const pages: MiniPage[] = getCurrentPages();
  const current = pages.length - 1;
  const source = current >= 0 ? route(pages[current]) : '';
  const plain = Object.keys(query).length === 0;
  const returning = !menu && plain && parentLists[source] === path;
  const detail = path.endsWith('/detail') || path.endsWith('/set-detail');
  const sameSection = (page: MiniPage) => route(page) === path && page.options?.view === query.view;
  const sameTarget = (page: MiniPage) => {
    if (!sameSection(page)) return false;
    if (menu || returning) return true;
    const options = page.options ?? {};
    return Object.keys(options).length === Object.keys(query).length &&
      Object.entries(query).every(([key, value]) => options[key] === encodeURIComponent(value));
  };
  pending = true;
  try {
    if (path === '/pages/index/index' && plain) {
      if (current >= 0 && route(pages[0]) === path) {
        if (current) await uni.navigateBack({ delta: current });
      } else await uni.reLaunch({ url });
      return;
    }
    // 明确的返回链接忽略来源页的页码和筛选。菜单必须重新初始化，不能沿用旧列表。
    for (let i = current; i >= 0; i--) {
      if (!sameTarget(pages[i])) continue;
      if (i < current) await uni.navigateBack({ delta: current - i });
      // 锚点和搜索定位在页面初始化时生效，复用旧实例会停留在旧的滚动位置。
      if (menu || query.anchor || query.focus || query.id) await uni.redirectTo({ url });
      return;
    }
    const replaceList = current >= 0 && sameSection(pages[current]) && !detail && path !== '/pages/web/index';
    if (returning || replaceList || pages.length >= (menu ? sectionLimit : 10)) {
      await uni.redirectTo({ url });
    } else {
      await uni.navigateTo({ url });
    }
  } catch (error) {
    console.warn('页面跳转失败', error);
    if (path !== '/pages/index/index') {
      try { await uni.reLaunch({ url: '/pages/index/index' }); return; }
      catch { /* 首页也不可用时停止跳转。 */ }
    }
    uni.showToast({ title: '页面跳转失败，请重试', icon: 'none' });
  } finally {
    pending = false;
  }
}
