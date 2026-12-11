<script setup lang="ts">
import { getCurrentInstance, onMounted, onUnmounted, ref, watch } from "vue";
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
const tools = [
  { name: "materials", label: "制作材料清单", section: "materials", count: () => Object.values(state.craftBag).reduce((sum, qty) => sum + qty, 0) },
  { name: "backup", label: "手账备份", section: "backup", count: () => 0 },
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
watch(mobileNav, open => {
  if (open) drawer.value?.showModal();
  else drawer.value?.close();
}, { flush: "post" });

function shortcuts(event: KeyboardEvent) {
  if (!owner?.$el?.getClientRects().length) return;
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
    event.preventDefault();
    closeNav();
    searchOpen.value = true;
  }
  if (event.key === "Escape") {
    if (searchOpen.value) searchOpen.value = false;
    else if (journal.value) closeJournal();
    else closeNav();
  }
}
onMounted(() => window.addEventListener("keydown", shortcuts));
onUnmounted(() => window.removeEventListener("keydown", shortcuts));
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
  <view class="wiki-shell" :data-theme="theme" :class="'theme-' + theme" @click="selected = ''">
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
            <button v-for="tool in tools" :key="tool.name" type="button" class="icon-btn" :aria-label="tool.label"
              :data-journal-tool="tool.name" :title="tool.label" @click="openJournal(tool.section)">
              <WikiIcon :name="tool.name" /><text v-if="tool.count()" class="badge-dot badge-gold">{{ tool.count() }}</text>
            </button>
          </view>
          <!-- #ifdef H5 -->
          <a class="icon-btn header-qq-btn" href="https://qm.qq.com/q/daa2LltuqQ" target="_blank" rel="noopener noreferrer"
            title="加入交流 QQ 群：164102240" aria-label="加入交流 QQ 群：164102240"><WikiIcon name="qq" /></a>
          <!-- #endif -->
          <button id="themeToggle" type="button" class="icon-btn" title="切换白昼谷地 / 星空夜航" aria-label="切换主题" @click="toggleTheme">
            <span class="theme-icon" id="themeIcon">{{ theme === "night" ? "☾" : "☀" }}</span>
          </button>
        </view>
        <button type="button" class="icon-btn mobile-journal" aria-label="展开导航菜单" aria-haspopup="dialog"
          :aria-expanded="mobileNav" @click="mobileNav = !mobileNav">☰</button>
      </view>
    </header>

    <!-- #ifdef H5 -->
    <dialog ref="drawer" class="mobile-drawer-panel" aria-label="移动端导航" @close="closeNav" @click.self="closeNav">
    <!-- #endif -->
    <!-- #ifndef H5 -->
    <view v-if="mobileNav" class="mobile-drawer">
      <view class="mobile-drawer-backdrop" @click="closeNav" />
      <view class="mobile-drawer-panel">
    <!-- #endif -->
      <nav aria-label="移动端导航">
        <view class="mobile-nav-brand">
          <image class="official-star-bullet" :src="asset('official/star-brown.png')" mode="aspectFit" />
          <strong>{{ SITE_NAME }}导航</strong>
          <button type="button" class="icon-btn mobile-drawer-close" aria-label="关闭菜单" autofocus @click="closeNav">✕</button>
        </view>
        <view class="mobile-drawer-scroll">
          <view class="mobile-drawer-tools" role="group" aria-label="快捷工具">
            <button v-for="tool in tools" :key="tool.name" type="button" class="icon-btn" :aria-label="tool.label" @click="openJournal(tool.section)">
              <WikiIcon :name="tool.name" /><text v-if="tool.count()" class="badge-dot badge-gold">{{ tool.count() }}</text>
            </button>
            <button type="button" class="icon-btn" aria-label="切换主题" @click="toggleTheme">{{ theme === "night" ? "☾" : "☀" }}</button>
          </view>
          <view class="drawer-nav">
            <view class="drawer-nav-grid">
              <WikiLink v-for="group in navigation.filter(item => item.links.length === 1)" :key="group.label"
                :href="group.links[0][1]" class="drawer-nav-chip" :class="{ active: isNavGroupActive(group, active) }"
                @follow="closeNav">{{ group.label }}</WikiLink>
            </view>
            <view v-for="group in navigation.filter(item => item.links.length > 1)" :key="group.label">
              <view class="drawer-nav-title">{{ group.label }}</view>
              <view class="drawer-nav-grid">
                <WikiLink v-for="[label, href] in group.links" :key="href" :href="href" class="drawer-nav-chip"
                  :class="{ active: isNavLinkCurrent(href, active) }" @follow="closeNav">{{ label }}</WikiLink>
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
  </view>
</template>

<style scoped>
.bottom-brand-copy { gap: 2px; }
</style>
