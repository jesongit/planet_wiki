<script setup lang="ts">
import { computed, getCurrentInstance, onMounted, onUnmounted, ref, watch } from "vue";
import { CODEX_NAV_LABEL, isNavGroupActive, isNavLinkCurrent, mobileNavigation, navigation } from "../../../../src/lib/navigation";
import { FRIEND_LINKS, SITE_NAME } from "../../../../src/lib/site";
import { asset } from "../shared/assets";
import { loadManifest, loadVersionedData } from "../shared/data";
import type { CollectionMetric, HomeData } from "../shared/home";
import { state } from "../shared/journal";
import { theme, toggleTheme } from "../shared/theme";
import { provideCardPreview } from '../shared/card-preview';
import CodexHub from "./CodexHub.vue";
import JournalPanel from "./JournalPanel.vue";
import SearchBar from "./SearchBar.vue";
import WikiDialog from "./WikiDialog.vue";
import WikiImage from "./WikiImage.vue";
import CommunityLink from "./CommunityLink.vue";
import WikiIcon from "./WikiIcon.vue";
import WikiLink from "./WikiLink.vue";
import WikiButton from "./WikiButton.vue";
import AnnouncementPanel from "./AnnouncementPanel.vue";

type JournalSection = "progress" | "materials" | "backup";
const props = defineProps<{ active?: string; journalImport?: string; codex?: boolean }>();
const emit = defineEmits<{ importFinished: [] }>();
const previewHref = provideCardPreview();
const journal = ref<JournalSection>();
const journalImportInput = ref<string>();
const mobileNav = ref(false);
const searchOpen = ref(false);
const announcementOpen = ref(false);
const selected = ref("");
const logoFailed = ref(false);
const metrics = ref<CollectionMetric[]>([]);
const entries = ref<CollectionMetric[]>([]);
const version = ref("");
const desktopNavigation = navigation.filter(({ label }) => label !== CODEX_NAV_LABEL);
const craftCount = computed(() => Object.values(state.craftBag).reduce((sum, qty) => sum + qty, 0));
const tools = [
  { name: "materials", label: "制作材料清单", id: "craftBagBtn" },
  { name: "backup", label: "手账备份", id: "journalBackupBtn" },
] as const;

watch(() => props.journalImport, value => {
  if (value === undefined) return;
  journalImportInput.value = value;
  journal.value = "backup";
}, { immediate: true });

function finishImport() {
  if (journalImportInput.value === undefined) return;
  journalImportInput.value = undefined;
  emit("importFinished");
}

function closeJournal() {
  journal.value = undefined;
  finishImport();
}

function toggleMenu(label: string) {
  // #ifdef H5
  if (menus) return menus.toggle(label);
  // #endif
  selected.value = selected.value === label ? '' : label;
}
function closeMenu() {
  // #ifdef H5
  menus?.close();
  // #endif
  selected.value = '';
}
function closeNav() {
  mobileNav.value = false;
  closeMenu();
}

function openJournal(section: JournalSection) {
  closeNav();
  journal.value = section;
}

// #ifndef H5
import { setImageVersion } from '../shared/image-cache';
// #endif
loadManifest().then(data => {
  version.value = data.dataVersion;
  // #ifndef H5
  setImageVersion(data.hash);
  // #endif
}, () => {});
// The collection sidebar is hidden below 1131px. On phones only the journal needs these totals.
const sidebarVisible = ref(false);
let enablePwa = false;
// #ifdef H5
import PwaControls from './PwaControls.vue';
enablePwa = true;
const sidebarWidth = matchMedia("(min-width: 1131px)");
const syncSidebar = () => { sidebarVisible.value = sidebarWidth.matches; };
syncSidebar();
onMounted(() => sidebarWidth.addEventListener('change', syncSidebar));
onUnmounted(() => sidebarWidth.removeEventListener('change', syncSidebar));
// #endif
// #ifndef H5
sidebarVisible.value = (uni.getWindowInfo?.()?.windowWidth ?? 0) >= 1131;
// #endif
watch([sidebarVisible, journal], async ([visible, section]) => {
  if (!visible) entries.value = [];
  if (!visible && !section) return;
  const data = await loadVersionedData<HomeData>("home").catch(() => undefined);
  if (!data) return;
  if (sidebarVisible.value) entries.value = data.codexHubEntries;
  metrics.value = [...data.homepageMetrics, {
    category: "achievement-tiers", label: "成就档位", shortLabel: "成就档位", href: "/achievements/",
    key: "achievement-tiers", total: data.meta.counts.achievementTiers,
  }];
}, { immediate: true });

// #ifdef H5
import { bindDesktopMenus } from '../../../../src/components/nav-disclosure';
let menus: ReturnType<typeof bindDesktopMenus> | undefined;
const owner = getCurrentInstance()?.proxy;
const mobileWidth = matchMedia("(max-width: 900px)");
function onDrawerResize(event: MediaQueryListEvent) {
  if (!event.matches) closeNav();
}
function shortcuts(event: KeyboardEvent) {
  if (!owner?.$el?.getClientRects().length) return;
  if (!event.defaultPrevented && (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
    event.preventDefault();
    openSearch();
  }
}
onMounted(() => {
  const nav = owner?.$el?.querySelector('.main-nav');
  if (nav) menus = bindDesktopMenus(nav, label => { selected.value = label; });
  window.addEventListener("keydown", shortcuts);
  mobileWidth.addEventListener("change", onDrawerResize);
});
onUnmounted(() => {
  menus?.dispose();
  window.removeEventListener("keydown", shortcuts);
  mobileWidth.removeEventListener("change", onDrawerResize);
});
// #endif

function openSearch() {
  if (searchOpen.value) return;
  // #ifdef H5
  if (document.querySelector('dialog[data-panel="backup-confirm"][open], dialog[aria-busy="true"][open]')) return;
  document.querySelector<HTMLDialogElement>("dialog[open]")?.close();
  // #endif
  closeNav();
  searchOpen.value = true;
}
function closeSearch() {
  // #ifdef H5
  // 卸载弹窗前由浏览器把焦点还给触发按钮。
  document.querySelector<HTMLDialogElement>('dialog[data-panel="search"][open]')?.close();
  // #endif
  searchOpen.value = false;
}
defineExpose({ openJournal, openSearch });
const paperStyle = computed(() => {
  // #ifndef H5
  return { backgroundImage: `url(${asset(theme.value === 'night' ? 'official/paper-texture-1.svg' : 'official/paper-texture-0.svg')})` };
  // #endif
});
// #ifndef H5

onMounted(() => watch(theme, value => {
  uni.setNavigationBarColor({
    frontColor: value === "night" ? "#ffffff" : "#000000",
    backgroundColor: value === "night" ? "#121b30" : "#f6f1e2",
  });
}, { immediate: true }));
// #endif
</script>

<template>
  <div class="wiki-shell" :data-theme="theme" :class="'theme-' + theme" :style="paperStyle" @click="closeMenu">
    <header class="site-header">
      <view class="header-inner">
        <WikiLink class="brand" href="/" :aria-label="SITE_NAME + '首页'" menu @follow="closeNav">
          <text v-if="logoFailed" class="wiki-bold brand-fallback">{{ SITE_NAME }}</text>
          <WikiImage v-else class="official-brand-logo" :src="asset('official/brand-wordmark-v3-280.png')"
            :srcset="asset('official/brand-wordmark-v3-280.png') + ' 280w, ' + asset('official/brand-wordmark-v3-560.png') + ' 560w'"
            sizes="(max-width: 560px) 84px, 108px" :alt="SITE_NAME" @error="logoFailed = true" />
        </WikiLink>

        <nav class="site-nav main-nav" aria-label="主导航">
          <template v-for="group in desktopNavigation" :key="group.label">
            <WikiLink v-if="group.links.length === 1" :href="group.links[0][1]"
                :aria-current="isNavLinkCurrent(group.links[0][1], active) ? 'page' : undefined"
              :class="{ active: isNavGroupActive(group, active) }" menu @follow="closeNav">{{ group.label }}</WikiLink>
            <view v-else class="nav-drop-wrap" :class="{ 'is-open': selected === group.label }" :data-label="group.label" :data-active="isNavGroupActive(group, active)" @click.stop>
              <WikiButton class="nav-drop-trigger" :class="{ active: isNavGroupActive(group, active) }"
                :aria-expanded="selected === group.label" @click="toggleMenu(group.label)">
                {{ group.label }} <text class="nav-caret" aria-hidden="true">▾</text>
              </WikiButton>
              <view class="nav-drop-menu drawer-nav-grid">
                <WikiLink v-for="[label, href] in group.links" :key="href" class="nav-drop-item drawer-nav-chip" :href="href"
                  :class="{ active: isNavLinkCurrent(href, active) }" :aria-current="isNavLinkCurrent(href, active) ? 'page' : undefined"
                  menu @follow="closeNav">{{ label }}</WikiLink>
              </view>
            </view>
          </template>
        </nav>

        <view class="header-tools header-actions">
          <button type="button" class="header-search-pill" aria-label="全局搜索" title="全局快搜 (Ctrl+K)" @click="openSearch">
            <WikiIcon name="search" /><text class="header-search-text">搜索图鉴</text>
            <kbd class="header-search-kbd">Ctrl K</kbd>
          </button>
          <view class="journal-tools" role="group" aria-label="手账工具">
            <button v-for="tool in tools" :id="tool.id" :key="tool.name" type="button" class="icon-btn" :aria-label="tool.label"
              :data-journal-tool="tool.name" :data-action="tool.name" :title="tool.label" @click="openJournal(tool.name)">
              <WikiIcon :name="tool.name" /><text v-if="tool.name === 'materials'" id="craftBagCount" class="badge-dot badge-gold" aria-hidden="true" :hidden="!craftCount">{{ craftCount }}</text>
            </button>
          </view>
          <button type="button" class="icon-btn header-announce" title="查看公告" aria-label="查看公告" aria-haspopup="dialog" aria-controls="announceDialog" @click="announcementOpen = true"><WikiIcon name="bell" /></button>
          <CommunityLink class="icon-btn header-qq-btn" />
          <button id="themeToggle" type="button" class="icon-btn header-theme-toggle" data-action="theme" title="切换白昼谷地 / 星空夜航" aria-label="切换主题" @click="toggleTheme">
            <span class="theme-icon" id="themeIcon">{{ theme === "night" ? "☾" : "☀" }}</span>
          </button>
        </view>
        <WikiButton class="icon-btn mobile-journal" title="展开导航菜单" aria-label="展开导航菜单" aria-haspopup="dialog"
          aria-controls="mobile-drawer" :aria-expanded="mobileNav" @click="mobileNav = !mobileNav">☰</WikiButton>
      </view>
    </header>

    <WikiDialog v-if="mobileNav" id="mobile-drawer" panel-class="mobile-drawer-panel" panel="navigation" drawer :title="SITE_NAME + '导航'" @close="closeNav">
      <nav aria-label="移动端导航">
        <view class="mobile-nav-brand">
          <WikiImage class="official-star-bullet" :src="asset('official/star-brown.png')" alt="" />
          <strong id="mobile-drawer-title">{{ SITE_NAME }}导航</strong>
          <WikiButton class="icon-btn mobile-drawer-close" title="关闭菜单" aria-label="关闭菜单" autofocus @click="closeNav">✕</WikiButton>
        </view>
        <view class="mobile-drawer-scroll">
          <view class="mobile-drawer-tools" role="group" aria-label="快捷工具">
            <button v-for="tool in tools" :key="tool.name" type="button" class="icon-btn" :aria-label="tool.label" @click="openJournal(tool.name)">
              <WikiIcon :name="tool.name" /><text v-if="tool.name === 'materials' && craftCount" class="badge-dot badge-gold">{{ craftCount }}</text>
            </button>
            <button type="button" class="icon-btn" aria-label="切换主题" @click="toggleTheme"><span class="theme-icon">{{ theme === "night" ? "☾" : "☀" }}</span></button>
          </view>
          <view class="drawer-nav">
            <view v-for="group in mobileNavigation" :key="group.links[0][1]" class="drawer-nav-group">
              <p v-if="group.label" class="drawer-nav-title">{{ group.label }}</p>
              <view class="drawer-nav-grid">
                <WikiLink v-for="[label, href] in group.links" :key="href" :href="href" class="drawer-nav-chip"
                  :class="{ active: isNavLinkCurrent(href, active) }" :aria-current="isNavLinkCurrent(href, active) ? 'page' : undefined"
                  menu @follow="closeNav">{{ label }}</WikiLink>
              </view>
            </view>
          </view>
        </view>
      </nav>
    </WikiDialog>

    <main class="container page-main app-main">
      <CodexHub v-if="entries.length" :entries="entries" :active="active" />
      <slot />
    </main>

    <WikiDialog v-if="previewHref" panel="catalog-preview" title="图鉴卡片" :preview-href="previewHref" @close="previewHref = ''" />
    <SearchBar v-if="searchOpen" @close="closeSearch" />
    <JournalPanel v-if="journal" :key="journal" :section="journal" :metrics="metrics" :initial-import="journalImportInput"
      @close="closeJournal" @finish-import="finishImport" />
    <AnnouncementPanel v-model="announcementOpen" :version="version" :obscured="!!(mobileNav || searchOpen || journal)" />
    <footer class="site-footer official-bottom-bar">
      <view class="official-bottom-inner">
        <view class="bottom-start">
          <view class="bottom-mascot-brand">
            <WikiImage class="bottom-mascot" :src="asset('official/mascot-smile.png')" alt="" />
            <view class="wiki-stack bottom-brand-copy">
              <strong>{{ SITE_NAME }}</strong>
              <small v-if="version" class="bottom-brand-sub">数据版本 {{ version }}</small>
            </view>
          </view>
          <view v-if="enablePwa" class="wiki-row">
            <PwaControls @backup="openJournal('backup')" />
          </view>
        </view>
        <nav class="bottom-friends" aria-label="友情链接">
          <text class="bottom-friends-label">友链</text>
          <WikiLink v-for="link in FRIEND_LINKS" :key="link.href" class="bottom-friend" :href="link.href"
            target="_blank" rel="noopener noreferrer" :mini-copy-label="'复制' + link.name + '网址'">{{ link.name }}</WikiLink>
        </nav>
        <view class="bottom-social-row" aria-label="站长个人主页">
          <WikiLink class="bottom-social-icon" href="https://space.bilibili.com/34941738" aria-label="Bilibili 主页"><WikiIcon name="bilibili" /></WikiLink>
          <WikiLink class="bottom-social-icon" href="https://github.com/jesongit/planet_wiki" aria-label="GitHub 仓库"><WikiIcon name="github" /></WikiLink>
        </view>
      </view>
    </footer>
  </div>
</template>

<style scoped>
.bottom-brand-copy { gap: 2px; }
</style>
