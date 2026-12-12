<script setup lang="ts">
import { computed, getCurrentInstance, onMounted, onUnmounted, ref, watch } from "vue";
import { CODEX_NAV_LABEL, isNavGroupActive, isNavLinkCurrent, navigation } from "../../../../src/lib/navigation";
import { SITE_NAME } from "../../../../src/lib/site";
import { asset } from "../shared/assets";
import { loadManifest, loadVersionedData } from "../shared/data";
import type { CollectionMetric, HomeData } from "../shared/home";
import { state } from "../shared/journal";
import { theme, toggleTheme } from "../shared/theme";
import CodexHub from "./CodexHub.vue";
import JournalPanel from "./JournalPanel.vue";
import SearchBar from "./SearchBar.vue";
import WikiIcon from "./WikiIcon.vue";
import WikiLink from "./WikiLink.vue";
// #ifdef H5
import AnnouncementPanel from "./AnnouncementPanel.vue";
// #endif

type JournalSection = "progress" | "materials" | "backup";
const props = defineProps<{ active?: string; journalImport?: string; codex?: boolean }>();
const emit = defineEmits<{ importFinished: [] }>();
const journal = ref<JournalSection>();
const journalImportInput = ref<string>();
const mobileNav = ref(false);
const searchOpen = ref(false);
const selected = ref("");
const logoFailed = ref(false);
const metrics = ref<CollectionMetric[]>([]);
const entries = ref<CollectionMetric[]>([]);
const version = ref("");
const desktopNavigation = navigation.filter(({ label }) => label !== CODEX_NAV_LABEL);
const mobileNavigation = [
  { label: "", links: navigation.flatMap(({ label, links }) => links.length === 1 ? [[label, links[0][1]] as const] : []) },
  ...navigation.filter(({ links }) => links.length > 1),
];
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

function closeNav() {
  mobileNav.value = false;
  selected.value = "";
}

function openJournal(section: JournalSection) {
  // #ifdef H5
  drawer.value?.close();
  // #endif
  closeNav();
  journal.value = section;
}

loadManifest().then(data => { version.value = data.dataVersion; }, () => {});
loadVersionedData<HomeData>("home").then(data => {
  entries.value = data.codexHubEntries;
  metrics.value = [...data.homepageMetrics, {
    category: "achievement-tiers", label: "成就档位", shortLabel: "成就档位", href: "/achievements/",
    key: "achievement-tiers", total: data.meta.counts.achievementTiers,
  }];
}, () => {});

// #ifdef H5
const owner = getCurrentInstance()?.proxy;
const drawer = ref<HTMLDialogElement>();
const mobileWidth = matchMedia("(max-width: 900px)");
function onDrawerResize(event: MediaQueryListEvent) {
  if (!event.matches) closeNav();
}
watch(mobileNav, open => {
  if (open) drawer.value?.showModal();
  else drawer.value?.close();
}, { flush: "post" });

function shortcuts(event: KeyboardEvent) {
  if (!owner?.$el?.getClientRects().length) return;
  if (!event.defaultPrevented && (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
    event.preventDefault();
    if (searchOpen.value || document.querySelector('dialog[data-panel="backup-confirm"][open]')) return;
    document.querySelector<HTMLDialogElement>("dialog[open]")?.close();
    closeNav();
    searchOpen.value = true;
  }
}
onMounted(() => {
  window.addEventListener("keydown", shortcuts);
  mobileWidth.addEventListener("change", onDrawerResize);
});
onUnmounted(() => {
  window.removeEventListener("keydown", shortcuts);
  mobileWidth.removeEventListener("change", onDrawerResize);
});
// #endif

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
  <!-- #ifdef H5 -->
  <div class="wiki-shell" :data-theme="theme" :class="'theme-' + theme" @click="selected = ''">
  <!-- #endif -->
  <!-- #ifndef H5 -->
  <view class="wiki-shell" :data-theme="theme" :class="'theme-' + theme" @click="selected = ''">
  <!-- #endif -->
    <header class="site-header">
      <view class="header-inner">
        <WikiLink class="brand" href="/" :aria-label="SITE_NAME + '首页'" @follow="closeNav">
          <text v-if="logoFailed" class="wiki-bold brand-fallback">{{ SITE_NAME }}</text>
          <!-- #ifdef H5 -->
          <img v-else class="official-brand-logo" :src="asset('official/brand-wordmark-v3-280.png')"
            :srcset="asset('official/brand-wordmark-v3-280.png') + ' 280w, ' + asset('official/brand-wordmark-v3-560.png') + ' 560w'"
            sizes="(max-width: 560px) 84px, 108px"
            width="280" height="93" :alt="SITE_NAME" @error="logoFailed = true" />
          <!-- #endif -->
          <!-- #ifndef H5 -->
          <image v-else class="official-brand-logo" :src="asset('official/brand-wordmark-v3-280.png')"
            mode="aspectFit" @error="logoFailed = true" />
          <!-- #endif -->
        </WikiLink>

        <nav class="site-nav main-nav" aria-label="主导航">
          <template v-for="group in desktopNavigation" :key="group.label">
            <WikiLink v-if="group.links.length === 1" :href="group.links[0][1]"
              :class="{ active: isNavGroupActive(group, active) }" @follow="closeNav">{{ group.label }}</WikiLink>
            <view v-else class="nav-drop-wrap" :class="{ 'is-open': selected === group.label }" :data-active="isNavGroupActive(group, active)">
              <button type="button" class="nav-drop-trigger" :class="{ active: isNavGroupActive(group, active) }"
                :aria-expanded="selected === group.label" @click.stop="selected = selected === group.label ? '' : group.label">
                {{ group.label }} <text class="nav-caret" aria-hidden="true">▾</text>
              </button>
              <view class="nav-drop-menu">
                <WikiLink v-for="[label, href] in group.links" :key="href" class="nav-drop-item" :href="href"
                  :class="{ active: isNavLinkCurrent(href, active) }" :aria-current="isNavLinkCurrent(href, active) ? 'page' : undefined"
                  @follow="closeNav">{{ label }}</WikiLink>
              </view>
            </view>
          </template>
        </nav>

        <view class="header-tools header-actions">
          <button type="button" class="header-search-pill" aria-label="全局搜索" title="全局快搜 (Ctrl+K)" @click="searchOpen = true">
            <WikiIcon name="search" /><text class="header-search-text">搜索图鉴</text>
            <!-- #ifdef H5 -->
            <kbd class="header-search-kbd">Ctrl K</kbd>
            <!-- #endif -->
          </button>
          <view class="journal-tools" role="group" aria-label="手账工具">
            <button v-for="tool in tools" :id="tool.id" :key="tool.name" type="button" class="icon-btn" :aria-label="tool.label"
              :data-journal-tool="tool.name" :data-action="tool.name" :title="tool.label" @click="openJournal(tool.name)">
              <WikiIcon :name="tool.name" /><text v-if="tool.name === 'materials'" id="craftBagCount" class="badge-dot badge-gold" aria-hidden="true" :hidden="!craftCount">{{ craftCount }}</text>
            </button>
          </view>
          <!-- #ifdef H5 -->
          <a class="icon-btn header-qq-btn" href="https://qm.qq.com/q/daa2LltuqQ" target="_blank" rel="noopener noreferrer"
            title="加入交流 QQ 群：164102240" aria-label="加入交流 QQ 群：164102240"><WikiIcon name="qq" /></a>
          <!-- #endif -->
          <button id="themeToggle" type="button" class="icon-btn" data-action="theme" title="切换白昼谷地 / 星空夜航" aria-label="切换主题" @click="toggleTheme">
            <span class="theme-icon" id="themeIcon">{{ theme === "night" ? "☾" : "☀" }}</span>
          </button>
        </view>
        <button type="button" class="icon-btn mobile-journal" aria-label="展开导航菜单" aria-haspopup="dialog"
          aria-controls="mobile-drawer" :aria-expanded="mobileNav" @click.stop="mobileNav = !mobileNav">☰</button>
      </view>
    </header>

    <!-- #ifdef H5 -->
    <dialog id="mobile-drawer" ref="drawer" class="mobile-drawer-panel" aria-labelledby="mobile-drawer-title" @close="closeNav" @click.self="closeNav">
    <!-- #endif -->
    <!-- #ifndef H5 -->
    <view v-if="mobileNav" class="mobile-drawer">
      <view class="mobile-drawer-backdrop" @click="closeNav" />
      <view id="mobile-drawer" class="mobile-drawer-panel">
    <!-- #endif -->
      <nav aria-label="移动端导航">
        <view class="mobile-nav-brand">
          <!-- #ifdef H5 -->
          <img class="official-star-bullet" :src="asset('official/star-brown.png')" alt="" />
          <!-- #endif -->
          <!-- #ifndef H5 -->
          <image class="official-star-bullet" :src="asset('official/star-brown.png')" mode="aspectFit" />
          <!-- #endif -->
          <strong id="mobile-drawer-title">{{ SITE_NAME }}导航</strong>
          <button type="button" class="icon-btn mobile-drawer-close" aria-label="关闭菜单" autofocus @click="closeNav">✕</button>
        </view>
        <view class="mobile-drawer-scroll">
          <view class="mobile-drawer-tools" role="group" aria-label="快捷工具">
            <button v-for="tool in tools" :key="tool.name" type="button" class="icon-btn" :aria-label="tool.label" @click="openJournal(tool.name)">
              <WikiIcon :name="tool.name" /><text v-if="tool.name === 'materials' && craftCount" class="badge-dot badge-gold">{{ craftCount }}</text>
            </button>
            <button type="button" class="icon-btn" aria-label="切换主题" @click="toggleTheme"><span class="theme-icon">{{ theme === "night" ? "☾" : "☀" }}</span></button>
          </view>
          <view class="drawer-nav">
            <view v-for="group in mobileNavigation" :key="group.label" class="drawer-nav-group">
              <!-- #ifdef H5 -->
              <p v-if="group.label" class="drawer-nav-title">{{ group.label }}</p>
              <!-- #endif -->
              <!-- #ifndef H5 -->
              <view v-if="group.label" class="drawer-nav-title">{{ group.label }}</view>
              <!-- #endif -->
              <view class="drawer-nav-grid">
                <WikiLink v-for="[label, href] in group.links" :key="href" :href="href" class="drawer-nav-chip"
                  :class="{ active: isNavLinkCurrent(href, active) }" :aria-current="isNavLinkCurrent(href, active) ? 'page' : undefined"
                  @follow="closeNav">{{ label }}</WikiLink>
              </view>
            </view>
          </view>
        </view>
      </nav>
    <!-- #ifndef H5 -->
      </view>
    </view>
    <!-- #endif -->
    <!-- #ifdef H5 -->
    </dialog>
    <!-- #endif -->

    <main class="container page-main app-main">
      <!-- #ifdef H5 -->
      <CodexHub v-if="entries.length" :entries="entries" :active="active" />
      <!-- #endif -->
      <!-- #ifndef H5 -->
      <CodexHub v-if="codex && entries.length" :entries="entries" :active="active" />
      <!-- #endif -->
      <slot :open-journal="openJournal" />
    </main>

    <SearchBar v-if="searchOpen" @close="searchOpen = false" />
    <JournalPanel v-if="journal" :key="journal" :section="journal" :metrics="metrics" :initial-import="journalImportInput"
      @close="closeJournal" @finish-import="finishImport" />
    <!-- #ifdef H5 -->
    <AnnouncementPanel :version="version" />
    <!-- #endif -->

    <footer class="site-footer official-bottom-bar">
      <view class="official-bottom-inner">
        <view class="bottom-mascot-brand">
          <!-- #ifdef H5 -->
          <img :src="asset('official/mascot-smile.png')" alt="" />
          <!-- #endif -->
          <!-- #ifndef H5 -->
          <image :src="asset('official/mascot-smile.png')" mode="aspectFit" />
          <!-- #endif -->
          <view class="wiki-stack bottom-brand-copy">
            <strong>{{ SITE_NAME }}</strong>
            <small v-if="version" class="bottom-brand-sub">数据版本 {{ version }}</small>
          </view>
        </view>
        <!-- #ifndef H5 -->
        <nav class="footer-links" aria-label="页脚导航">
          <WikiLink href="/">首页</WikiLink>
          <WikiLink href="/creatures/">万象收藏</WikiLink>
          <WikiLink href="/world/">星海奇季</WikiLink>
        </nav>
        <!-- #endif -->
        <view class="bottom-social-row" aria-label="站长个人主页">
          <WikiLink class="bottom-social-icon" href="https://space.bilibili.com/34941738" aria-label="Bilibili 主页"><WikiIcon name="bilibili" /></WikiLink>
          <WikiLink class="bottom-social-icon" href="https://github.com/jesongit/planet_wiki" aria-label="GitHub 仓库"><WikiIcon name="github" /></WikiLink>
        </view>
      </view>
    </footer>
  <!-- #ifdef H5 -->
  </div>
  <!-- #endif -->
  <!-- #ifndef H5 -->
  </view>
  <!-- #endif -->
</template>

<style scoped>
.bottom-brand-copy { gap: 2px; }
</style>
