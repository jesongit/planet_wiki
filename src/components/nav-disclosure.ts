// 桌面下拉沿用普通按钮和链接的 Tab 顺序。静态页用原生 details，小程序只需点击切换。
export function bindDesktopMenus(nav: HTMLElement, update?: (label: string) => void) {
  const groups = Array.from(nav.querySelectorAll<HTMLElement>('.nav-drop-wrap'));
  let current: HTMLElement | undefined;
  let pinned = false;
  const listeners = new AbortController();
  const options = { signal: listeners.signal };
  function show(group?: HTMLElement, pin = false) {
    current = group;
    pinned = pin;
    if (update) update(group?.dataset.label ?? '');
    else for (const menu of groups) menu.toggleAttribute('open', menu === group);
  }
  function toggle(label: string) {
    const group = groups.find(el => el.dataset.label === label);
    show(current === group && pinned ? undefined : group, true);
  }
  const close = () => show();
  for (const group of groups) {
    const trigger = group.querySelector<HTMLElement>('.nav-drop-trigger')!;
    if (!update) trigger.addEventListener('click', event => {
      event.preventDefault();
      toggle(group.dataset.label!);
    }, options);
    group.addEventListener('pointerenter', event => {
      if (event.pointerType === 'mouse' && current !== group && !current?.querySelector('a:focus')) show(group);
    }, options);
    group.addEventListener('pointerleave', () => {
      if (current === group && !pinned && !group.querySelector('a:focus')) close();
    }, options);
    group.addEventListener('focusout', event => {
      if (current === group && !group.contains(event.relatedTarget as Node | null)) close();
    }, options);
    trigger.addEventListener('keydown', event => {
      if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
      event.preventDefault();
      show(group, true);
      const links = group.querySelectorAll('a');
      queueMicrotask(() => {
        if (current === group) links[event.key === 'ArrowUp' ? links.length - 1 : 0]?.focus();
      });
    }, options);
  }
  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || !current) return;
    if (current.contains(document.activeElement)) current.querySelector<HTMLElement>('.nav-drop-trigger')?.focus();
    close();
  }, options);
  function outside(event: Event) {
    if (current && !current.contains(event.target as Node)) close();
  }
  document.addEventListener('pointerdown', outside, options);
  document.addEventListener('focusin', outside, options);
  nav.addEventListener('click', event => {
    if ((event.target as Element).closest('a')) close();
  }, options);
  matchMedia('(max-width: 900px)').addEventListener('change', close, options);
  return { toggle, close, dispose: () => listeners.abort() };
}
