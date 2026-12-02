/* =========================================================
   星布谷地 Wiki · Petit Planet 攻略资料站前端逻辑
   纯原生 ES6 SPA，零构建依赖，支持本地静态服务器直接运行
   ========================================================= */

(() => {
  'use strict';

  const DATA_CACHE = new Map();
  const ROUTES = [
    { id: 'home', label: '首页', group: 'main' },
    { id: 'achievements', label: '成就', group: 'main' },
    { id: 'creatures', label: '生物图鉴', group: 'eco' },
    { id: 'gardening', label: '种植花艺', group: 'eco' },
    { id: 'items', label: '全物图鉴', group: 'eco' },
    { id: 'cooking', label: '烹饪菜谱', group: 'home' },
    { id: 'crafting', label: '家具制作', group: 'home' },
    { id: 'sets', label: '风格套组', group: 'home' },
    { id: 'neighbors', label: '友邻档案', group: 'home' },
    { id: 'world', label: '星海奇季', group: 'more' },
    { id: 'guides', label: '生活指南', group: 'more' },
  ];

  const ECO_ROUTES = new Set(['creatures', 'gardening', 'items']);
  const HOME_ROUTES = new Set(['cooking', 'crafting', 'sets', 'neighbors']);
  const MORE_ROUTES = new Set(['world', 'guides']);

  const NPC_AVATARS = {
    1008: 'assets/png/UISprite/Load/Social/Img_Common_Npc_Avatar1008.png',
    1009: 'assets/png/UISprite/Load/Social/Img_Common_Npc_Avatar1009.png',
    1010: 'assets/png/UISprite/Load/Social/Img_Common_Npc_Avatar1010.png',
    1011: 'assets/png/UISprite/Load/Social/Img_Common_Npc_Avatar1011.png',
    1013: 'assets/png/UISprite/Load/Social/Img_Common_Npc_Avatar1013.png',
    1017: 'assets/png/UISprite/Load/Social/Img_Common_Npc_Avatar1017.png',
    1018: 'assets/png/UISprite/Load/Social/Img_Common_Npc_Avatar1018.png',
    1019: 'assets/png/UISprite/Load/Social/Img_Common_Npc_Avatar1019.png',
    11: 'assets/png/UISprite/Load/Social/Img_Common_Npc_Avatar0011.png',
    12: 'assets/png/UISprite/Load/Social/Img_Common_Npc_Avatar0012.png',
  };

  const STORAGE = {
    theme: 'pp_wiki_theme',
    guideMode: 'pp_wiki_guide_mode',
    creaturesDone: 'pp_wiki_creatures_done',
    recipesDone: 'pp_wiki_recipes_done',
    craftingDone: 'pp_wiki_crafting_done',
    setMembersDone: 'pp_wiki_set_members_done',
    cropVariantsDone: 'pp_wiki_crop_variants_done',
    flowersDone: 'pp_wiki_flowers_done',
    achTiersDone: 'pp_wiki_ach_tiers_done',
    neighborAffinityDone: 'pp_wiki_neighbor_affinity_done',
    neighborDecorDone: 'pp_wiki_neighbor_decor_done',
    craftBag: 'pp_wiki_craft_bag',
    wishlist: 'pp_wiki_wishlist',
    memos: 'pp_wiki_memos',
    codesRedeemed: 'pp_wiki_codes_redeemed',
  };

  function readStorage(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  }

  function writeStorage(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      // ignore quota errors
    }
  }

  const state = {
    route: 'home',
    guideMode: readStorage(STORAGE.guideMode, 'pc'),
    creaturesDone: new Set(readStorage(STORAGE.creaturesDone, []).map(Number)),
    recipesDone: new Set(readStorage(STORAGE.recipesDone, []).map(Number)),
    craftingDone: new Set(readStorage(STORAGE.craftingDone, []).map(Number)),
    setMembersDone: new Set(readStorage(STORAGE.setMembersDone, []).map(String)),
    cropVariantsDone: new Set(readStorage(STORAGE.cropVariantsDone, []).map(String)),
    flowersDone: new Set(readStorage(STORAGE.flowersDone, []).map(Number)),
    achTiersDone: new Set(readStorage(STORAGE.achTiersDone, []).map(String)),
    neighborAffinityDone: new Set(readStorage(STORAGE.neighborAffinityDone, []).map(String)),
    neighborDecorDone: new Set(readStorage(STORAGE.neighborDecorDone, []).map(Number)),
    craftBag: readStorage(STORAGE.craftBag, {}),
    wishlist: readStorage(STORAGE.wishlist, []),
    memos: readStorage(STORAGE.memos, []),
    codesRedeemed: new Set(readStorage(STORAGE.codesRedeemed, []).map(String)),
    // 各页面筛选状态
    creatures: { q: '', cat: '全部', region: '全部', time: '全部', weather: '全部', season: '全部', onlyTodo: false, nowOnly: false },
    cooking: { q: '', appliance: '全部', type: '全部', onlyTodo: false },
    crafting: { q: '', group: '全部', onlyTodo: false },
    neighbors: { q: '' },
    gardening: { tab: 'crops', q: '', onlyTodo: false },
    sets: { type: '全部', q: '', onlyTodo: false },
    world: { tab: 'islands', region: '全部', q: '' },
    events: { year: null, month: null, selectedDate: '' },
    homeSeasonIdx: 0,
    homeCodeRegion: '国服',
    items: { q: '', group: '全部', page: 1, pageSize: 50 },
    achievements: { q: '', major: '全部', onlyTodo: false },
    guides: { q: '', cat: '全部' },
  };

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  function esc(val) {
    return String(val ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function norm(val) {
    return String(val ?? '').toLowerCase().trim();
  }

  function renderThumb(src, alt = '', size = 'md') {
    if (!src) return '';
    return `<span class="thumb-box thumb-${size}"><img src="${esc(src)}" alt="${esc(alt)}" loading="lazy" decoding="async" onerror="this.parentElement.style.display='none'" /></span>`;
  }

  function renderPillIcon(src, alt = '') {
    if (!src) return '';
    return `<img class="pill-icon" src="${esc(src)}" alt="${esc(alt)}" loading="lazy" decoding="async" onerror="this.style.display='none'" />`;
  }

  function renderCookCondPill(x, small = false) {
    const tier = x.tier || '';
    const tierClass = tier && tier !== 'item' ? ` tier-${tier}` : '';
    const sizeClass = small ? ' mat-pill-sm' : '';
    const label = x.itemName || x.label || '任意食材';
    const prefix = (tier === 'gold' || tier === 'purple') && x.tierLabel ? `${x.tierLabel}·` : '';
    const dot = (!x.icon && tier && tier !== 'item') ? '<span class="pill-tag-dot"></span>' : '';
    return `<span class="mat-pill${tierClass}${sizeClass}">${renderPillIcon(x.icon, label)}${dot}${esc(prefix + label)} <strong>×${x.qty || 1}</strong></span>`;
  }

  function rankTagClass(rankCode, rankText = '') {
    if (rankCode === 'top' || rankText.includes('果王') || rankText.includes('金色')) return 'tag-gold';
    if (rankCode === 'rare' || rankText.includes('紫') || rankText.includes('稀有')) return 'tag-purple';
    if (rankCode === 'inferior' || rankText.includes('次品')) return 'tag-gray';
    return 'tag-green';
  }

  function formTagClass(formCode, formText = '') {
    if (formCode === 'king' || formText.includes('果王')) return 'tag-gold';
    if (formCode === 'alien' || formCode === 'giant' || formText.includes('奇异') || formText.includes('丰硕')) return 'tag-purple';
    if (formCode === 'small' || formText.includes('瘦小')) return 'tag-gray';
    return 'tag-blue';
  }

  function renderCropHarvestPill(v) {
    const rk = v.rankCode || 'normal';
    const name = v.fruitName || v.plantName || '';
    const dot = !v.icon ? '<span class="pill-tag-dot"></span>' : '';
    return `<span class="mat-pill mat-pill-sm tier-${esc(rk)}" title="${esc(v.form || '')}${v.rank ? ` · ${v.rank}` : ''}">${renderPillIcon(v.icon, name)}${dot}${esc(name)}</span>`;
  }

  let toastTimer = null;
  function showToast(msg) {
    const el = $('#toast');
    if (!el) return;
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.hidden = true; }, 2200);
  }

  async function copyText(text, successMsg = '已复制到剪贴板') {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        ta.remove();
      }
      showToast(successMsg);
    } catch {
      showToast('复制失败，请手动全选复制');
    }
  }

  async function loadData(name) {
    if (DATA_CACHE.has(name)) return DATA_CACHE.get(name);
    const res = await fetch(`data/${name}.json`);
    if (!res.ok) throw new Error(`加载 data/${name}.json 失败 (${res.status})`);
    const json = await res.json();
    DATA_CACHE.set(name, json);
    return json;
  }

  // ---------------- 主题与持久化操作 ----------------
  function applyTheme(theme) {
    const t = theme === 'night' ? 'night' : 'day';
    document.documentElement.setAttribute('data-theme', t);
    writeStorage(STORAGE.theme, t);
    const icon = $('#themeIcon');
    if (icon) icon.textContent = t === 'night' ? '☾' : '☀';
  }

  function updateJournalSummaryBadge() {
    const wishCount = state.wishlist.length;
    const bagCount = Object.values(state.craftBag).reduce((a, b) => a + (Number(b) || 0), 0);
    const memoCount = state.memos.length;
    const memoEl = $('#memoCount');
    if (memoEl) memoEl.textContent = String(memoCount);
    const total = wishCount + bagCount + memoCount;
    const totalDot = $('#journalTotalBadge');
    if (totalDot) {
      if (total > 0) {
        totalDot.textContent = total > 99 ? '99+' : String(total);
        totalDot.hidden = false;
      } else {
        totalDot.hidden = true;
      }
    }
    const sumEl = $('#journalPopSummary');
    if (sumEl) {
      sumEl.textContent = `心愿 ${wishCount} · 材料 ${bagCount} · 备忘 ${memoCount}`;
    }
  }

  function updateCraftBagBadge() {
    const total = Object.values(state.craftBag).reduce((a, b) => a + (Number(b) || 0), 0);
    const dot = $('#craftBagCount');
    if (dot) dot.textContent = total > 99 ? '99+' : String(total);
    updateJournalSummaryBadge();
  }

  function updateWishlistBadge() {
    const total = state.wishlist.length;
    const dot = $('#wishlistCount');
    if (dot) dot.textContent = total > 99 ? '99+' : String(total);
    updateJournalSummaryBadge();
  }

  async function updateCodesNavBadge() {
    const badge = $('#navCodesBadge');
    if (!badge) return;
    try {
      const ev = await loadData('events');
      const nowMs = Date.now();
      const unredeemed = (ev.codes || []).filter(c => {
        const k = getCodeStatus(c, nowMs).key;
        return k !== 'expired' && !state.codesRedeemed.has(String(c.id));
      }).length;
      if (unredeemed > 0) {
        badge.textContent = String(unredeemed);
        badge.hidden = false;
      } else {
        badge.hidden = true;
      }
    } catch {
      badge.hidden = true;
    }
  }

  function addToCraftBag(craftId, delta = 1) {
    const key = String(craftId);
    const next = (Number(state.craftBag[key]) || 0) + delta;
    if (next <= 0) delete state.craftBag[key];
    else state.craftBag[key] = next;
    writeStorage(STORAGE.craftBag, state.craftBag);
    updateCraftBagBadge();
  }

  let headerProgressTotals = null;
  async function updateHeaderProgress() {
    const pctEl = $('#headerProgressPct');
    if (!pctEl) return;
    try {
      if (!headerProgressTotals) {
        const [meta, sets, gardening, neighbors] = await Promise.all([
          loadData('meta'),
          loadData('sets'),
          loadData('gardening'),
          loadData('neighbors'),
        ]);
        const c = meta.counts;
        headerProgressTotals = {
          creatures: c.creatures || 0,
          recipes: c.recipes || 0,
          crafting: c.crafting || 0,
          setMembers: sets.reduce((sum, s) => sum + (s.members?.length || 0), 0),
          cropVariants: gardening.crops.reduce((sum, cr) => sum + (cr.variants?.length || 0), 0),
          flowers: c.flowers || 0,
          achTiers: c.achievementTiers || 0,
          neighborTasks: neighbors.reduce((sum, n) => sum + (n.affinity?.length || 0) + (n.decor?.length || 0), 0),
        };
      }
      const t = headerProgressTotals;
      const grandDone =
        Math.min(state.creaturesDone.size, t.creatures) +
        Math.min(state.recipesDone.size, t.recipes) +
        Math.min(state.craftingDone.size, t.crafting) +
        Math.min(state.setMembersDone.size, t.setMembers) +
        Math.min(state.cropVariantsDone.size, t.cropVariants) +
        Math.min(state.flowersDone.size, t.flowers) +
        Math.min(state.achTiersDone.size, t.achTiers) +
        Math.min(state.neighborAffinityDone.size + state.neighborDecorDone.size, t.neighborTasks);
      const grandTotal = t.creatures + t.recipes + t.crafting + t.setMembers + t.cropVariants + t.flowers + t.achTiers + t.neighborTasks;
      const pct = grandTotal ? Math.round((grandDone / grandTotal) * 100) : 0;
      pctEl.textContent = `${pct}%`;
      const mPctEl = $('#mobileProgressPct');
      if (mPctEl) mPctEl.textContent = `${pct}%`;
    } catch {
      // ignore if offline
    }
  }

  function toggleSetItem(setObj, storageKey, value) {
    if (setObj.has(value)) setObj.delete(value);
    else setObj.add(value);
    writeStorage(storageKey, Array.from(setObj));
    updateHeaderProgress();
  }

  function toggleCreatureDone(id) {
    toggleSetItem(state.creaturesDone, STORAGE.creaturesDone, Number(id));
  }
  function toggleRecipeDone(id) {
    toggleSetItem(state.recipesDone, STORAGE.recipesDone, Number(id));
  }
  function toggleCraftingDone(id) {
    toggleSetItem(state.craftingDone, STORAGE.craftingDone, Number(id));
  }
  function toggleSetMemberDone(setId, memberId) {
    toggleSetItem(state.setMembersDone, STORAGE.setMembersDone, `${setId}:${memberId}`);
  }
  function toggleCropVariantDone(seedId, plantId) {
    toggleSetItem(state.cropVariantsDone, STORAGE.cropVariantsDone, `${seedId}:${plantId}`);
  }
  function toggleFlowerDone(plantId) {
    toggleSetItem(state.flowersDone, STORAGE.flowersDone, Number(plantId));
  }
  function toggleNeighborAffinityDone(name, tier) {
    toggleSetItem(state.neighborAffinityDone, STORAGE.neighborAffinityDone, `${name}:${tier}`);
  }
  function toggleNeighborDecorDone(decorId) {
    toggleSetItem(state.neighborDecorDone, STORAGE.neighborDecorDone, Number(decorId));
  }
  function toggleCodeRedeemed(codeId) {
    toggleSetItem(state.codesRedeemed, STORAGE.codesRedeemed, String(codeId));
    updateCodesNavBadge();
  }
  function toggleAchTier(ach, tierNum) {
    const key = `${ach.id}:${tierNum}`;
    const wasDone = state.achTiersDone.has(key);
    if (wasDone) {
      for (const t of ach.tiers) {
        if (t.tier >= tierNum) state.achTiersDone.delete(`${ach.id}:${t.tier}`);
      }
    } else {
      for (const t of ach.tiers) {
        if (t.tier <= tierNum) state.achTiersDone.add(`${ach.id}:${t.tier}`);
      }
    }
    writeStorage(STORAGE.achTiersDone, Array.from(state.achTiersDone));
  }

  function isWishlisted(type, id) {
    const key = `${type}:${id}`;
    return state.wishlist.some(w => w.key === key);
  }

  function toggleWishlist(type, id, name, sub = '') {
    const key = `${type}:${id}`;
    const idx = state.wishlist.findIndex(w => w.key === key);
    let added = false;
    if (idx >= 0) {
      state.wishlist.splice(idx, 1);
    } else {
      state.wishlist.unshift({ key, type, id, name, sub });
      added = true;
    }
    writeStorage(STORAGE.wishlist, state.wishlist);
    updateWishlistBadge();
    showToast(added ? `已将「${name}」加入心愿单` : `已从心愿单移除「${name}」`);
    return added;
  }

  // ---------------- 反向用途关联索引 ----------------
  let reverseIndexPromise = null;
  async function getReverseIndex() {
    if (reverseIndexPromise) return reverseIndexPromise;
    reverseIndexPromise = (async () => {
      const [crafting, cooking, sets, neighbors] = await Promise.all([
        loadData('crafting'),
        loadData('cooking'),
        loadData('sets'),
        loadData('neighbors'),
      ]);

      const craftByMatId = new Map();
      const craftByMatName = new Map();
      const craftByProdId = new Map();
      const craftByProdName = new Map();
      const pushMap = (map, k, v) => {
        if (k === undefined || k === null || k === '') return;
        if (!map.has(k)) map.set(k, []);
        const arr = map.get(k);
        if (!arr.includes(v)) arr.push(v);
      };

      for (const c of crafting) {
        pushMap(craftByProdId, Number(c.productId), c);
        pushMap(craftByProdName, c.productName, c);
        for (const m of c.mats || []) {
          pushMap(craftByMatId, Number(m.id), c);
          pushMap(craftByMatName, m.name, c);
        }
      }

      const cookByMatId = new Map();
      const cookByMatName = new Map();
      for (const r of cooking) {
        for (const x of r.exact || []) {
          pushMap(cookByMatId, Number(x.itemId), r);
          pushMap(cookByMatName, x.name, r);
        }
        for (const x of r.conds || []) {
          if (x.itemId) pushMap(cookByMatId, Number(x.itemId), r);
          if (x.itemName) pushMap(cookByMatName, x.itemName, r);
        }
      }

      const setsByMemberId = new Map();
      const setsByMemberName = new Map();
      for (const s of sets) {
        for (const m of s.members || []) {
          pushMap(setsByMemberId, Number(m.id), s);
          pushMap(setsByMemberName, m.name, s);
        }
      }

      const decorByItemName = new Map();
      const prefByItemId = new Map();
      const prefByItemName = new Map();
      for (const n of neighbors) {
        for (const d of n.decor || []) {
          for (const req of d.reqs || []) {
            if (req.item) pushMap(decorByItemName, req.item, { neighbor: n, decor: d, qty: req.qty });
          }
        }
        for (const p of n.prefs?.like || []) {
          pushMap(prefByItemId, Number(p.id), { neighbor: n, kind: 'like' });
          pushMap(prefByItemName, p.name, { neighbor: n, kind: 'like' });
        }
        for (const p of n.prefs?.dislike || []) {
          pushMap(prefByItemId, Number(p.id), { neighbor: n, kind: 'dislike' });
          pushMap(prefByItemName, p.name, { neighbor: n, kind: 'dislike' });
        }
      }

      return {
        crafting,
        cooking,
        craftByMatId,
        craftByMatName,
        craftByProdId,
        craftByProdName,
        cookByMatId,
        cookByMatName,
        setsByMemberId,
        setsByMemberName,
        decorByItemName,
        prefByItemId,
        prefByItemName,
      };
    })();
    return reverseIndexPromise;
  }

  function findReverseUsages(idx, itemId, itemName) {
    const numId = Number(itemId);
    const usedInCrafting = new Set([
      ...(idx.craftByMatId.get(numId) || []),
      ...(idx.craftByMatName.get(itemName) || []),
    ]);
    const craftedBy = new Set([
      ...(idx.craftByProdId.get(numId) || []),
      ...(idx.craftByProdName.get(itemName) || []),
    ]);
    const usedInCooking = new Set([
      ...(idx.cookByMatId.get(numId) || []),
      ...(idx.cookByMatName.get(itemName) || []),
    ]);
    const inSets = new Set([
      ...(idx.setsByMemberId.get(numId) || []),
      ...(idx.setsByMemberName.get(itemName) || []),
    ]);
    const inDecor = idx.decorByItemName.get(itemName) || [];
    const prefSeen = new Set();
    const inPrefs = [];
    for (const p of [...(idx.prefByItemId.get(numId) || []), ...(idx.prefByItemName.get(itemName) || [])]) {
      const k = `${p.neighbor.name}:${p.kind}`;
      if (!prefSeen.has(k)) {
        prefSeen.add(k);
        inPrefs.push(p);
      }
    }
    return {
      usedInCrafting: Array.from(usedInCrafting),
      craftedBy: Array.from(craftedBy),
      usedInCooking: Array.from(usedInCooking),
      inSets: Array.from(inSets),
      inDecor,
      inPrefs,
    };
  }

  function renderReverseUsageSection(containerEl, itemId, itemName) {
    if (!containerEl || !itemName) return;
    getReverseIndex().then(idx => {
      if (!document.body.contains(containerEl)) return;
      const u = findReverseUsages(idx, itemId, itemName);
      const total = u.usedInCrafting.length + u.craftedBy.length + u.usedInCooking.length + u.inSets.length + u.inDecor.length + u.inPrefs.length;
      if (!total) {
        containerEl.innerHTML = `<div class="kv-label">未检出直接关联的家具制作、菜谱、套组、友邻喜好或委托。</div>`;
        return;
      }
      const links = [];
      const rowsHtml = [];

      for (const c of u.craftedBy.slice(0, 4)) {
        const li = links.push({ type: 'crafting', raw: c }) - 1;
        rowsHtml.push(`<button class="usage-item" data-u-idx="${li}" type="button"><div class="search-item-main">${renderThumb(c.icon, c.productName, 'sm')}<div><strong>${esc(c.productName)}</strong><div class="kv-label">由家具制作获得 · ${esc(c.matsText || '查看配方')}</div></div></div><span class="tag tag-green">家具成品</span></button>`);
      }
      for (const c of u.usedInCrafting.slice(0, 8)) {
        const li = links.push({ type: 'crafting', raw: c }) - 1;
        rowsHtml.push(`<button class="usage-item" data-u-idx="${li}" type="button"><div class="search-item-main">${renderThumb(c.icon, c.productName, 'sm')}<div><strong>${esc(c.productName)}</strong><div class="kv-label">${esc(c.matsText)}</div></div></div><span class="tag tag-blue">家具材料</span></button>`);
      }
      for (const r of u.usedInCooking.slice(0, 8)) {
        const li = links.push({ type: 'cooking', raw: r }) - 1;
        rowsHtml.push(`<button class="usage-item" data-u-idx="${li}" type="button"><div class="search-item-main">${renderThumb(r.icon, r.name, 'sm')}<div><strong>${esc(r.name)}</strong><div class="kv-label">${esc(r.appliance)} · ${esc(r.summary || r.exactText)}</div></div></div><span class="tag tag-gold">烹饪原料</span></button>`);
      }
      for (const s of u.inSets.slice(0, 4)) {
        const li = links.push({ type: 'set', raw: s }) - 1;
        rowsHtml.push(`<button class="usage-item" data-u-idx="${li}" type="button"><div class="search-item-main">${renderThumb(s.icon, s.name, 'sm')}<div><strong>${esc(s.name)}</strong><div class="kv-label">${esc(s.type)} · 共 ${s.members.length} 件</div></div></div><span class="tag tag-purple">所属套组</span></button>`);
      }
      for (const d of u.inDecor.slice(0, 4)) {
        const li = links.push({ type: 'neighbor', raw: d.neighbor }) - 1;
        rowsHtml.push(`<button class="usage-item" data-u-idx="${li}" type="button"><div><strong>${esc(d.neighbor.name)} · ${esc(d.decor.title)}</strong><div class="kv-label">家装委托指定物品${d.qty ? ` ×${d.qty}` : ''}</div></div><span class="tag tag-pink">友邻委托</span></button>`);
      }
      for (const p of u.inPrefs.slice(0, 6)) {
        const li = links.push({ type: 'neighbor', raw: p.neighbor }) - 1;
        const isLike = p.kind === 'like';
        rowsHtml.push(`<button class="usage-item" data-u-idx="${li}" type="button"><div><strong>${esc(p.neighbor.name)}</strong><div class="kv-label">${isLike ? '送礼喜好：友邻喜欢的物品' : '送礼雷区：友邻反感的物品'}</div></div><span class="tag ${isLike ? 'tag-green' : 'tag-red'}">${isLike ? '♥ 友邻喜欢' : '✕ 友邻反感'}</span></button>`);
      }

      const extraCraft = u.usedInCrafting.length > 8 ? `（另有 ${u.usedInCrafting.length - 8} 张图纸）` : '';
      containerEl.innerHTML = `
        <div class="usage-list">${rowsHtml.join('')}</div>
        ${extraCraft ? `<div class="kv-label" style="margin-top:6px;">${extraCraft}</div>` : ''}
      `;
      $$('[data-u-idx]', containerEl).forEach(btn => btn.addEventListener('click', () => {
        const hit = links[Number(btn.dataset.uIdx)];
        if (!hit) return;
        if (hit.type === 'crafting') showCraftDetail(hit.raw);
        else if (hit.type === 'cooking') showRecipeDetail(hit.raw);
        else if (hit.type === 'set') showSetDetail(hit.raw);
        else if (hit.type === 'neighbor') showNeighborDetail(hit.raw);
      }));
    }).catch(() => {
      if (document.body.contains(containerEl)) {
        containerEl.innerHTML = `<div class="kv-label">反向关联加载失败。</div>`;
      }
    });
  }

  // ---------------- 抽屉 ----------------
  function openDrawer(eyebrow, title, bodyHtml) {
    $('#drawerEyebrow').textContent = eyebrow || '';
    $('#drawerTitle').textContent = title || '';
    $('#drawerBody').innerHTML = bodyHtml || '';
    $('#detailDrawer').hidden = false;
    document.body.style.overflow = 'hidden';
  }

  function closeDrawer() {
    $('#detailDrawer').hidden = true;
    document.body.style.overflow = '';
  }

  // 制作清单抽屉
  async function openCraftBagDrawer() {
    const crafting = await loadData('crafting');
    const map = new Map(crafting.map(c => [String(c.id), c]));
    const entries = Object.entries(state.craftBag)
      .map(([id, qty]) => ({ item: map.get(id), qty: Number(qty) || 0 }))
      .filter(e => e.item && e.qty > 0);

    if (!entries.length) {
      openDrawer('制作清单计算器', '材料清单为空', `
        <div class="empty-state">
          <p>还没有加入任何家具制作配方。</p>
          <p style="margin-top:8px;"><a class="btn btn-primary btn-sm" href="#/crafting" id="goCraftingFromBag">前往家具制作添加</a></p>
        </div>
      `);
      $('#goCraftingFromBag')?.addEventListener('click', closeDrawer);
      return;
    }

    const matTotals = new Map();
    for (const { item, qty } of entries) {
      for (const m of item.mats || []) {
        const prev = matTotals.get(m.name) || { name: m.name, id: m.id, icon: m.icon || '', qty: 0 };
        if (!prev.icon && m.icon) prev.icon = m.icon;
        prev.qty += (Number(m.qty) || 1) * qty;
        matTotals.set(m.name, prev);
      }
    }
    const sortedMats = Array.from(matTotals.values()).sort((a, b) => b.qty - a.qty);

    const body = `
      <div class="detail-section">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px;">
          <h3 style="margin:0;">所需材料汇总（共 ${sortedMats.length} 种）</h3>
          <button class="btn btn-secondary btn-sm" id="copyCraftMatsBtn" type="button">📋 复制材料清单</button>
        </div>
        <div class="mat-list">
          ${sortedMats.map(m => `<span class="mat-pill">${renderPillIcon(m.icon, m.name)}${esc(m.name)} <strong>×${m.qty}</strong></span>`).join('')}
        </div>
      </div>
      <div class="detail-section">
        <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:8px;">
          <h3 style="margin:0;">已选制作项（${entries.length}）</h3>
          <button class="btn btn-ghost btn-sm" id="clearCraftBagBtn" type="button">清空清单</button>
        </div>
        <div class="grid" style="gap:8px;">
          ${entries.map(({ item, qty }) => `
            <div class="kv-item" style="display:flex;align-items:center;justify-content:space-between;gap:10px;">
              <div class="search-item-main">
                ${renderThumb(item.icon, item.productName, 'sm')}
                <div>
                  <div class="kv-val">${esc(item.productName)}</div>
                  <div class="kv-label">${esc(item.matsText || '无材料记录')}</div>
                </div>
              </div>
              <div style="display:flex;align-items:center;gap:6px;flex-shrink:0;">
                <button class="icon-btn" style="min-width:30px;height:30px;" data-bag-delta="-1" data-bag-id="${item.id}" type="button">−</button>
                <strong style="min-width:22px;text-align:center;">${qty}</strong>
                <button class="icon-btn" style="min-width:30px;height:30px;" data-bag-delta="1" data-bag-id="${item.id}" type="button">+</button>
              </div>
            </div>
          `).join('')}
        </div>
      </div>
    `;
    openDrawer('制作清单计算器', '材料需求统计', body);
    $('#copyCraftMatsBtn')?.addEventListener('click', () => {
      const lines = [
        '【星布谷地 · 制作材料汇总】',
        ...sortedMats.map(m => `- ${m.name} ×${m.qty}`),
        '',
        '【计划制作项】',
        ...entries.map(({ item, qty }) => `- ${item.productName} ×${qty}`),
      ];
      copyText(lines.join('\n'), '已复制制作材料清单');
    });
    $('#clearCraftBagBtn')?.addEventListener('click', () => {
      state.craftBag = {};
      writeStorage(STORAGE.craftBag, state.craftBag);
      updateCraftBagBadge();
      openCraftBagDrawer();
      showToast('已清空制作清单');
    });
    $$('[data-bag-delta]', $('#drawerBody')).forEach(btn => {
      btn.addEventListener('click', () => {
        addToCraftBag(btn.dataset.bagId, Number(btn.dataset.bagDelta));
        openCraftBagDrawer();
      });
    });
  }

  // 心愿单抽屉
  async function openWishlistDrawer() {
    const list = state.wishlist;
    const typeLabel = {
      creature: '🦋 生物图鉴',
      cooking: '🍵 烹饪菜谱',
      crafting: '🛠️ 家具制作',
      set: '🏡 风格套组',
      flower: '🌸 花株花材',
      item: '📦 全物图鉴',
    };
    if (!list.length) {
      openDrawer('我的心愿单', '心愿单为空', `
        <div class="empty-state">
          <p>点击任意生物、菜谱、家具图纸、套组、花株或全物图鉴的 <strong>☆ 星标</strong>，即可收藏到这里方便查漏补缺或和搭子互换。</p>
        </div>
      `);
      return;
    }
    const grouped = new Map();
    for (const w of list) {
      if (!grouped.has(w.type)) grouped.set(w.type, []);
      grouped.get(w.type).push(w);
    }
    const body = `
      <div class="action-row">
        <button class="btn btn-primary btn-sm" id="copyWishlistBtn" type="button">📋 复制心愿单文本</button>
        <button class="btn btn-ghost btn-sm" id="clearWishlistBtn" type="button">清空心愿单</button>
      </div>
      ${Array.from(grouped.entries()).map(([type, items]) => `
        <div class="detail-section">
          <h3>${esc(typeLabel[type] || type)}（${items.length}）</h3>
          <div class="grid" style="gap:8px;">
            ${items.map(w => `
              <div class="kv-item" style="display:flex;align-items:center;justify-content:space-between;gap:10px;">
                <div style="cursor:pointer;flex:1;" data-wl-open="${esc(w.key)}">
                  <div class="kv-val">${esc(w.name)}</div>
                  ${w.sub ? `<div class="kv-label">${esc(w.sub)}</div>` : ''}
                </div>
                <button class="icon-btn" style="min-width:30px;height:30px;" data-wl-del="${esc(w.key)}" type="button" title="移除">✕</button>
              </div>
            `).join('')}
          </div>
        </div>
      `).join('')}
    `;
    openDrawer('我的心愿单', `共收藏 ${list.length} 项`, body);
    $('#copyWishlistBtn')?.addEventListener('click', () => {
      const lines = ['【星布谷地 · 我的心愿单】'];
      for (const [type, items] of grouped.entries()) {
        lines.push(`\n${typeLabel[type] || type} (${items.length})：`);
        items.forEach(w => lines.push(`- ${w.name}${w.sub ? ` (${w.sub})` : ''}`));
      }
      copyText(lines.join('\n'), '已复制心愿单文本');
    });
    $('#clearWishlistBtn')?.addEventListener('click', () => {
      state.wishlist = [];
      writeStorage(STORAGE.wishlist, []);
      updateWishlistBadge();
      openWishlistDrawer();
      showToast('已清空心愿单');
    });
    $$('[data-wl-del]', $('#drawerBody')).forEach(btn => btn.addEventListener('click', () => {
      state.wishlist = state.wishlist.filter(w => w.key !== btn.dataset.wlDel);
      writeStorage(STORAGE.wishlist, state.wishlist);
      updateWishlistBadge();
      openWishlistDrawer();
    }));
    $$('[data-wl-open]', $('#drawerBody')).forEach(el => el.addEventListener('click', async () => {
      const hit = state.wishlist.find(w => w.key === el.dataset.wlOpen);
      if (!hit) return;
      if (hit.type === 'creature') {
        const arr = await loadData('creatures');
        const obj = arr.find(x => String(x.id) === String(hit.id));
        if (obj) showCreatureDetail(obj);
      } else if (hit.type === 'cooking') {
        const arr = await loadData('cooking');
        const obj = arr.find(x => String(x.id) === String(hit.id));
        if (obj) showRecipeDetail(obj);
      } else if (hit.type === 'crafting') {
        const arr = await loadData('crafting');
        const obj = arr.find(x => String(x.id) === String(hit.id));
        if (obj) showCraftDetail(obj);
      } else if (hit.type === 'set') {
        const arr = await loadData('sets');
        const obj = arr.find(x => `${x.type}_${x.id}` === String(hit.id) || String(x.id) === String(hit.id));
        if (obj) showSetDetail(obj);
      } else if (hit.type === 'item') {
        const data = await loadData('items');
        const row = data.rows.find(r => String(r[0]) === String(hit.id));
        if (row) showItemDetail(row);
      } else if (hit.type === 'flower') {
        closeDrawer();
        state.gardening.tab = 'flowers';
        state.gardening.q = hit.name;
        location.hash = '#/gardening';
      }
    }));
  }

  // 随手备忘录抽屉
  function openMemoDrawer() {
    const memos = state.memos;
    const body = `
      <div class="detail-section">
        <h3>新增一条随手记</h3>
        <textarea class="memo-textarea" id="memoInput" placeholder="记录稀有刷新点、杂交规律、今日星屿目标或和搭子互换的家具..."></textarea>
        <div class="action-row" style="margin-top:8px;">
          <button class="btn btn-primary btn-sm" id="addMemoBtn" type="button">+ 保存备忘</button>
          <button class="btn btn-ghost btn-sm" data-memo-tpl="【刷新点】" type="button">+ 刷新点</button>
          <button class="btn btn-ghost btn-sm" data-memo-tpl="【缺口互换】" type="button">+ 缺口互换</button>
          <button class="btn btn-ghost btn-sm" data-memo-tpl="【今日待办】" type="button">+ 今日待办</button>
          ${memos.length ? `<button class="btn btn-secondary btn-sm" id="copyAllMemosBtn" type="button" style="margin-left:auto;">📋 导出全部</button>` : ''}
        </div>
      </div>
      <div class="detail-section">
        <h3>已保存备忘（${memos.length}）</h3>
        ${memos.length ? `
          <div class="grid" style="gap:10px;">
            ${memos.map(m => `
              <div class="memo-card">
                <p class="memo-card-text">${esc(m.text)}</p>
                <div class="memo-card-foot">
                  <span>${esc(m.createdAt)}</span>
                  <div class="action-row">
                    <button class="btn btn-ghost btn-sm" style="padding:2px 8px;" data-memo-copy="${m.id}" type="button">复制</button>
                    <button class="btn btn-ghost btn-sm" style="padding:2px 8px;" data-memo-del="${m.id}" type="button">删除</button>
                  </div>
                </div>
              </div>
            `).join('')}
          </div>
        ` : `<div class="empty-state">还没有备忘记录，写一条试试吧。</div>`}
      </div>
    `;
    openDrawer('个人工具箱', '随手备忘录', body);
    const ta = $('#memoInput');
    $$('[data-memo-tpl]', $('#drawerBody')).forEach(btn => btn.addEventListener('click', () => {
      ta.value = `${btn.dataset.memoTpl} ${ta.value}`;
      ta.focus();
    }));
    $('#addMemoBtn')?.addEventListener('click', () => {
      const txt = (ta.value || '').trim();
      if (!txt) { showToast('请输入备忘内容'); return; }
      const now = new Date();
      const ts = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')} ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
      state.memos.unshift({ id: Date.now(), text: txt, createdAt: ts });
      writeStorage(STORAGE.memos, state.memos);
      updateJournalSummaryBadge();
      openMemoDrawer();
      showToast('已保存备忘');
    });
    $('#copyAllMemosBtn')?.addEventListener('click', () => {
      const text = state.memos.map(m => `[${m.createdAt}]\n${m.text}`).join('\n\n---\n\n');
      copyText(text, '已复制全部备忘录');
    });
    $$('[data-memo-copy]', $('#drawerBody')).forEach(btn => btn.addEventListener('click', () => {
      const hit = state.memos.find(m => String(m.id) === btn.dataset.memoCopy);
      if (hit) copyText(hit.text, '已复制该条备忘');
    }));
    $$('[data-memo-del]', $('#drawerBody')).forEach(btn => btn.addEventListener('click', () => {
      state.memos = state.memos.filter(m => String(m.id) !== btn.dataset.memoDel);
      writeStorage(STORAGE.memos, state.memos);
      updateJournalSummaryBadge();
      openMemoDrawer();
      showToast('已删除备忘');
    }));
  }

  // 数据备份与缺漏文本分享抽屉
  function buildBackupPayload() {
    return {
      app: 'petit-planet-wiki',
      schemaVersion: 2,
      exportedAt: new Date().toISOString(),
      data: {
        creaturesDone: Array.from(state.creaturesDone),
        recipesDone: Array.from(state.recipesDone),
        craftingDone: Array.from(state.craftingDone),
        setMembersDone: Array.from(state.setMembersDone),
        cropVariantsDone: Array.from(state.cropVariantsDone),
        flowersDone: Array.from(state.flowersDone),
        achTiersDone: Array.from(state.achTiersDone),
        neighborAffinityDone: Array.from(state.neighborAffinityDone),
        neighborDecorDone: Array.from(state.neighborDecorDone),
        craftBag: state.craftBag,
        wishlist: state.wishlist,
        memos: state.memos,
        codesRedeemed: Array.from(state.codesRedeemed),
      },
    };
  }

  function applyBackupPayload(parsed) {
    const d = parsed?.data || parsed;
    if (!d || typeof d !== 'object') throw new Error('无效的备份 JSON 格式');
    if (Array.isArray(d.creaturesDone)) { state.creaturesDone = new Set(d.creaturesDone.map(Number)); writeStorage(STORAGE.creaturesDone, Array.from(state.creaturesDone)); }
    if (Array.isArray(d.recipesDone)) { state.recipesDone = new Set(d.recipesDone.map(Number)); writeStorage(STORAGE.recipesDone, Array.from(state.recipesDone)); }
    if (Array.isArray(d.craftingDone)) { state.craftingDone = new Set(d.craftingDone.map(Number)); writeStorage(STORAGE.craftingDone, Array.from(state.craftingDone)); }
    if (Array.isArray(d.setMembersDone)) { state.setMembersDone = new Set(d.setMembersDone.map(String)); writeStorage(STORAGE.setMembersDone, Array.from(state.setMembersDone)); }
    if (Array.isArray(d.cropVariantsDone)) { state.cropVariantsDone = new Set(d.cropVariantsDone.map(String)); writeStorage(STORAGE.cropVariantsDone, Array.from(state.cropVariantsDone)); }
    if (Array.isArray(d.flowersDone)) { state.flowersDone = new Set(d.flowersDone.map(Number)); writeStorage(STORAGE.flowersDone, Array.from(state.flowersDone)); }
    if (Array.isArray(d.achTiersDone)) { state.achTiersDone = new Set(d.achTiersDone.map(String)); writeStorage(STORAGE.achTiersDone, Array.from(state.achTiersDone)); }
    if (Array.isArray(d.neighborAffinityDone)) { state.neighborAffinityDone = new Set(d.neighborAffinityDone.map(String)); writeStorage(STORAGE.neighborAffinityDone, Array.from(state.neighborAffinityDone)); }
    if (Array.isArray(d.neighborDecorDone)) { state.neighborDecorDone = new Set(d.neighborDecorDone.map(Number)); writeStorage(STORAGE.neighborDecorDone, Array.from(state.neighborDecorDone)); }
    if (d.craftBag && typeof d.craftBag === 'object') { state.craftBag = d.craftBag; writeStorage(STORAGE.craftBag, state.craftBag); }
    if (Array.isArray(d.wishlist)) { state.wishlist = d.wishlist; writeStorage(STORAGE.wishlist, state.wishlist); }
    if (Array.isArray(d.memos)) { state.memos = d.memos; writeStorage(STORAGE.memos, state.memos); }
    if (Array.isArray(d.codesRedeemed)) { state.codesRedeemed = new Set(d.codesRedeemed.map(String)); writeStorage(STORAGE.codesRedeemed, Array.from(state.codesRedeemed)); }
    updateCraftBagBadge();
    updateWishlistBadge();
  }

  async function buildMissingText(kind) {
    if (kind === 'creatures') {
      const arr = await loadData('creatures');
      const miss = arr.filter(c => !state.creaturesDone.has(Number(c.id)));
      return `【星布谷地 · 未收录生物 (${miss.length}/${arr.length})】\n` + miss.map(c => `- ${c.name}（${c.cat} · ${c.region} · ${c.time} · ${c.weather}）`).join('\n');
    }
    if (kind === 'cooking') {
      const arr = await loadData('cooking');
      const miss = arr.filter(r => !state.recipesDone.has(Number(r.id)));
      return `【星布谷地 · 未解锁/未烹饪菜谱 (${miss.length}/${arr.length})】\n` + miss.map(r => `- ${r.name}（${r.appliance} · ${r.typeCn}）`).join('\n');
    }
    if (kind === 'crafting') {
      const arr = await loadData('crafting');
      const miss = arr.filter(c => !state.craftingDone.has(Number(c.id)));
      return `【星布谷地 · 未解锁家具图纸 (${miss.length}/${arr.length})】\n` + miss.map(c => `- ${c.productName}（${c.cardName}）`).join('\n');
    }
    if (kind === 'sets') {
      const arr = await loadData('sets');
      const lines = ['【星布谷地 · 套组缺件清单】'];
      let missCount = 0;
      for (const s of arr) {
        const missing = s.members.filter(m => !state.setMembersDone.has(`${s.id}:${m.id}`));
        if (missing.length) {
          missCount += missing.length;
          lines.push(`\n${s.name}（${s.type}，缺 ${missing.length}/${s.members.length}）：`);
          lines.push(missing.map(m => m.name).join('、'));
        }
      }
      lines[0] = `【星布谷地 · 套组缺件清单（共缺 ${missCount} 件）】`;
      return lines.join('\n');
    }
    if (kind === 'gardening') {
      const g = await loadData('gardening');
      const missFlowers = g.flowers.filter(f => !state.flowersDone.has(Number(f.plantId)));
      const lines = [`【星布谷地 · 未收集花株 (${missFlowers.length}/${g.flowers.length})】`];
      lines.push(missFlowers.map(f => f.plantName).join('、'));
      return lines.join('\n');
    }
    if (kind === 'wishlist') {
      if (!state.wishlist.length) return '心愿单当前为空。';
      return `【星布谷地 · 我的心愿单 (${state.wishlist.length})】\n` + state.wishlist.map(w => `- ${w.name}${w.sub ? ` (${w.sub})` : ''}`).join('\n');
    }
    return '';
  }

  function openBackupDrawer() {
    const body = `
      <div class="detail-section">
        <h3>1. 导出 / 导入全部收集进度（JSON 备份）</h3>
        <p class="detail-text" style="margin-bottom:10px;">包含生物、菜谱、家具制作、套组、种植花艺、成就、友邻打卡，以及制作清单、心愿单和备忘录，换浏览器或清缓存前建议导出保存。</p>
        <div class="action-row">
          <button class="btn btn-primary btn-sm" id="downloadBackupBtn" type="button">⬇ 下载 JSON 备份</button>
          <button class="btn btn-secondary btn-sm" id="copyBackupBtn" type="button">📋 复制备份文本</button>
          <label class="btn btn-secondary btn-sm" style="margin:0;">⬆ 从文件导入<input id="importFileInput" type="file" accept=".json,application/json" hidden /></label>
        </div>
      </div>
      <div class="detail-section">
        <h3>粘贴 JSON 文本恢复</h3>
        <textarea class="backup-textarea" id="importJsonArea" placeholder="将之前复制的 JSON 备份粘贴到这里，点击下方按钮恢复..."></textarea>
        <div class="action-row" style="margin-top:8px;">
          <button class="btn btn-secondary btn-sm" id="importPasteBtn" type="button">确认导入恢复</button>
        </div>
      </div>
      <div class="detail-section">
        <h3>2. 生成缺漏清单文本（发给搭子互换/自查）</h3>
        <div class="filter-row" style="margin-bottom:8px;">
          <select class="select-box" id="missingKindSelect" style="flex:1;">
            <option value="creatures">未收录生物图鉴</option>
            <option value="cooking">未解锁烹饪菜谱</option>
            <option value="crafting">未解锁家具图纸</option>
            <option value="sets">风格套组缺件</option>
            <option value="gardening">未收集花株</option>
            <option value="wishlist">我的心愿单</option>
          </select>
          <button class="btn btn-primary btn-sm" id="genMissingBtn" type="button">生成文本</button>
          <button class="btn btn-secondary btn-sm" id="copyMissingBtn" type="button">📋 复制</button>
        </div>
        <textarea class="backup-textarea" id="missingTextArea" readonly placeholder="选择类别后点击「生成文本」..."></textarea>
      </div>
    `;
    openDrawer('数据备份与分享', '存档管理与缺漏导出', body);

    $('#downloadBackupBtn')?.addEventListener('click', () => {
      const payload = JSON.stringify(buildBackupPayload(), null, 2);
      const blob = new Blob([payload], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const d = new Date();
      const stamp = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
      a.href = url;
      a.download = `petit-planet-wiki-backup-${stamp}.json`;
      a.click();
      URL.revokeObjectURL(url);
      showToast('已开始下载备份文件');
    });
    $('#copyBackupBtn')?.addEventListener('click', () => {
      copyText(JSON.stringify(buildBackupPayload()), '已复制 JSON 备份文本');
    });
    $('#importFileInput')?.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        const text = await file.text();
        applyBackupPayload(JSON.parse(text));
        showToast('备份已成功导入！');
        closeDrawer();
        navigate();
      } catch (err) {
        showToast(`导入失败：${err.message}`);
      }
    });
    $('#importPasteBtn')?.addEventListener('click', () => {
      const raw = ($('#importJsonArea')?.value || '').trim();
      if (!raw) { showToast('请先粘贴 JSON 文本'); return; }
      try {
        applyBackupPayload(JSON.parse(raw));
        showToast('备份已成功恢复！');
        closeDrawer();
        navigate();
      } catch (err) {
        showToast(`解析失败：${err.message}`);
      }
    });
    $('#genMissingBtn')?.addEventListener('click', async () => {
      const kind = $('#missingKindSelect').value;
      const ta = $('#missingTextArea');
      ta.value = '正在生成...';
      ta.value = await buildMissingText(kind);
    });
    $('#copyMissingBtn')?.addEventListener('click', async () => {
      const ta = $('#missingTextArea');
      if (!ta.value || ta.value === '正在生成...') {
        ta.value = await buildMissingText($('#missingKindSelect').value);
      }
      copyText(ta.value, '已复制缺漏清单文本');
    });
  }

  // ---------------- 详情渲染辅助 ----------------
  function showCreatureDetail(c) {
    const done = state.creaturesDone.has(Number(c.id));
    const wished = isWishlisted('creature', c.id);
    const heroImg = c.iconBig || c.icon;
    openDrawer(`生物图鉴 · ${c.cat}`, c.name, `
      ${c.gallery ? `
        <div class="creature-gallery-banner">
          <img src="${esc(c.gallery)}" alt="${esc(c.name)} 图鉴实机图" loading="lazy" decoding="async" onerror="this.parentElement.style.display='none'" />
        </div>` : ''}
      ${heroImg ? `
        <div class="drawer-hero">
          ${renderThumb(heroImg, c.name, 'lg')}
          <div style="flex:1;min-width:0;">
            <div class="card-sub" style="margin:0 0 8px;">${esc(c.en || '')} · ID ${c.id}</div>
            <div class="action-row">
              <button class="btn ${wished ? 'btn-secondary' : 'btn-ghost'} btn-sm" id="drawerWishCreature" type="button">${wished ? '★ 已在心愿单' : '☆ 心愿单'}</button>
              <button class="btn ${done ? 'btn-primary' : 'btn-secondary'} btn-sm" id="drawerToggleCreature" type="button">${done ? '✓ 已收录图鉴' : '+ 标记为已收录'}</button>
            </div>
          </div>
        </div>` : `
        <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;">
          <span class="card-sub" style="margin:0;">${esc(c.en || '')} · ID ${c.id}</span>
          <div class="action-row">
            <button class="btn ${wished ? 'btn-secondary' : 'btn-ghost'} btn-sm" id="drawerWishCreature" type="button">${wished ? '★ 已在心愿单' : '☆ 心愿单'}</button>
            <button class="btn ${done ? 'btn-primary' : 'btn-secondary'} btn-sm" id="drawerToggleCreature" type="button">${done ? '✓ 已收录图鉴' : '+ 标记为已收录'}</button>
          </div>
        </div>`}
      <div class="kv-grid">
        <div class="kv-item"><div class="kv-label">获取方式</div><div class="kv-val">${esc(c.method || '—')}</div></div>
        <div class="kv-item"><div class="kv-label">栖息地</div><div class="kv-val">${esc(c.habitat || '—')}</div></div>
        <div class="kv-item"><div class="kv-label">出没地区</div><div class="kv-val">${esc(c.region || '全地区')}</div></div>
        <div class="kv-item"><div class="kv-label">出没时段</div><div class="kv-val">${esc(c.time || '全天')}</div></div>
        <div class="kv-item"><div class="kv-label">天气条件</div><div class="kv-val">${esc(c.weather || '任意天气')}</div></div>
        <div class="kv-item"><div class="kv-label">活跃季节</div><div class="kv-val">${esc(c.season || '全年')}</div></div>
      </div>
      ${c.desc ? `<div class="detail-section"><h3>物品描述</h3><p class="detail-text">${esc(c.desc)}</p></div>` : ''}
      <div class="detail-section"><h3>获取途径</h3><p class="detail-text">${esc(c.source || c.method || '通过对应水域/栖息地采集获得')}</p></div>
      <div class="detail-section"><h3>🔍 关联内容与用途</h3><div id="drawerReverseUsage" class="kv-label">正在检索关联菜谱、家具制作、友邻喜好与委托...</div></div>
    `);
    $('#drawerToggleCreature')?.addEventListener('click', () => {
      toggleCreatureDone(c.id);
      showCreatureDetail(c);
      if (state.route === 'creatures') renderCreaturesList();
    });
    $('#drawerWishCreature')?.addEventListener('click', () => {
      toggleWishlist('creature', c.id, c.name, `${c.cat} · ${c.region}`);
      showCreatureDetail(c);
      if (state.route === 'creatures') renderCreaturesList();
    });
    renderReverseUsageSection($('#drawerReverseUsage'), c.id, c.name);
  }

  function showRecipeDetail(r) {
    const done = state.recipesDone.has(Number(r.id));
    const wished = isWishlisted('cooking', r.id);
    const heroImg = r.iconBig || r.icon;
    const hasColoredCond = (r.conds || []).some(x => x.tier && x.tier !== 'item');
    openDrawer(`烹饪菜谱 · ${r.typeCn}`, r.name, `
      <div class="drawer-hero">
        ${renderThumb(heroImg, r.name, 'lg')}
        <div style="flex:1;min-width:0;">
          <div class="card-meta" style="margin-bottom:8px;">
            <span class="tag tag-green">${esc(r.appliance)}</span>
            <span class="tag tag-gold">${esc(r.typeCn)}</span>
            ${r.recipeItem ? `<span class="tag">${esc(r.recipeItem)}</span>` : ''}
            <span class="tag">配方 #${r.id}</span>
          </div>
          <div class="action-row">
            <button class="btn ${wished ? 'btn-secondary' : 'btn-ghost'} btn-sm" id="drawerWishRecipe" type="button">${wished ? '★ 已在心愿单' : '☆ 心愿单'}</button>
            <button class="btn ${done ? 'btn-primary' : 'btn-secondary'} btn-sm" id="drawerToggleRecipe" type="button">${done ? '✓ 已解锁/已烹饪' : '+ 标记已收录'}</button>
          </div>
        </div>
      </div>
      ${r.desc ? `<div class="detail-section"><h3>菜品描述</h3><p class="detail-text">${esc(r.desc)}</p></div>` : ''}
      <div class="detail-section">
        <h3>所需食材</h3>
        <div class="mat-list">
          ${(r.conds && r.conds.length)
            ? r.conds.map(x => renderCookCondPill(x, false)).join('')
            : `<span class="detail-text">${esc(r.summary || '暂无食材记录')}</span>`}
        </div>
        ${hasColoredCond ? `<div class="kv-label" style="margin-top:6px;">提示：颜色标签代表食材品质或色系要求（如金色/紫色品质、红绿蓝黄等色系）。</div>` : ''}
      </div>
      ${(r.exact && r.exact.length) ? `
        <div class="detail-section">
          <h3>推荐示例组合</h3>
          <div class="mat-list">
            ${r.exact.map(x => `<span class="mat-pill">${renderPillIcon(x.icon, x.name)}${esc(x.name)} <strong>×${x.qty}</strong></span>`).join('')}
          </div>
        </div>` : ''}
      ${r.obtain ? `<div class="detail-section"><h3>菜谱获取途径</h3><p class="detail-text">${esc(r.obtain)}</p></div>` : ''}
      ${r.rawSourceHint ? `<div class="detail-section"><h3>原料来源提示</h3><p class="detail-text">${esc(r.rawSourceHint)}</p></div>` : ''}
    `);
    $('#drawerToggleRecipe')?.addEventListener('click', () => {
      toggleRecipeDone(r.id);
      showRecipeDetail(r);
      if (state.route === 'cooking') renderCookingList();
    });
    $('#drawerWishRecipe')?.addEventListener('click', () => {
      toggleWishlist('cooking', r.id, r.name, `${r.appliance} · ${r.typeCn}`);
      showRecipeDetail(r);
      if (state.route === 'cooking') renderCookingList();
    });
  }

  function showCraftDetail(c) {
    const inBag = Number(state.craftBag[String(c.id)]) || 0;
    const done = state.craftingDone.has(Number(c.id));
    const wished = isWishlisted('crafting', c.id);
    const heroImg = c.iconBig || c.icon;
    openDrawer(`家具制作 · ${c.group}`, c.productName, `
      <div class="drawer-hero">
        ${renderThumb(heroImg, c.productName, 'lg')}
        <div style="flex:1;min-width:0;">
          <div class="card-sub" style="margin:0 0 8px;">${esc(c.cardName)} · ID ${c.id}</div>
          <div class="action-row">
            <button class="btn ${wished ? 'btn-secondary' : 'btn-ghost'} btn-sm" id="drawerWishCraft" type="button">${wished ? '★ 心愿单' : '☆ 心愿单'}</button>
            <button class="btn ${done ? 'btn-primary' : 'btn-secondary'} btn-sm" id="drawerToggleCraft" type="button">${done ? '✓ 已解锁' : '+ 标记已解锁'}</button>
            <button class="btn btn-primary btn-sm" id="drawerAddCraft" type="button">+ 制作清单${inBag ? ` (${inBag})` : ''}</button>
          </div>
        </div>
      </div>
      ${c.desc ? `<div class="detail-section"><h3>成品介绍</h3><p class="detail-text">${esc(c.desc)}</p></div>` : ''}
      <div class="detail-section">
        <h3>所需制作材料</h3>
        <div class="mat-list">
          ${(c.mats && c.mats.length)
            ? c.mats.map(m => `<span class="mat-pill">${renderPillIcon(m.icon, m.name)}${esc(m.name)} <strong>×${m.qty}</strong></span>`).join('')
            : `<span class="detail-text">${esc(c.matsText || '无材料记录')}</span>`}
        </div>
      </div>
      ${c.cardSource ? `<div class="detail-section"><h3>制作图纸获取途径</h3><p class="detail-text">${esc(c.cardSource)}</p></div>` : ''}
      ${c.prodSource ? `<div class="detail-section"><h3>成品其他来源</h3><p class="detail-text">${esc(c.prodSource)}</p></div>` : ''}
      <div class="detail-section"><h3>🔍 成品关联与用途</h3><div id="drawerReverseUsage" class="kv-label">正在检索关联...</div></div>
    `);
    $('#drawerToggleCraft')?.addEventListener('click', () => {
      toggleCraftingDone(c.id);
      showCraftDetail(c);
      if (state.route === 'crafting') renderCraftingList();
    });
    $('#drawerWishCraft')?.addEventListener('click', () => {
      toggleWishlist('crafting', c.id, c.productName, c.cardName);
      showCraftDetail(c);
      if (state.route === 'crafting') renderCraftingList();
    });
    $('#drawerAddCraft')?.addEventListener('click', () => {
      addToCraftBag(c.id, 1);
      showToast(`已加入「${c.productName}」到制作清单`);
      showCraftDetail(c);
      if (state.route === 'crafting') renderCraftingList();
    });
    renderReverseUsageSection($('#drawerReverseUsage'), c.productId, c.productName);
  }

  async function showNeighborDetail(n) {
    const idx = await getReverseIndex();
    const findCraftForReq = (itemName) => {
      if (!itemName) return null;
      const exact = idx.craftByProdName.get(itemName);
      if (exact && exact.length) return exact[0];
      return idx.crafting.find(c => c.productName && (c.productName.includes(itemName) || itemName.includes(c.productName))) || null;
    };

    const affDoneCount = n.affinity.filter(a => state.neighborAffinityDone.has(`${n.name}:${a.tier}`)).length;
    const decDoneCount = n.decor.filter(d => state.neighborDecorDone.has(Number(d.id))).length;

    const decorBlocks = n.decor.map(d => {
      const isDone = state.neighborDecorDone.has(Number(d.id));
      const matchedReqs = (d.reqs || []).map(r => ({
        req: r,
        craft: findCraftForReq(r.item),
      }));
      const craftableIds = matchedReqs.filter(x => x.craft).map(x => ({ id: x.craft.id, qty: Number(x.req.qty) || 1, name: x.craft.productName }));
      return `
        <div class="story-block" style="margin:0;">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:6px;">
            <div style="display:flex;align-items:center;gap:8px;">
              <button class="check-btn ${isDone ? 'checked' : ''}" data-dec-toggle="${d.id}" type="button" title="标记委托已完成">✓</button>
              <h4 style="margin:0;">${esc(d.title)}</h4>
            </div>
            <span class="tag ${d.diff === '进阶委托' ? 'tag-pink' : 'tag-gold'}">${esc(d.diff)}</span>
          </div>
          ${d.request ? `<p style="margin-bottom:6px;">「${esc(d.request)}」</p>` : ''}
          ${d.hint ? `<div class="kv-label" style="margin-bottom:6px;">提示：${esc(d.hint)}</div>` : ''}
          ${matchedReqs.length ? `
            <div class="mat-list" style="margin-bottom:8px;">
              ${matchedReqs.map(({ req, craft }) => `
                <span class="mat-pill">
                  ${craft ? renderPillIcon(craft.icon, craft.productName) : ''}${esc(req.item || req.group || req.template || '家具要求')}${req.qty ? ` <strong>×${req.qty}</strong>` : ''}
                  ${craft ? `<button class="btn btn-ghost btn-sm" style="padding:1px 7px;margin-left:4px;font-size:11px;" data-req-craft="${craft.id}" data-req-qty="${Number(req.qty) || 1}" type="button" title="加入制作材料清单">+清单</button>` : ''}
                </span>
              `).join('')}
            </div>` : ''}
          ${craftableIds.length ? `<button class="btn btn-secondary btn-sm" data-batch-decor-craft='${esc(JSON.stringify(craftableIds))}' type="button">🛠️ 一键将本委托可制作家具加入材料清单 (${craftableIds.length})</button>` : ''}
        </div>
      `;
    }).join('');

    const prefLikes = n.prefs?.like || [];
    const prefDislikes = n.prefs?.dislike || [];
    const storyImgs = n.storyImages || [];

    openDrawer('友邻档案', n.name, `
      <div class="card-meta">
        ${n.npcId ? `<span class="tag">NPC #${n.npcId}</span>` : ''}
        <span class="tag tag-green">亲密度 ${affDoneCount}/${n.affinity.length}</span>
        <span class="tag tag-gold">家装委托 ${decDoneCount}/${n.decor.length}</span>
        <span class="tag tag-purple">故事 ${n.stories.length} 篇</span>
        <span class="tag tag-blue">台词 ${n.quoteCount} 句</span>
        ${(prefLikes.length || prefDislikes.length) ? `<span class="tag tag-pink">喜好 ${prefLikes.length + prefDislikes.length} 项</span>` : ''}
      </div>
      ${(prefLikes.length || prefDislikes.length) ? `
        <div class="detail-section">
          <h3>🎁 送礼喜好速查</h3>
          ${prefLikes.length ? `
            <div style="margin-bottom:8px;">
              <div class="kv-label" style="margin-bottom:6px;">♥ 喜欢的礼物（额外提升亲密度）</div>
              <div class="mat-list">
                ${prefLikes.map(p => `<span class="mat-pill tier-like">${renderPillIcon(p.icon, p.name)}${esc(p.name)}</span>`).join('')}
              </div>
            </div>` : ''}
          ${prefDislikes.length ? `
            <div>
              <div class="kv-label" style="margin-bottom:6px;">✕ 反感的礼物（尽量避开）</div>
              <div class="mat-list">
                ${prefDislikes.map(p => `<span class="mat-pill tier-dislike">${renderPillIcon(p.icon, p.name)}${esc(p.name)}</span>`).join('')}
              </div>
            </div>` : ''}
        </div>` : ''}
      ${n.quotes.length ? `
        <div class="detail-section">
          <h3>经典台词摘录</h3>
          <div class="grid" style="gap:8px;">
            ${n.quotes.slice(0, 8).map(q => `<div class="quote-box">“${esc(q)}”</div>`).join('')}
          </div>
        </div>` : ''}
      ${n.affinity.length ? `
        <div class="detail-section">
          <h3>亲密度升级事项（点击圆圈打卡）</h3>
          <div class="grid" style="gap:8px;">
            ${n.affinity.map(a => {
              const done = state.neighborAffinityDone.has(`${n.name}:${a.tier}`);
              return `
                <div class="kv-item" style="display:flex;align-items:flex-start;gap:10px;">
                  <button class="check-btn ${done ? 'checked' : ''}" data-aff-tier="${a.tier}" type="button" title="标记已完成">✓</button>
                  <div style="flex:1;">
                    <div style="display:flex;justify-content:space-between;gap:8px;">
                      <strong>${esc(a.title || '亲密度事项')}</strong>
                      <span class="tag tag-green">Lv.${a.tier}</span>
                    </div>
                    ${a.cond ? `<div class="kv-label" style="margin-top:4px;">条件：${esc(a.cond)}</div>` : ''}
                    ${a.hint ? `<div class="kv-label" style="margin-top:2px;">${esc(a.hint)}</div>` : ''}
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        </div>` : ''}
      ${(n.decor.length || n.decorImage) ? `
        <div class="detail-section">
          <h3>家装委托要求（可联动加入制作清单）</h3>
          ${n.decorImage ? `
            <div class="media-card-img aspect-wide" style="margin-bottom:10px;">
              <img src="${esc(n.decorImage)}" alt="${esc(n.name)} 家装委托实景参考" loading="lazy" decoding="async" onerror="this.parentElement.style.display='none'" />
            </div>` : ''}
          <div class="grid" style="gap:10px;">${decorBlocks}</div>
        </div>` : ''}
      ${storyImgs.length ? `
        <div class="detail-section">
          <h3>🖼️ 友邻故事插画 (${storyImgs.length})</h3>
          <div class="media-grid-3">
            ${storyImgs.map((url, idx) => `
              <a class="media-card-img aspect-square" href="${esc(url)}" target="_blank" rel="noopener" title="点击查看大图">
                <img src="${esc(url)}" alt="${esc(n.name)} 故事插画 ${idx + 1}" loading="lazy" decoding="async" onerror="this.parentElement.style.display='none'" />
              </a>
            `).join('')}
          </div>
        </div>` : ''}
      ${n.stories.length ? `
        <div class="detail-section">
          <h3>友邻故事集</h3>
          ${n.stories.map(s => `
            <div class="story-block">
              <h4>${esc(s.title)}</h4>
              <p>${esc(s.body)}</p>
            </div>
          `).join('')}
        </div>` : ''}
    `);

    const body = $('#drawerBody');
    $$('[data-aff-tier]', body).forEach(btn => btn.addEventListener('click', () => {
      toggleNeighborAffinityDone(n.name, btn.dataset.affTier);
      showNeighborDetail(n);
      if (state.route === 'neighbors') renderNeighborsList();
    }));
    $$('[data-dec-toggle]', body).forEach(btn => btn.addEventListener('click', () => {
      toggleNeighborDecorDone(btn.dataset.decToggle);
      showNeighborDetail(n);
      if (state.route === 'neighbors') renderNeighborsList();
    }));
    $$('[data-req-craft]', body).forEach(btn => btn.addEventListener('click', () => {
      addToCraftBag(btn.dataset.reqCraft, Number(btn.dataset.reqQty) || 1);
      showToast('已加入制作材料清单');
    }));
    $$('[data-batch-decor-craft]', body).forEach(btn => btn.addEventListener('click', () => {
      try {
        const items = JSON.parse(btn.dataset.batchDecorCraft);
        for (const it of items) addToCraftBag(it.id, it.qty || 1);
        showToast(`已将 ${items.length} 件可制作家具加入材料清单`);
      } catch {
        // ignore
      }
    }));
  }

  async function showSetDetail(s) {
    const idx = await getReverseIndex();
    const doneCount = s.members.filter(m => state.setMembersDone.has(`${s.id}:${m.id}`)).length;
    const allDone = s.members.length > 0 && doneCount === s.members.length;
    const wished = isWishlisted('set', `${s.type}_${s.id}`);
    const isSuit = s.type === '服装套组';

    openDrawer(s.type, s.name, `
      ${s.icon ? `<div class="drawer-banner ${isSuit ? 'is-suit' : ''}"><img src="${esc(s.icon)}" alt="${esc(s.name)}" loading="lazy" decoding="async" onerror="this.parentElement.style.display='none'" /></div>` : ''}
      <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;">
        <div class="card-meta">
          <span class="tag tag-green">${esc(s.type)}</span>
          <span class="tag tag-gold">已集 ${doneCount} / ${s.members.length} 件</span>
          ${s.en ? `<span class="tag">${esc(s.en)}</span>` : ''}
        </div>
        <div class="action-row">
          <button class="btn ${wished ? 'btn-secondary' : 'btn-ghost'} btn-sm" id="drawerWishSet" type="button">${wished ? '★ 已在心愿单' : '☆ 心愿单'}</button>
          <button class="btn btn-secondary btn-sm" id="drawerToggleAllSet" type="button">${allDone ? '全部取消' : '一键集齐'}</button>
        </div>
      </div>
      ${s.desc ? `<div class="detail-section"><h3>套组介绍</h3><p class="detail-text">${esc(s.desc)}</p></div>` : ''}
      ${(s.frames && s.frames.length) ? `
        <div class="detail-section">
          <h3>🎬 实机动态展示帧 (${s.frames.length})</h3>
          <div class="media-grid-2">
            ${s.frames.map((url, idx) => `
              <a class="media-card-img aspect-wide" href="${esc(url)}" target="_blank" rel="noopener" title="点击查看大图">
                <img src="${esc(url)}" alt="${esc(s.name)} 实机展示帧 ${idx + 1}" loading="lazy" decoding="async" onerror="this.parentElement.style.display='none'" />
              </a>
            `).join('')}
          </div>
        </div>` : ''}
      <div class="detail-section">
        <h3>成员列表与获取途径（点击圆圈逐件打卡）</h3>
        <div class="grid" style="gap:8px;">
          ${s.members.map(m => {
            const done = state.setMembersDone.has(`${s.id}:${m.id}`);
            const craft = (idx.craftByProdId.get(Number(m.id)) || idx.craftByProdName.get(m.name) || [])[0];
            return `
              <div class="kv-item" style="display:flex;align-items:center;gap:10px;">
                <button class="check-btn ${done ? 'checked' : ''}" data-set-member="${m.id}" type="button" title="标记已收集">✓</button>
                ${renderThumb(m.icon, m.name, 'sm')}
                <div style="flex:1;min-width:0;">
                  <div class="kv-val">${esc(m.name)} <span style="font-weight:400;font-size:12px;color:var(--text-muted);">#${m.id}</span></div>
                  <div class="kv-label" style="margin-top:3px;">${esc(m.source || '暂无直接获取途径说明')}</div>
                </div>
                ${craft ? `<button class="btn btn-ghost btn-sm" data-set-craft="${craft.id}" type="button">+清单</button>` : ''}
              </div>
            `;
          }).join('')}
        </div>
      </div>
    `);

    const body = $('#drawerBody');
    $('#drawerWishSet')?.addEventListener('click', () => {
      toggleWishlist('set', `${s.type}_${s.id}`, s.name, `${s.type} · ${s.members.length} 件`);
      showSetDetail(s);
      if (state.route === 'sets') renderSetsList();
    });
    $('#drawerToggleAllSet')?.addEventListener('click', () => {
      for (const m of s.members) {
        const key = `${s.id}:${m.id}`;
        if (allDone) state.setMembersDone.delete(key);
        else state.setMembersDone.add(key);
      }
      writeStorage(STORAGE.setMembersDone, Array.from(state.setMembersDone));
      showSetDetail(s);
      if (state.route === 'sets') renderSetsList();
    });
    $$('[data-set-member]', body).forEach(btn => btn.addEventListener('click', () => {
      toggleSetMemberDone(s.id, btn.dataset.setMember);
      showSetDetail(s);
      if (state.route === 'sets') renderSetsList();
    }));
    $$('[data-set-craft]', body).forEach(btn => btn.addEventListener('click', () => {
      addToCraftBag(btn.dataset.setCraft, 1);
      showToast('已加入制作材料清单');
    }));
  }

  function showCropDetail(crop) {
    const doneCount = crop.variants.filter(v => state.cropVariantsDone.has(`${crop.seedId}:${v.plantId}`)).length;
    const allDone = crop.variants.length > 0 && doneCount === crop.variants.length;
    const heroImg = crop.iconBig || crop.icon;
    openDrawer('种植作物档案', crop.seedName, `
      <div class="drawer-hero">
        ${renderThumb(heroImg, crop.seedName, 'lg')}
        <div style="flex:1;min-width:0;">
          <div class="card-meta" style="margin-bottom:8px;">
            <span class="tag tag-gold">已收获形态 ${doneCount} / ${crop.variants.length}</span>
            <span class="tag ${crop.days ? 'tag-green' : ''}">${crop.days ? `${crop.days} 天成熟` : '周期未明文'}</span>
          </div>
          <button class="btn btn-secondary btn-sm" id="drawerToggleAllCrop" type="button">${allDone ? '全部取消' : '一键全收'}</button>
        </div>
      </div>
      <div class="kv-grid">
        <div class="kv-item"><div class="kv-label">种子编号</div><div class="kv-val">#${crop.seedId}</div></div>
        <div class="kv-item"><div class="kv-label">明文结果天数</div><div class="kv-val">${crop.days ? `${crop.days} 天` : '配置未明文标注'}</div></div>
        <div class="kv-item"><div class="kv-label">对应幼苗</div><div class="kv-val">${esc(crop.sprout || '—')}</div></div>
        <div class="kv-item"><div class="kv-label">配置果株变体数</div><div class="kv-val">${crop.variantCount || crop.variants.length} 种</div></div>
      </div>
      ${crop.source ? `<div class="detail-section"><h3>种子获取途径</h3><p class="detail-text">${esc(crop.source)}</p></div>` : ''}
      <div class="detail-section">
        <h3>收获形态与变异明细（点击圆圈打卡）</h3>
        <div class="card-meta" style="margin-bottom:10px;">
          <span class="tag tag-gold">金色果王</span>
          <span class="tag tag-purple">紫色品质（奇异 / 丰硕）</span>
          <span class="tag tag-green">普通品质</span>
          <span class="tag tag-gray">次品 / 瘦小</span>
        </div>
        <div class="grid" style="gap:8px;">
          ${crop.variants.map(v => {
            const done = state.cropVariantsDone.has(`${crop.seedId}:${v.plantId}`);
            const fClass = formTagClass(v.formCode, v.form);
            const rClass = rankTagClass(v.rankCode, v.rank);
            return `
              <div class="kv-item" style="display:flex;align-items:center;gap:10px;">
                <button class="check-btn ${done ? 'checked' : ''}" data-crop-var="${v.plantId}" type="button" title="标记已种出">✓</button>
                ${renderThumb(v.icon, v.fruitName || v.plantName, 'sm')}
                <div style="flex:1;min-width:0;">
                  <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
                    <strong>${esc(v.fruitName || v.plantName)}</strong>
                    <div class="card-meta">
                      ${v.form ? `<span class="tag ${fClass}">${esc(v.form)}</span>` : ''}
                      ${v.rank ? `<span class="tag ${rClass}">${esc(v.rank)}</span>` : ''}
                    </div>
                  </div>
                  <div class="kv-label" style="margin-top:4px;">果株：${esc(v.plantName)}${v.mutation ? ` · 变异色：${esc(v.mutation)}` : ''}</div>
                </div>
              </div>
            `;
          }).join('')}
        </div>
      </div>
    `);
    $('#drawerToggleAllCrop')?.addEventListener('click', () => {
      for (const v of crop.variants) {
        const key = `${crop.seedId}:${v.plantId}`;
        if (allDone) state.cropVariantsDone.delete(key);
        else state.cropVariantsDone.add(key);
      }
      writeStorage(STORAGE.cropVariantsDone, Array.from(state.cropVariantsDone));
      showCropDetail(crop);
      if (state.route === 'gardening') renderGardeningTab();
    });
    $$('[data-crop-var]', $('#drawerBody')).forEach(btn => btn.addEventListener('click', () => {
      toggleCropVariantDone(crop.seedId, btn.dataset.cropVar);
      showCropDetail(crop);
      if (state.route === 'gardening') renderGardeningTab();
    }));
  }

  function showItemDetail(row) {
    const [id, name, en, group, tag, source, desc, icon, iconBig] = row;
    const wished = isWishlisted('item', id);
    const heroImg = iconBig || icon;
    openDrawer(`全物图鉴 · ${group}`, name, `
      ${heroImg ? `
        <div class="drawer-hero">
          ${renderThumb(heroImg, name, 'lg')}
          <div style="flex:1;min-width:0;">
            <div class="card-sub" style="margin:0 0 8px;">ID #${id}${en ? ` · ${esc(en)}` : ''}</div>
            <button class="btn ${wished ? 'btn-secondary' : 'btn-ghost'} btn-sm" id="drawerWishItem" type="button">${wished ? '★ 已在心愿单' : '☆ 加入心愿单'}</button>
          </div>
        </div>` : `
        <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;">
          <span class="card-sub" style="margin:0;">ID #${id}${en ? ` · ${esc(en)}` : ''}</span>
          <button class="btn ${wished ? 'btn-secondary' : 'btn-ghost'} btn-sm" id="drawerWishItem" type="button">${wished ? '★ 已在心愿单' : '☆ 加入心愿单'}</button>
        </div>`}
      <div class="kv-grid">
        <div class="kv-item"><div class="kv-label">物品编号</div><div class="kv-val">#${id}</div></div>
        <div class="kv-item"><div class="kv-label">英文名</div><div class="kv-val">${esc(en || '—')}</div></div>
        <div class="kv-item"><div class="kv-label">浏览分组</div><div class="kv-val">${esc(group || '其他')}</div></div>
        <div class="kv-item"><div class="kv-label">原始标签</div><div class="kv-val">${esc(tag || '—')}</div></div>
      </div>
      ${desc ? `<div class="detail-section"><h3>物品描述</h3><p class="detail-text">${esc(desc)}</p></div>` : ''}
      <div class="detail-section">
        <h3>获取途径</h3>
        <p class="detail-text">${esc(source || '安装包暂未记录直接获取途径文字')}</p>
      </div>
      <div class="detail-section">
        <h3>🔍 反向用途与关联（这东西留着还是卖掉？）</h3>
        <div id="drawerReverseUsage" class="kv-label">正在检索家具制作、菜谱、套组、友邻喜好与委托...</div>
      </div>
    `);
    $('#drawerWishItem')?.addEventListener('click', () => {
      toggleWishlist('item', id, name, `${group}${tag ? ` · ${tag}` : ''}`);
      showItemDetail(row);
      if (state.route === 'items') renderItemsTable();
    });
    renderReverseUsageSection($('#drawerReverseUsage'), id, name);
  }

  // ---------------- 活动日历与兑换码时效辅助 ----------------
  function formatCnYmd(ms) {
    const d = new Date(ms);
    try {
      return new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Shanghai',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).format(d);
    } catch {
      const utc8 = new Date(d.getTime() + 8 * 3600 * 1000);
      return utc8.toISOString().slice(0, 10);
    }
  }

  function formatCnClock(ms = Date.now()) {
    try {
      return new Intl.DateTimeFormat('zh-CN', {
        timeZone: 'Asia/Shanghai',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      }).format(new Date(ms));
    } catch {
      return new Date(ms).toLocaleString();
    }
  }

  function formatDurationDiff(targetMs, nowMs) {
    const diff = Math.max(0, targetMs - nowMs);
    const totalMins = Math.floor(diff / 60000);
    const days = Math.floor(totalMins / 1440);
    const hours = Math.floor((totalMins % 1440) / 60);
    const mins = totalMins % 60;
    if (days > 0) return `${days}天${hours}小时`;
    if (hours > 0) return `${hours}小时${mins}分`;
    return `${Math.max(1, mins)}分钟`;
  }

  function getActivityStatus(act, nowMs = Date.now()) {
    const startMs = act.startTime ? Date.parse(act.startTime) : 0;
    const endMs = act.endTime ? Date.parse(act.endTime) : Infinity;
    if (startMs && nowMs < startMs) {
      return { key: 'upcoming', label: '即将开启', cls: 'tag-blue', hint: `距开启 ${formatDurationDiff(startMs, nowMs)}` };
    }
    if (endMs !== Infinity && nowMs >= endMs) {
      return { key: 'ended', label: '已结束', cls: 'tag-gray', hint: '活动已截止' };
    }
    if (endMs !== Infinity) {
      return { key: 'active', label: '进行中', cls: 'tag-green', hint: `距截止 ${formatDurationDiff(endMs, nowMs)}` };
    }
    return { key: 'active', label: '进行中', cls: 'tag-green', hint: '长期进行中' };
  }

  function getCodeStatus(item, nowMs = Date.now()) {
    const startMs = item.startTime ? Date.parse(item.startTime) : 0;
    const endMs = item.endTime ? Date.parse(item.endTime) : null;
    if (startMs && nowMs < startMs) {
      return { key: 'upcoming', label: '待生效', cls: 'tag-blue', hint: `${formatDurationDiff(startMs, nowMs)}后生效` };
    }
    if (endMs !== null && nowMs >= endMs) {
      return { key: 'expired', label: '已过期', cls: 'tag-gray', hint: '已过兑换截止时间' };
    }
    if (endMs !== null) {
      return { key: 'active', label: '可兑换 · 限时', cls: 'tag-gold', hint: `距截止 ${formatDurationDiff(endMs, nowMs)}` };
    }
    if (item.validityType === 'permanent') {
      return { key: 'permanent', label: '可兑换 · 长期有效', cls: 'tag-green', hint: '官方标注长期有效' };
    }
    return { key: 'unmarked', label: '可兑换 · 未标注截止', cls: 'tag-purple', hint: '官方未标注截止，建议尽早兑换' };
  }

  let pendingHomeFocus = '';

  // ---------------- 页面渲染器 ----------------
  async function renderHome(focusSection = '') {
    const activeFocus = focusSection || pendingHomeFocus;
    pendingHomeFocus = '';
    const [meta, world, sets, gardening, neighbors, creatures, cooking, crafting, eventsData] = await Promise.all([
      loadData('meta'),
      loadData('world'),
      loadData('sets'),
      loadData('gardening'),
      loadData('neighbors'),
      loadData('creatures'),
      loadData('cooking'),
      loadData('crafting'),
      loadData('events').catch(() => ({ activities: [], milestones: [], codes: [], redeemGuide: [] })),
    ]);
    eventsCache = eventsData;
    const c = meta.counts;
    const totalSetMembers = sets.reduce((sum, s) => sum + s.members.length, 0);
    const totalCropVariants = gardening.crops.reduce((sum, cr) => sum + cr.variants.length, 0);
    const totalNeighborTasks = neighbors.reduce((sum, n) => sum + n.affinity.length + n.decor.length, 0);
    const doneNeighborTasks = state.neighborAffinityDone.size + state.neighborDecorDone.size;

    const dashMetrics = [
      { route: 'creatures', label: '生物图鉴', done: state.creaturesDone.size, total: c.creatures },
      { route: 'cooking', label: '烹饪菜谱', done: state.recipesDone.size, total: c.recipes },
      { route: 'crafting', label: '家具图纸', done: state.craftingDone.size, total: c.crafting },
      { route: 'sets', label: '套组单件', done: state.setMembersDone.size, total: totalSetMembers },
      { route: 'gardening', label: '作物形态', done: state.cropVariantsDone.size, total: totalCropVariants },
      { route: 'gardening', label: '花株收集', done: state.flowersDone.size, total: c.flowers },
      { route: 'achievements', label: '成就档位', done: state.achTiersDone.size, total: c.achievementTiers },
      { route: 'neighbors', label: '友邻委托', done: doneNeighborTasks, total: totalNeighborTasks },
    ];
    const grandDone = dashMetrics.reduce((s, m) => s + Math.min(m.done, m.total), 0);
    const grandTotal = dashMetrics.reduce((s, m) => s + m.total, 0);
    const grandPct = grandTotal ? Math.round((grandDone / grandTotal) * 100) : 0;
    const pctEl = $('#headerProgressPct');
    if (pctEl) pctEl.textContent = `${grandPct}%`;

    const portals = [
      { route: 'creatures', group: 'eco', thumb: creatures[0]?.icon || 'assets/official/icon-task-ghost.png', title: '生物图鉴', count: `${c.creatures} 种`, desc: '鱼虫赶海图鉴，「此刻可抓」速筛与反向用途。' },
      { route: 'gardening', group: 'eco', thumb: 'assets/png/UISprite/Load/StarMap/Icon_Archpor_Green_B.png', title: '种植花艺', count: `${c.crops} 作物 / ${c.flowers} 花`, desc: '作物品质形态打卡、花株对照与稀有色培育。' },
      { route: 'items', group: 'eco', thumb: 'assets/png/UISprite/Load/Common/Icon_Coin_Luomi.png', title: '全物图鉴', count: `${c.items.toLocaleString()} 件`, desc: '极速检索具名物品与「反向用途」关联索引。' },
      { route: 'cooking', group: 'home', thumb: cooking[0]?.icon || 'assets/official/icon-task-video.png', title: '烹饪菜谱', count: `${c.recipes} 道`, desc: '按厨具筛选常规与秘制食谱，食材分色展示。' },
      { route: 'crafting', group: 'home', thumb: crafting[0]?.icon || 'assets/official/icon-tab-bag.png', title: '家具制作', count: `${c.crafting} 张`, desc: '家具图纸成品图标、打卡与一键汇总材料清单。' },
      { route: 'sets', group: 'home', thumb: sets[0]?.icon || 'assets/official/icon-my-rewards.png', title: '风格套组', count: `${c.sets} 套`, desc: '家具服装套组展示图、单件打卡与缺件导出。' },
      { route: 'neighbors', group: 'world', thumb: NPC_AVATARS[1010], title: '友邻档案', count: `${c.neighbors} 位`, desc: '送礼喜好速查、亲密度任务、家装实景与故事。' },
      { route: 'world', group: 'world', thumb: 'assets/png/UISprite/Load/StarMap/Icon_Archpor_Blue_B.png', title: '星海奇季', count: `${c.islands} 岛屿`, desc: '星海岛屿主题、奇季章节剧情与电视购物。' },
      { route: 'achievements', group: 'world', thumb: 'assets/official/icon-my-rewards.png', title: '成就系统', count: `${c.achievements} 项`, desc: '六大成长路线成就多档位递进追踪星光目标。' },
      { route: 'guides', group: 'world', thumb: 'assets/official/icon-task-chat.png', title: '生活指南', count: `${c.guides} 篇`, desc: '生活问答与实机教学配图，支持 PC / 触屏切换。' },
    ];

    const nowMs = Date.now();
    const timeCtx = getCurrentTimeContext();
    const validCodes = (eventsData.codes || []).filter(cd => getCodeStatus(cd, nowMs).key !== 'expired');
    const cnCodesCount = validCodes.filter(cd => cd.region === '国服').length;
    const intlCodesCount = validCodes.filter(cd => cd.region === '国际服').length;
    if (state.homeCodeRegion !== '国服' && state.homeCodeRegion !== '国际服') state.homeCodeRegion = '国服';
    const season = world.season || { name: '沐雪季', subtitle: '落日余晖时', passName: '星海季契', chapters: [] };
    const seasonChapters = season.chapters || [];
    if (state.homeSeasonIdx >= seasonChapters.length) state.homeSeasonIdx = 0;

    $('#appMain').innerHTML = `
      <!-- 0. 活动周期时间轴（置顶） -->
      <div id="homeTimelineWrap"></div>

      <!-- 1. 首屏：双页绘本手账工作台 -->
      <section class="storybook-spread-wrap">
        <img class="spread-cat-ear" src="assets/official/deco-cat-ear.png" alt="" aria-hidden="true" />
        <div class="storybook-spread">
          <!-- 左页：当季奇季大图展示 + 此刻可抓 -->
          <div class="spread-left-page home-season-left">
            <div class="home-season-head">
              <div class="spread-kicker" style="margin:0;">
                <img class="official-star-bullet" src="assets/official/star-brown.png" alt="" />
                <span class="paper-pill-tag warm">当季奇季 · ${esc(season.name)}</span>
                <span class="paper-pill-tag">${esc(season.subtitle)}</span>
                <img class="official-new-sticker" src="assets/official/badge-new.png" alt="NEW" />
              </div>
              <a class="today-block-link" href="#/world">全部章节 (${seasonChapters.length}) →</a>
            </div>

            <div class="home-season-showcase" id="homeSeasonShowcase">
              <a class="home-season-stage" id="homeSeasonStageLink" href="#/world" title="点击进入星海奇季查看全部剧情与岛屿">
                <img id="homeSeasonImg" src="" alt="" />
                <div class="home-season-scrim"></div>
                <div class="home-season-overlay">
                  <div class="home-season-badges">
                    <span class="tag tag-gold" id="homeSeasonVol">上卷</span>
                    <span class="tag tag-blue" id="homeSeasonTaskCount">28 步任务</span>
                  </div>
                  <div class="home-season-caption">
                    <h1 id="homeSeasonTitle">星布谷地攻略百科</h1>
                    <p id="homeSeasonDesc"></p>
                  </div>
                </div>
              </a>
              ${seasonChapters.length > 1 ? `
                <button class="home-season-arrow is-prev" id="homeSeasonPrev" type="button" aria-label="上一章" title="上一章">
                  <img src="assets/official/arrow-left.png" alt="" />
                </button>
                <button class="home-season-arrow is-next" id="homeSeasonNext" type="button" aria-label="下一章" title="下一章">
                  <img src="assets/official/arrow-right.png" alt="" />
                </button>
                <div class="home-season-dots" id="homeSeasonDots" role="tablist" aria-label="切换奇季章节封面">
                  ${seasonChapters.map((ch, idx) => `
                    <button class="home-season-dot ${idx === state.homeSeasonIdx ? 'is-active' : ''}" data-season-idx="${idx}" type="button" title="${esc(ch.title)}">
                      <span>0${idx + 1}</span>
                      <b>${esc(ch.title)}</b>
                    </button>
                  `).join('')}
                </div>
              ` : ''}
            </div>

            <div class="home-left-bottom-bar">
              <button class="home-catch-hero-btn" id="homeQuickCatchBtn" type="button">
                <img src="assets/official/icon-task-ghost.png" alt="" />
                <div class="home-catch-meta">
                  <strong>此刻可抓生物 ↗</strong>
                  <span>${esc(timeCtx.hhmm)} · ${esc(timeCtx.period)} · ${esc(timeCtx.season)} 可捕获鱼虫赶海速筛</span>
                </div>
                <span class="home-catch-go">去查看</span>
              </button>
            </div>
          </div>

          <!-- 右页：暖鹅黄检索与可用兑换码便签 -->
          <div class="spread-right-page home-today-desk">
            <div class="today-desk-top">
              <div class="right-page-title">
                <img class="official-star-bullet" src="assets/official/star-brown.png" alt="" />
                <span>星布谷地攻略百科</span>
              </div>
              <button class="today-catch-btn" id="homeJumpEventsBtn" type="button">
                <span>官方活动 ↓</span>
              </button>
            </div>

            <div class="today-desk-block">
              <form class="storybook-search-bar storybook-search-compact" id="heroSearchForm">
                <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
                <input id="heroSearchInput" type="search" placeholder="搜索生物、菜谱、家具、友邻、兑换码..." autocomplete="off" />
                <button class="storybook-search-btn" type="submit">
                  <span>检索</span>
                  <img class="btn-corner-star" src="assets/official/star-cream.png" alt="" />
                </button>
              </form>
              <div class="spread-hot-row" style="margin-top:2px;">
                <span>热门：</span>
                <button class="hot-chip" type="button" data-quick-q="三色锦鲤">三色锦鲤</button>
                <button class="hot-chip" type="button" data-quick-q="云果">云果</button>
                <button class="hot-chip" type="button" data-quick-q="麦田拾穗">麦田拾穗</button>
                <button class="hot-chip" type="button" data-quick-q="XBGD1204">XBGD1204</button>
                <button class="hot-chip" type="button" data-quick-q="浇水">浇水</button>
              </div>
            </div>

            <!-- 可用兑换码（点击复制） -->
            <div class="today-desk-block today-desk-codes-block" id="homeCodesDeskBlock">
              <div class="today-block-head">
                <span class="today-block-title">
                  <img src="assets/official/mascot-gift.png" alt="" />
                  <span>可用兑换码</span>
                </span>
                ${intlCodesCount > 0 ? `
                  <div class="home-code-region-tabs" id="homeCodeRegionTabs" role="tablist" aria-label="切换区服兑换码">
                    <button class="home-code-region-tab ${state.homeCodeRegion === '国服' ? 'is-active' : ''}" data-home-code-reg="国服" type="button">国服 (${cnCodesCount})</button>
                    <button class="home-code-region-tab ${state.homeCodeRegion === '国际服' ? 'is-active' : ''}" data-home-code-reg="国际服" type="button">国际服 (${intlCodesCount})</button>
                  </div>
                ` : ''}
              </div>
              <div class="home-cn-codes-scroll" id="homeCodesGrid" role="region" aria-label="可用兑换码列表"></div>
            </div>
          </div>
        </div>
      </section>

      <!-- 1. 攻略资料导航（10 项 · 5×2） -->
      <section class="wiki-section" id="wikiPortalsSection">
        <div class="section-head">
          <div class="section-title-group">
            <img class="official-star-bullet" src="assets/official/star-brown.png" alt="" />
            <h2 class="section-title">攻略资料导航</h2>
            <span class="section-sub">10 大核心图鉴与实用栏目，一站直达</span>
          </div>
          <div class="flat-tabs" id="homePortalTabs">
            <button class="flat-tab is-active" type="button" data-portal-filter="all">全部 (10)</button>
            <button class="flat-tab" type="button" data-portal-filter="eco">生态与全物 (3)</button>
            <button class="flat-tab" type="button" data-portal-filter="home">烹饪与家园 (3)</button>
            <button class="flat-tab" type="button" data-portal-filter="world">友邻与攻略 (4)</button>
          </div>
        </div>
        <div class="portal-grid portal-grid-compact portal-grid-home-10" id="homePortalGrid"></div>
      </section>

      <!-- 2. 我的小星球收集度（全宽 4×2 看板） -->
      <section class="wiki-section" id="wikiProgressSection">
        <div class="progress-storybook-board">
          <div class="section-head" style="margin:0;">
            <div class="section-title-group">
              <img class="official-star-bullet" src="assets/official/star-brown.png" alt="" />
              <h2 class="section-title">我的小星球收集度</h2>
              <span class="progress-total-pill">总进度 ${grandPct}% · ${grandDone} / ${grandTotal}</span>
            </div>
          </div>
          <div class="progress-grid progress-grid-compact">
            ${dashMetrics.map(m => {
              const pct = m.total ? Math.min(100, Math.round((m.done / m.total) * 100)) : 0;
              return `
                <a class="progress-item-card" href="#/${m.route}">
                  <div class="progress-card-top">
                    <span style="display:inline-flex;align-items:center;gap:6px;">
                      <img src="assets/official/star-brown.png" alt="" style="width:13px;height:13px;object-fit:contain;" />
                      <span>${esc(m.label)}</span>
                    </span>
                    <span class="progress-card-val">${m.done}/${m.total} (${pct}%)</span>
                  </div>
                  <div class="flat-bar"><div class="flat-bar-fill" style="width:${pct}%"></div></div>
                </a>
              `;
            }).join('')}
          </div>
        </div>
      </section>

      <!-- 3. 官方网页活动（海报大卡 + 奖励与折叠规则） -->
      <div id="homeEventsWrap"></div>
    `;

    function renderHomeCodesGrid() {
      const grid = $('#homeCodesGrid');
      if (!grid) return;
      const list = validCodes.filter(cd => cd.region === state.homeCodeRegion);
      if (!list.length) {
        grid.innerHTML = `<div class="today-empty-hint">暂无可用的${esc(state.homeCodeRegion)}兑换码</div>`;
        return;
      }
      grid.innerHTML = list.map(cd => {
        const st = getCodeStatus(cd, nowMs);
        const shortTag = cd.validityType === 'limited' ? '限时' : (cd.validityType === 'permanent' ? '长期' : '未标注');
        const tagCls = cd.validityType === 'limited' ? 'tag-gold' : (cd.validityType === 'permanent' ? 'tag-green' : 'tag-purple');
        return `
          <button class="home-cn-code-ticket" data-home-copy-code="${esc(cd.code)}" type="button" title="点击复制 ${esc(cd.code)}（${esc(st.hint)}）">
            <div class="home-cn-code-top">
              <code>${esc(cd.code)}</code>
              <span class="tag ${tagCls}" style="padding:1px 6px;font-size:10px;">${shortTag}</span>
            </div>
            <div class="home-cn-code-reward">${esc(cd.reward)}</div>
            <div class="home-cn-code-sub">
              <span class="home-cn-code-hint">${esc(st.hint)}</span>
              <span class="home-cn-code-copy">点击复制</span>
            </div>
          </button>
        `;
      }).join('');
      $$('[data-home-copy-code]', grid).forEach(btn => {
        btn.addEventListener('click', () => {
          const code = btn.dataset.homeCopyCode;
          if (code) copyText(code, `已复制兑换码：${code}`);
        });
      });
    }
    renderHomeCodesGrid();

    $$('#homeCodeRegionTabs [data-home-code-reg]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.homeCodeRegion = btn.dataset.homeCodeReg || '国服';
        $$('#homeCodeRegionTabs [data-home-code-reg]').forEach(b => b.classList.toggle('is-active', b === btn));
        renderHomeCodesGrid();
      });
    });

    function paintSeasonSlide(idx) {
      if (!seasonChapters.length) return;
      const safeIdx = ((idx % seasonChapters.length) + seasonChapters.length) % seasonChapters.length;
      state.homeSeasonIdx = safeIdx;
      const ch = seasonChapters[safeIdx];
      const cover = ch.photoImage || ch.cardImage || '';
      const img = $('#homeSeasonImg');
      if (img) {
        img.src = cover;
        img.alt = ch.title;
      }
      const vol = $('#homeSeasonVol');
      if (vol) vol.textContent = ch.volume || '奇季章节';
      const cnt = $('#homeSeasonTaskCount');
      if (cnt) cnt.textContent = `${ch.taskCount} 步任务`;
      const title = $('#homeSeasonTitle');
      if (title) title.textContent = ch.title;
      const desc = $('#homeSeasonDesc');
      if (desc) desc.textContent = (ch.summary || '').replace(/\n+/g, ' ');
      $$('#homeSeasonDots [data-season-idx]').forEach(btn => {
        btn.classList.toggle('is-active', Number(btn.dataset.seasonIdx) === safeIdx);
      });
    }
    paintSeasonSlide(state.homeSeasonIdx);

    $('#homeSeasonPrev')?.addEventListener('click', e => {
      e.preventDefault();
      paintSeasonSlide(state.homeSeasonIdx - 1);
    });
    $('#homeSeasonNext')?.addEventListener('click', e => {
      e.preventDefault();
      paintSeasonSlide(state.homeSeasonIdx + 1);
    });
    $$('#homeSeasonDots [data-season-idx]').forEach(btn => btn.addEventListener('click', () => {
      paintSeasonSlide(Number(btn.dataset.seasonIdx));
    }));

    function renderHomePortals(filter) {
      const grid = $('#homePortalGrid');
      if (!grid) return;
      const list = filter === 'all' ? portals : portals.filter(p => p.group === filter);
      grid.innerHTML = list.map(p => `
        <a class="portal-card portal-card-compact" href="#/${p.route}">
          <div class="portal-compact-head">
            <div class="portal-icon-box">
              <img src="${esc(p.thumb)}" alt="${esc(p.title)}" loading="lazy" decoding="async" />
            </div>
            <div class="portal-compact-title">
              <h3>${esc(p.title)}</h3>
              <span class="portal-count-pill">${esc(p.count)}</span>
            </div>
          </div>
          <p>${esc(p.desc)}</p>
        </a>
      `).join('');
    }
    renderHomePortals('all');

    paintActivitiesSection($('#homeEventsWrap'));
    paintTimelineSection($('#homeTimelineWrap'));

    $$('#homePortalTabs [data-portal-filter]').forEach(btn => {
      btn.addEventListener('click', () => {
        $$('#homePortalTabs [data-portal-filter]').forEach(b => b.classList.toggle('is-active', b === btn));
        renderHomePortals(btn.dataset.portalFilter || 'all');
      });
    });

    $('#heroSearchForm')?.addEventListener('submit', e => {
      e.preventDefault();
      openSearchModal($('#heroSearchInput')?.value || '');
    });
    $$('[data-quick-q]').forEach(btn => {
      btn.addEventListener('click', () => {
        const q = btn.dataset.quickQ || '';
        const inp = $('#heroSearchInput');
        if (inp) inp.value = q;
        openSearchModal(q);
      });
    });
    $('#homeQuickCatchBtn')?.addEventListener('click', () => {
      state.creatures.nowOnly = true;
      location.hash = '#/creatures';
    });
    $('#homeJumpEventsBtn')?.addEventListener('click', () => {
      $('#homeEventsSection')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });

    if (activeFocus === 'events') {
      setTimeout(() => $('#homeEventsSection')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
    } else if (activeFocus === 'timeline') {
      setTimeout(() => $('#homeTimelineWrap')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
    } else if (activeFocus === 'codes') {
      setTimeout(() => $('#homeCodesDeskBlock')?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 60);
    } else if (activeFocus && activeFocus.startsWith('act:')) {
      const actId = activeFocus.slice(4);
      setTimeout(() => $(`#eventAct_${actId}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 60);
    }
  }

  // 当前本地时段/季节辅助
  function getCurrentTimeContext() {
    const now = new Date();
    const h = now.getHours();
    const m = now.getMinutes();
    const month = now.getMonth() + 1;
    const period = (h >= 6 && h < 18) ? '白天' : '夜晚';
    const season = (month >= 3 && month <= 5) ? '春季' : (month >= 6 && month <= 8) ? '夏季' : (month >= 9 && month <= 11) ? '秋季' : '冬季';
    const hhmm = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
    return { hhmm, period, season };
  }

  // 1. 生物图鉴
  let creaturesData = [];
  async function renderCreatures() {
    creaturesData = await loadData('creatures');
    const regions = ['全部', ...new Set(creaturesData.map(x => x.region).filter(Boolean))];
    const times = ['全部', ...new Set(creaturesData.map(x => x.time).filter(Boolean))];
    const weathers = ['全部', ...new Set(creaturesData.map(x => x.weather).filter(Boolean))];
    const seasons = ['全部', ...new Set(creaturesData.map(x => x.season).filter(Boolean))];
    const cats = ['全部', '河鱼', '海鱼', '昆虫', '赶海生物'];
    const nowCtx = getCurrentTimeContext();

    $('#appMain').innerHTML = `
      <div class="page-head">
        <div>
          <h1 class="page-title">🦋 生物图鉴</h1>
          <p class="page-sub">涵盖河鱼、海鱼、昆虫与赶海生物的地区、栖息地、时段、天气、物品描述、获取途径与关联用途，支持当前时段一键查漏。</p>
        </div>
      </div>
      <div class="quick-now-banner">
        <div>🕒 当前本地时间 <strong>${nowCtx.hhmm}</strong>（推定：<strong>${nowCtx.period} · ${nowCtx.season}</strong>）— 快速筛选此刻出没且你尚未收录的生物</div>
        <button class="btn ${state.creatures.nowOnly ? 'btn-primary' : 'btn-secondary'} btn-sm" id="creatureNowToggle" type="button">
          ${state.creatures.nowOnly ? '✓ 仅看此刻可抓未收录' : '⚡ 只看此刻可抓且未收录'}
        </button>
      </div>
      <div class="progress-card" id="creatureProgress"></div>
      <div class="toolbar">
        <div class="chip-group" id="creatureCatChips">
          ${cats.map(cat => `<button class="chip ${state.creatures.cat === cat ? 'active' : ''}" data-cat="${esc(cat)}" type="button">${esc(cat)}</button>`).join('')}
          <button class="chip ${state.creatures.onlyTodo ? 'active' : ''}" id="creatureTodoToggle" type="button">仅看未收录</button>
        </div>
        <div class="filter-row">
          <input class="input-box" id="creatureSearch" type="search" placeholder="搜索生物名称、栖息地、物品描述或获取途径..." value="${esc(state.creatures.q)}" />
          <select class="select-box" id="creatureRegion">${regions.map(v => `<option value="${esc(v)}" ${state.creatures.region === v ? 'selected' : ''}>地区：${esc(v)}</option>`).join('')}</select>
          <select class="select-box" id="creatureTime">${times.map(v => `<option value="${esc(v)}" ${state.creatures.time === v ? 'selected' : ''}>时段：${esc(v)}</option>`).join('')}</select>
          <select class="select-box" id="creatureWeather">${weathers.map(v => `<option value="${esc(v)}" ${state.creatures.weather === v ? 'selected' : ''}>天气：${esc(v)}</option>`).join('')}</select>
          <select class="select-box" id="creatureSeason">${seasons.map(v => `<option value="${esc(v)}" ${state.creatures.season === v ? 'selected' : ''}>季节：${esc(v)}</option>`).join('')}</select>
          <span class="count-badge" id="creatureCount"></span>
        </div>
      </div>
      <div class="grid grid-3" id="creatureGrid"></div>
    `;

    $('#creatureNowToggle').addEventListener('click', (e) => {
      state.creatures.nowOnly = !state.creatures.nowOnly;
      const on = state.creatures.nowOnly;
      e.currentTarget.className = `btn ${on ? 'btn-primary' : 'btn-secondary'} btn-sm`;
      e.currentTarget.textContent = on ? '✓ 仅看此刻可抓未收录' : '⚡ 只看此刻可抓且未收录';
      renderCreaturesList();
    });
    $$('#creatureCatChips [data-cat]').forEach(btn => btn.addEventListener('click', () => {
      state.creatures.cat = btn.dataset.cat;
      $$('#creatureCatChips [data-cat]').forEach(b => b.classList.toggle('active', b === btn));
      renderCreaturesList();
    }));
    $('#creatureTodoToggle').addEventListener('click', (e) => {
      state.creatures.onlyTodo = !state.creatures.onlyTodo;
      e.currentTarget.classList.toggle('active', state.creatures.onlyTodo);
      renderCreaturesList();
    });
    $('#creatureSearch').addEventListener('input', e => { state.creatures.q = e.target.value; renderCreaturesList(); });
    $('#creatureRegion').addEventListener('change', e => { state.creatures.region = e.target.value; renderCreaturesList(); });
    $('#creatureTime').addEventListener('change', e => { state.creatures.time = e.target.value; renderCreaturesList(); });
    $('#creatureWeather').addEventListener('change', e => { state.creatures.weather = e.target.value; renderCreaturesList(); });
    $('#creatureSeason').addEventListener('change', e => { state.creatures.season = e.target.value; renderCreaturesList(); });

    renderCreaturesList();
  }

  function renderCreaturesList() {
    const f = state.creatures;
    const q = norm(f.q);
    const nowCtx = getCurrentTimeContext();
    const list = creaturesData.filter(c => {
      if (f.cat !== '全部' && c.cat !== f.cat) return false;
      if (f.region !== '全部' && c.region !== f.region) return false;
      if (f.time !== '全部' && c.time !== f.time) return false;
      if (f.weather !== '全部' && c.weather !== f.weather) return false;
      if (f.season !== '全部' && c.season !== f.season) return false;
      if (f.onlyTodo && state.creaturesDone.has(Number(c.id))) return false;
      if (f.nowOnly) {
        if (state.creaturesDone.has(Number(c.id))) return false;
        const timeOk = !c.time || c.time === '全天' || c.time === nowCtx.period;
        const seasonOk = !c.season || c.season === '全年' || c.season.includes(nowCtx.season);
        if (!timeOk || !seasonOk) return false;
      }
      if (q && !(`${c.name} ${c.en} ${c.habitat} ${c.region} ${c.desc || ''} ${c.source || ''}`).toLowerCase().includes(q)) return false;
      return true;
    });

    const total = creaturesData.length;
    const done = state.creaturesDone.size;
    const pct = total ? Math.round((done / total) * 100) : 0;
    $('#creatureProgress').innerHTML = `
      <div><strong>图鉴收集进度：${done} / ${total}</strong> <span style="color:var(--text-muted);font-size:13px;">(${pct}%)</span></div>
      <div class="progress-bar"><div class="progress-fill" style="width:${pct}%"></div></div>
      ${done ? `<button class="btn btn-ghost btn-sm" id="resetCreaturesDone" type="button">重置进度</button>` : ''}
    `;
    $('#resetCreaturesDone')?.addEventListener('click', () => {
      state.creaturesDone.clear();
      writeStorage(STORAGE.creaturesDone, []);
      renderCreaturesList();
      showToast('已重置生物收集记录');
    });

    $('#creatureCount').textContent = `匹配 ${list.length} / ${total}`;
    const grid = $('#creatureGrid');
    if (!list.length) {
      grid.innerHTML = `<div class="empty-state" style="grid-column:1/-1;">没有符合筛选条件的生物，试试放宽地区、天气或取消「此刻可抓」开关。</div>`;
      return;
    }
    grid.innerHTML = list.map(c => {
      const isDone = state.creaturesDone.has(Number(c.id));
      const isWish = isWishlisted('creature', c.id);
      const catClass = c.cat === '河鱼' ? 'tag-blue' : c.cat === '海鱼' ? 'tag-purple' : c.cat === '昆虫' ? 'tag-green' : 'tag-gold';
      return `
        <article class="card card-hover" data-creature-id="${c.id}">
          <div class="card-head">
            <div class="card-title-row">
              ${renderThumb(c.icon, c.name, 'md')}
              <div>
                <h3 class="card-title">${esc(c.name)}</h3>
                <div class="card-sub">${esc(c.habitat || c.method)}</div>
              </div>
            </div>
            <div class="card-actions">
              <button class="star-btn ${isWish ? 'active' : ''}" data-wish-creature="${c.id}" type="button" title="加入心愿单">${isWish ? '★' : '☆'}</button>
              <button class="check-btn ${isDone ? 'checked' : ''}" data-toggle-id="${c.id}" type="button" title="标记已收录">✓</button>
            </div>
          </div>
          <div class="card-meta">
            <span class="tag ${catClass}">${esc(c.cat)}</span>
            <span class="tag">📍 ${esc(c.region)}</span>
            <span class="tag">🕒 ${esc(c.time)}</span>
            <span class="tag">🌤 ${esc(c.weather)}</span>
            ${c.season && c.season !== '全年' ? `<span class="tag tag-pink">🗓 ${esc(c.season)}</span>` : ''}
          </div>
          ${c.desc ? `<p class="card-desc">${esc(c.desc)}</p>` : ''}
          <div class="card-foot">
            <span>获取：${esc((c.source || c.method || '野外采集').slice(0, 28))}${(c.source || c.method || '').length > 28 ? '…' : ''}</span>
            <span>详情与关联 →</span>
          </div>
        </article>
      `;
    }).join('');

    const map = new Map(list.map(x => [String(x.id), x]));
    $$('[data-toggle-id]', grid).forEach(btn => btn.addEventListener('click', e => {
      e.stopPropagation();
      toggleCreatureDone(btn.dataset.toggleId);
      renderCreaturesList();
    }));
    $$('[data-wish-creature]', grid).forEach(btn => btn.addEventListener('click', e => {
      e.stopPropagation();
      const c = map.get(btn.dataset.wishCreature);
      if (c) { toggleWishlist('creature', c.id, c.name, `${c.cat} · ${c.region}`); renderCreaturesList(); }
    }));
    $$('[data-creature-id]', grid).forEach(card => card.addEventListener('click', () => {
      const item = map.get(card.dataset.creatureId);
      if (item) showCreatureDetail(item);
    }));
  }

  // 2. 烹饪菜谱
  let cookingData = [];
  async function renderCooking() {
    cookingData = await loadData('cooking');
    const appliances = ['全部', ...new Set(cookingData.map(x => x.appliance).filter(Boolean))];
    const types = ['全部', '初始自带', '常规菜谱', '隐藏/秘制'];

    $('#appMain').innerHTML = `
      <div class="page-head">
        <div>
          <h1 class="page-title">🍵 烹饪菜谱</h1>
          <p class="page-sub">收录 ${cookingData.length} 道菜品的材料条件、推荐厨具、菜谱来源与收集打卡。</p>
        </div>
      </div>
      <div class="progress-card" id="cookProgress"></div>
      <div class="toolbar">
        <div class="chip-group" id="cookAppChips">
          ${appliances.map(a => `<button class="chip ${state.cooking.appliance === a ? 'active' : ''}" data-app="${esc(a)}" type="button">${esc(a)}</button>`).join('')}
          <button class="chip ${state.cooking.onlyTodo ? 'active' : ''}" id="cookTodoToggle" type="button">仅看未收录</button>
        </div>
        <div class="filter-row">
          <input class="input-box" id="cookSearch" type="search" placeholder="搜索菜品名、食材条件、获取方式..." value="${esc(state.cooking.q)}" />
          <select class="select-box" id="cookType">${types.map(t => `<option value="${esc(t)}" ${state.cooking.type === t ? 'selected' : ''}>类型：${esc(t)}</option>`).join('')}</select>
          <span class="count-badge" id="cookCount"></span>
        </div>
      </div>
      <div class="grid grid-3" id="cookGrid"></div>
    `;

    $$('#cookAppChips [data-app]').forEach(btn => btn.addEventListener('click', () => {
      state.cooking.appliance = btn.dataset.app;
      $$('#cookAppChips [data-app]').forEach(b => b.classList.toggle('active', b === btn));
      renderCookingList();
    }));
    $('#cookTodoToggle').addEventListener('click', e => {
      state.cooking.onlyTodo = !state.cooking.onlyTodo;
      e.currentTarget.classList.toggle('active', state.cooking.onlyTodo);
      renderCookingList();
    });
    $('#cookSearch').addEventListener('input', e => { state.cooking.q = e.target.value; renderCookingList(); });
    $('#cookType').addEventListener('change', e => { state.cooking.type = e.target.value; renderCookingList(); });
    renderCookingList();
  }

  function renderCookingList() {
    const f = state.cooking;
    const q = norm(f.q);
    const list = cookingData.filter(r => {
      if (f.appliance !== '全部' && r.appliance !== f.appliance) return false;
      if (f.type !== '全部' && r.typeCn !== f.type) return false;
      if (f.onlyTodo && state.recipesDone.has(Number(r.id))) return false;
      if (q && !(`${r.name} ${r.en} ${r.summary} ${r.exactText} ${r.obtain} ${r.desc}`).toLowerCase().includes(q)) return false;
      return true;
    });

    const total = cookingData.length;
    const done = state.recipesDone.size;
    const pct = total ? Math.round((done / total) * 100) : 0;
    $('#cookProgress').innerHTML = `
      <div><strong>菜谱收集进度：${done} / ${total}</strong> <span style="color:var(--text-muted);font-size:13px;">(${pct}%)</span></div>
      <div class="progress-bar"><div class="progress-fill" style="width:${pct}%"></div></div>
      ${done ? `<button class="btn btn-ghost btn-sm" id="resetRecipesDone" type="button">重置进度</button>` : ''}
    `;
    $('#resetRecipesDone')?.addEventListener('click', () => {
      state.recipesDone.clear();
      writeStorage(STORAGE.recipesDone, []);
      renderCookingList();
      showToast('已重置菜谱收集记录');
    });

    $('#cookCount').textContent = `匹配 ${list.length} / ${total}`;
    const grid = $('#cookGrid');
    if (!list.length) {
      grid.innerHTML = `<div class="empty-state" style="grid-column:1/-1;">没有找到匹配的菜谱。</div>`;
      return;
    }
    grid.innerHTML = list.map(r => {
      const isDone = state.recipesDone.has(Number(r.id));
      const isWish = isWishlisted('cooking', r.id);
      return `
        <article class="card card-hover" data-recipe-id="${r.id}">
          <div class="card-head">
            <div class="card-title-row">
              ${renderThumb(r.icon, r.name, 'md')}
              <div>
                <h3 class="card-title">${esc(r.name)}</h3>
                <div class="card-sub">${esc(r.en || r.recipeItem || '')}</div>
              </div>
            </div>
            <div class="card-actions">
              <button class="star-btn ${isWish ? 'active' : ''}" data-wish-recipe="${r.id}" type="button" title="加入心愿单">${isWish ? '★' : '☆'}</button>
              <button class="check-btn ${isDone ? 'checked' : ''}" data-toggle-recipe="${r.id}" type="button" title="标记已收录">✓</button>
            </div>
          </div>
          <div class="card-meta">
            <span class="tag tag-blue">🍳 ${esc(r.appliance)}</span>
            <span class="tag ${r.type === 'SECRET' ? 'tag-pink' : r.type === 'INNATE' ? 'tag-green' : 'tag-gold'}">${esc(r.typeCn)}</span>
          </div>
          ${(r.conds && r.conds.length)
            ? `<div class="mat-list">${r.conds.map(x => renderCookCondPill(x, true)).join('')}</div>`
            : `<p class="card-desc">${esc(r.summary || r.exactText || '点击查看详细配方')}</p>`}
          ${r.obtain ? `<div class="card-foot"><span>获取：${esc(r.obtain.slice(0, 32))}${r.obtain.length > 32 ? '…' : ''}</span></div>` : ''}
        </article>
      `;
    }).join('');
    const map = new Map(list.map(x => [String(x.id), x]));
    $$('[data-toggle-recipe]', grid).forEach(btn => btn.addEventListener('click', e => {
      e.stopPropagation();
      toggleRecipeDone(btn.dataset.toggleRecipe);
      renderCookingList();
    }));
    $$('[data-wish-recipe]', grid).forEach(btn => btn.addEventListener('click', e => {
      e.stopPropagation();
      const r = map.get(btn.dataset.wishRecipe);
      if (r) { toggleWishlist('cooking', r.id, r.name, `${r.appliance} · ${r.typeCn}`); renderCookingList(); }
    }));
    $$('[data-recipe-id]', grid).forEach(el => el.addEventListener('click', () => {
      const item = map.get(el.dataset.recipeId);
      if (item) showRecipeDetail(item);
    }));
  }

  // 3. 家具制作
  let craftingData = [];
  async function renderCrafting() {
    craftingData = await loadData('crafting');
    const groups = ['全部', ...new Set(craftingData.map(x => x.group).filter(Boolean))];

    $('#appMain').innerHTML = `
      <div class="page-head">
        <div>
          <h1 class="page-title">🛠️ 家具制作与材料计算器</h1>
          <p class="page-sub">收录 ${craftingData.length} 张家具制作图纸，支持勾选已解锁图纸，也可加入右上角制作清单汇总材料。</p>
        </div>
        <button class="btn btn-primary btn-sm" id="openBagFromCraft" type="button">🎒 查看制作材料清单</button>
      </div>
      <div class="progress-card" id="craftProgress"></div>
      <div class="toolbar">
        <div class="filter-row">
          <input class="input-box" id="craftSearch" type="search" placeholder="搜索成品名、制作图纸、所需材料（如：陨星矿石、碎木）..." value="${esc(state.crafting.q)}" />
          <select class="select-box" id="craftGroup">${groups.map(g => `<option value="${esc(g)}" ${state.crafting.group === g ? 'selected' : ''}>分组：${esc(g)}</option>`).join('')}</select>
          <button class="chip ${state.crafting.onlyTodo ? 'active' : ''}" id="craftTodoToggle" type="button">仅看未解锁</button>
          <span class="count-badge" id="craftCount"></span>
        </div>
      </div>
      <div class="grid grid-3" id="craftGrid"></div>
    `;

    $('#openBagFromCraft').addEventListener('click', openCraftBagDrawer);
    $('#craftTodoToggle').addEventListener('click', e => {
      state.crafting.onlyTodo = !state.crafting.onlyTodo;
      e.currentTarget.classList.toggle('active', state.crafting.onlyTodo);
      renderCraftingList();
    });
    $('#craftSearch').addEventListener('input', e => { state.crafting.q = e.target.value; renderCraftingList(); });
    $('#craftGroup').addEventListener('change', e => { state.crafting.group = e.target.value; renderCraftingList(); });
    renderCraftingList();
  }

  function renderCraftingList() {
    const f = state.crafting;
    const q = norm(f.q);
    const list = craftingData.filter(c => {
      if (f.group !== '全部' && c.group !== f.group) return false;
      if (f.onlyTodo && state.craftingDone.has(Number(c.id))) return false;
      if (q && !(`${c.productName} ${c.cardName} ${c.matsText} ${c.tag} ${c.cardSource}`).toLowerCase().includes(q)) return false;
      return true;
    });

    const total = craftingData.length;
    const done = state.craftingDone.size;
    const pct = total ? Math.round((done / total) * 100) : 0;
    $('#craftProgress').innerHTML = `
      <div><strong>家具图纸解锁进度：${done} / ${total}</strong> <span style="color:var(--text-muted);font-size:13px;">(${pct}%)</span></div>
      <div class="progress-bar"><div class="progress-fill" style="width:${pct}%"></div></div>
      ${done ? `<button class="btn btn-ghost btn-sm" id="resetCraftDone" type="button">重置进度</button>` : ''}
    `;
    $('#resetCraftDone')?.addEventListener('click', () => {
      state.craftingDone.clear();
      writeStorage(STORAGE.craftingDone, []);
      renderCraftingList();
      showToast('已重置家具图纸解锁记录');
    });

    $('#craftCount').textContent = `匹配 ${list.length} / ${total}`;
    const grid = $('#craftGrid');
    if (!list.length) {
      grid.innerHTML = `<div class="empty-state" style="grid-column:1/-1;">没有找到匹配的家具图纸。</div>`;
      return;
    }
    grid.innerHTML = list.map(c => {
      const qty = Number(state.craftBag[String(c.id)]) || 0;
      const isDone = state.craftingDone.has(Number(c.id));
      const isWish = isWishlisted('crafting', c.id);
      return `
        <article class="card card-hover" data-craft-id="${c.id}">
          <div class="card-head">
            <div class="card-title-row">
              ${renderThumb(c.icon, c.productName, 'md')}
              <div>
                <h3 class="card-title">${esc(c.productName)}</h3>
                <div class="card-sub">${esc(c.cardName)}</div>
              </div>
            </div>
            <div class="card-actions">
              <button class="star-btn ${isWish ? 'active' : ''}" data-wish-craft="${c.id}" type="button" title="加入心愿单">${isWish ? '★' : '☆'}</button>
              <button class="check-btn ${isDone ? 'checked' : ''}" data-toggle-craft="${c.id}" type="button" title="标记已解锁">✓</button>
            </div>
          </div>
          <div class="mat-list">
            ${(c.mats || []).map(m => `<span class="mat-pill">${renderPillIcon(m.icon, m.name)}${esc(m.name)} <strong>×${m.qty}</strong></span>`).join('')}
          </div>
          <div class="card-foot">
            <span>${esc((c.cardSource || c.group || '点击查看详情').slice(0, 22))}</span>
            <button class="btn ${qty ? 'btn-primary' : 'btn-secondary'} btn-sm" data-add-craft="${c.id}" type="button">
              ${qty ? `已加 ×${qty}` : '+ 加入清单'}
            </button>
          </div>
        </article>
      `;
    }).join('');

    const map = new Map(list.map(x => [String(x.id), x]));
    $$('[data-toggle-craft]', grid).forEach(btn => btn.addEventListener('click', e => {
      e.stopPropagation();
      toggleCraftingDone(btn.dataset.toggleCraft);
      renderCraftingList();
    }));
    $$('[data-wish-craft]', grid).forEach(btn => btn.addEventListener('click', e => {
      e.stopPropagation();
      const c = map.get(btn.dataset.wishCraft);
      if (c) { toggleWishlist('crafting', c.id, c.productName, c.cardName); renderCraftingList(); }
    }));
    $$('[data-add-craft]', grid).forEach(btn => btn.addEventListener('click', e => {
      e.stopPropagation();
      const id = btn.dataset.addCraft;
      const item = map.get(id);
      addToCraftBag(id, 1);
      showToast(`已将「${item?.productName || id}」加入制作清单`);
      renderCraftingList();
    }));
    $$('[data-craft-id]', grid).forEach(el => el.addEventListener('click', () => {
      const item = map.get(el.dataset.craftId);
      if (item) showCraftDetail(item);
    }));
  }

  // 4. 友邻档案
  const AVATAR_PALETTE = ['#4ea877', '#e09a3c', '#5a97cf', '#d46c85', '#8274c9', '#3f9c9c', '#c97a4b', '#6ea84f'];
  let neighborsData = [];
  async function renderNeighbors() {
    neighborsData = await loadData('neighbors');
    $('#appMain').innerHTML = `
      <div class="page-head">
        <div>
          <h1 class="page-title">🐾 友邻档案</h1>
          <p class="page-sub">点击任意友邻可打卡亲密度升级事项与家装委托，并一键把委托所需家具加入制作清单。</p>
        </div>
      </div>
      <div class="progress-card" id="neighborProgress"></div>
      <div class="toolbar">
        <div class="filter-row">
          <input class="input-box" id="neighborSearch" type="search" placeholder="搜索友邻名字、台词、故事或家装委托标题..." value="${esc(state.neighbors.q)}" />
          <span class="count-badge" id="neighborCount"></span>
        </div>
      </div>
      <div class="grid grid-3" id="neighborGrid"></div>
    `;
    $('#neighborSearch').addEventListener('input', e => { state.neighbors.q = e.target.value; renderNeighborsList(); });
    renderNeighborsList();
  }

  function renderNeighborsList() {
    const totalAff = neighborsData.reduce((s, n) => s + n.affinity.length, 0);
    const totalDec = neighborsData.reduce((s, n) => s + n.decor.length, 0);
    const doneAff = state.neighborAffinityDone.size;
    const doneDec = state.neighborDecorDone.size;
    const totalAll = totalAff + totalDec;
    const doneAll = doneAff + doneDec;
    const pct = totalAll ? Math.round((doneAll / totalAll) * 100) : 0;
    $('#neighborProgress').innerHTML = `
      <div><strong>友邻进度：亲密 ${doneAff}/${totalAff} · 家装委托 ${doneDec}/${totalDec}</strong> <span style="color:var(--text-muted);font-size:13px;">(${pct}%)</span></div>
      <div class="progress-bar"><div class="progress-fill" style="width:${pct}%"></div></div>
    `;

    const q = norm(state.neighbors.q);
    const list = neighborsData.filter(n => {
      if (!q) return true;
      const blob = `${n.name} ${n.quotes.join(' ')} ${n.decor.map(d => d.title).join(' ')} ${n.stories.map(s => s.title).join(' ')}`;
      return blob.toLowerCase().includes(q);
    });
    $('#neighborCount').textContent = `共 ${list.length} 位友邻`;
    const grid = $('#neighborGrid');
    if (!list.length) {
      grid.innerHTML = `<div class="empty-state" style="grid-column:1/-1;">没有找到匹配的友邻。</div>`;
      return;
    }
    grid.innerHTML = list.map((n, i) => {
      const bg = AVATAR_PALETTE[i % AVATAR_PALETTE.length];
      const nAffDone = n.affinity.filter(a => state.neighborAffinityDone.has(`${n.name}:${a.tier}`)).length;
      const nDecDone = n.decor.filter(d => state.neighborDecorDone.has(Number(d.id))).length;
      const prefCount = (n.prefs?.like?.length || 0) + (n.prefs?.dislike?.length || 0);
      const storyImgCount = (n.storyImages || []).length;
      const avatarSrc = n.npcId ? NPC_AVATARS[Number(n.npcId)] : '';
      return `
        <article class="card card-hover" data-neighbor-name="${esc(n.name)}">
          <div style="display:flex;align-items:center;gap:12px;">
            ${avatarSrc
              ? `<div class="avatar-photo-ring"><img src="${esc(avatarSrc)}" alt="${esc(n.name)}" loading="lazy" /></div>`
              : `<div class="avatar-badge" style="background:${bg};">${esc(n.name.slice(0, 1))}</div>`}
            <div>
              <h3 class="card-title">${esc(n.name)}</h3>
              <div class="card-sub">${n.npcId ? `NPC #${n.npcId}` : '星球友邻'}</div>
            </div>
          </div>
          <div class="card-meta">
            <span class="tag tag-green">亲密度 ${nAffDone}/${n.affinity.length}</span>
            <span class="tag tag-gold">家装委托 ${nDecDone}/${n.decor.length}</span>
            <span class="tag tag-purple">故事 ${n.stories.length}</span>
            <span class="tag tag-blue">台词 ${n.quoteCount}</span>
            ${prefCount ? `<span class="tag tag-pink">🎁 喜好 ${prefCount}</span>` : ''}
            ${storyImgCount ? `<span class="tag">🖼️ 插画 ${storyImgCount}</span>` : ''}
          </div>
          ${n.quotes[0] ? `<div class="quote-box">“${esc(n.quotes[0])}”</div>` : (n.decor[0] ? `<p class="card-desc">委托：${esc(n.decor[0].title)}</p>` : '')}
        </article>
      `;
    }).join('');
    const map = new Map(list.map(x => [x.name, x]));
    $$('[data-neighbor-name]', grid).forEach(el => el.addEventListener('click', () => {
      const item = map.get(el.dataset.neighborName);
      if (item) showNeighborDetail(item);
    }));
  }

  // 5. 种植花艺
  let gardeningData = null;
  async function renderGardening() {
    gardeningData = await loadData('gardening');
    const tabs = [
      { id: 'crops', label: `🌾 作物与变异 (${gardeningData.crops.length})` },
      { id: 'flowers', label: `🌸 花株与花材 (${gardeningData.flowers.length})` },
      { id: 'chains', label: `🌱 种子生长链 (${gardeningData.chains.length})` },
      { id: 'tips', label: `💡 培育贴士 (${gardeningData.tips.length})` },
    ];
    $('#appMain').innerHTML = `
      <div class="page-head">
        <div>
          <h1 class="page-title">🌻 种植与花艺培育</h1>
          <p class="page-sub">17 种作物的收获变异打卡、95 组花株花材收集对照、种子生长路线与稀有色培育贴士。</p>
        </div>
      </div>
      <div class="progress-card" id="gardenProgress"></div>
      <div class="tabs" id="gardenTabs">
        ${tabs.map(t => `<button class="tab-btn ${state.gardening.tab === t.id ? 'active' : ''}" data-tab="${t.id}" type="button">${esc(t.label)}</button>`).join('')}
      </div>
      <div class="toolbar" id="gardenSearchWrap">
        <div class="filter-row">
          <input class="input-box" id="gardenSearch" type="search" placeholder="搜索作物、果王、花株或生长路线..." value="${esc(state.gardening.q)}" />
          <button class="chip ${state.gardening.onlyTodo ? 'active' : ''}" id="gardenTodoToggle" type="button">仅看未集齐</button>
          <span class="count-badge" id="gardenCount"></span>
        </div>
      </div>
      <div id="gardenContent"></div>
    `;
    $$('#gardenTabs [data-tab]').forEach(btn => btn.addEventListener('click', () => {
      state.gardening.tab = btn.dataset.tab;
      $$('#gardenTabs [data-tab]').forEach(b => b.classList.toggle('active', b === btn));
      renderGardeningTab();
    }));
    $('#gardenTodoToggle').addEventListener('click', e => {
      state.gardening.onlyTodo = !state.gardening.onlyTodo;
      e.currentTarget.classList.toggle('active', state.gardening.onlyTodo);
      renderGardeningTab();
    });
    $('#gardenSearch').addEventListener('input', e => { state.gardening.q = e.target.value; renderGardeningTab(); });
    renderGardeningTab();
  }

  function renderGardeningTab() {
    const tab = state.gardening.tab;
    const q = norm(state.gardening.q);
    const onlyTodo = state.gardening.onlyTodo;
    const box = $('#gardenContent');

    const totalVariants = gardeningData.crops.reduce((s, c) => s + c.variants.length, 0);
    const totalFlowers = gardeningData.flowers.length;
    const totalG = totalVariants + totalFlowers;
    const doneG = state.cropVariantsDone.size + state.flowersDone.size;
    const pctG = totalG ? Math.round((doneG / totalG) * 100) : 0;
    $('#gardenProgress').innerHTML = `
      <div><strong>种植花艺进度：作物形态 ${state.cropVariantsDone.size}/${totalVariants} · 花株 ${state.flowersDone.size}/${totalFlowers}</strong> <span style="color:var(--text-muted);font-size:13px;">(${pctG}%)</span></div>
      <div class="progress-bar"><div class="progress-fill" style="width:${pctG}%"></div></div>
    `;

    if (tab === 'crops') {
      const list = gardeningData.crops.filter(c => {
        const done = c.variants.filter(v => state.cropVariantsDone.has(`${c.seedId}:${v.plantId}`)).length;
        if (onlyTodo && done >= c.variants.length) return false;
        if (q && !(`${c.seedName} ${c.en} ${c.sprout} ${c.variants.map(v => v.fruitName).join(' ')}`).toLowerCase().includes(q)) return false;
        return true;
      });
      $('#gardenCount').textContent = `共 ${list.length} 种作物`;
      box.innerHTML = `
        <div class="card-meta" style="margin-bottom:12px;">
          <span class="kv-label" style="margin-right:4px;">收获品质配色：</span>
          <span class="tag tag-gold">金色果王</span>
          <span class="tag tag-purple">紫色品质（奇异/丰硕）</span>
          <span class="tag tag-green">普通品质</span>
          <span class="tag tag-gray">次品/瘦小</span>
        </div>
        <div class="grid grid-3">${list.map(c => {
        const done = c.variants.filter(v => state.cropVariantsDone.has(`${c.seedId}:${v.plantId}`)).length;
        const pct = c.variants.length ? Math.round((done / c.variants.length) * 100) : 0;
        return `
          <article class="card card-hover" data-crop-id="${c.seedId}">
            <div class="card-head">
              <div class="card-title-row">
                ${renderThumb(c.icon, c.seedName, 'md')}
                <div>
                  <h3 class="card-title">${esc(c.seedName)}</h3>
                  <div class="card-sub">幼苗：${esc(c.sprout || '—')}</div>
                </div>
              </div>
              <span class="tag ${c.days ? 'tag-green' : ''}">${c.days ? `${c.days} 天成熟` : '周期未明文'}</span>
            </div>
            <div class="card-meta">
              <span class="tag tag-gold">已收 ${done} / ${c.variants.length} 种形态</span>
              ${c.variants.some(v => v.mutation) ? `<span class="tag tag-pink">含变异色</span>` : ''}
            </div>
            <div class="mini-bar"><div class="mini-bar-fill" style="width:${pct}%"></div></div>
            <div class="mat-list">
              ${c.variants.map(v => renderCropHarvestPill(v)).join('')}
            </div>
          </article>
        `;
      }).join('')}</div>`;
      const map = new Map(list.map(x => [String(x.seedId), x]));
      $$('[data-crop-id]', box).forEach(el => el.addEventListener('click', () => {
        const item = map.get(el.dataset.cropId);
        if (item) showCropDetail(item);
      }));
    } else if (tab === 'flowers') {
      const list = gardeningData.flowers.filter(f => {
        if (onlyTodo && state.flowersDone.has(Number(f.plantId))) return false;
        if (q && !(`${f.plantName} ${f.materialName} ${f.budName} ${f.source}`).toLowerCase().includes(q)) return false;
        return true;
      });
      $('#gardenCount').textContent = `共 ${list.length} 组花株`;
      box.innerHTML = `
        <div class="table-wrap">
          <table class="wiki-table">
            <thead><tr><th style="width:78px;">打卡</th><th>花株名称</th><th>产出花材</th><th>对应花苞</th><th>获取途径</th></tr></thead>
            <tbody>
              ${list.map(f => {
                const isDone = state.flowersDone.has(Number(f.plantId));
                const isWish = isWishlisted('flower', f.plantId);
                return `
                  <tr>
                    <td>
                      <div class="card-actions">
                        <button class="check-btn ${isDone ? 'checked' : ''}" data-flower-toggle="${f.plantId}" type="button" title="标记已收集">✓</button>
                        <button class="star-btn ${isWish ? 'active' : ''}" data-flower-wish="${f.plantId}" type="button" title="加入心愿单">${isWish ? '★' : '☆'}</button>
                      </div>
                    </td>
                    <td><div class="item-cell">${renderThumb(f.icon, f.plantName, 'sm')}<strong>${esc(f.plantName)}</strong></div></td>
                    <td>${esc(f.materialName || '—')}</td>
                    <td>${esc(f.budName || '—')}</td>
                    <td style="color:var(--text-2);">${esc(f.source || '—')}</td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>
      `;
      const fmap = new Map(list.map(x => [String(x.plantId), x]));
      $$('[data-flower-toggle]', box).forEach(btn => btn.addEventListener('click', () => {
        toggleFlowerDone(btn.dataset.flowerToggle);
        renderGardeningTab();
      }));
      $$('[data-flower-wish]', box).forEach(btn => btn.addEventListener('click', () => {
        const f = fmap.get(btn.dataset.flowerWish);
        if (f) { toggleWishlist('flower', f.plantId, f.plantName, f.materialName || '花株'); renderGardeningTab(); }
      }));
    } else if (tab === 'chains') {
      const list = gardeningData.chains.filter(ch => !q || (`${ch.seedName} ${ch.chain} ${ch.flower}`).toLowerCase().includes(q));
      $('#gardenCount').textContent = `共 ${list.length} 条生长路线`;
      box.innerHTML = `<div class="grid grid-2">${list.map(ch => `
        <article class="card">
          <div class="card-head">
            <div class="card-title-row">
              ${renderThumb(ch.icon, ch.seedName, 'sm')}
              <h3 class="card-title">${esc(ch.seedName)}</h3>
            </div>
            ${ch.flower ? `<span class="tag tag-pink">花材：${esc(ch.flower)}</span>` : ''}
          </div>
          <p class="card-desc" style="-webkit-line-clamp:unset;">${esc(ch.chain)}</p>
        </article>
      `).join('')}</div>`;
    } else {
      const list = gardeningData.tips.filter(t => !q || (`${t.topic} ${t.text}`).toLowerCase().includes(q));
      $('#gardenCount').textContent = `共 ${list.length} 条原文贴士`;
      box.innerHTML = `<div class="grid grid-2">${list.map(t => `
        <article class="card">
          <span class="tag tag-gold" style="align-self:flex-start;">${esc(t.topic || '种植贴士')}</span>
          <p class="detail-text">${esc(t.text)}</p>
        </article>
      `).join('')}</div>`;
    }
  }

  // 6. 风格套组
  let setsData = [];
  async function renderSets() {
    setsData = await loadData('sets');
    const types = ['全部', '家具套组', '服装套组'];
    $('#appMain').innerHTML = `
      <div class="page-head">
        <div>
          <h1 class="page-title">🏡 风格套组图鉴</h1>
          <p class="page-sub">收录 44 套家具套组与 43 套服装套组全套展示图，点击套组可逐件勾选收集进度并导出缺件。</p>
        </div>
      </div>
      <div class="progress-card" id="setsProgress"></div>
      <div class="toolbar">
        <div class="chip-group" id="setTypeChips">
          ${types.map(t => `<button class="chip ${state.sets.type === t ? 'active' : ''}" data-type="${esc(t)}" type="button">${esc(t)}</button>`).join('')}
          <button class="chip ${state.sets.onlyTodo ? 'active' : ''}" id="setTodoToggle" type="button">仅看未集齐</button>
        </div>
        <div class="filter-row">
          <input class="input-box" id="setSearch" type="search" placeholder="搜索套组名称、英文名或任意单件成员..." value="${esc(state.sets.q)}" />
          <span class="count-badge" id="setCount"></span>
        </div>
      </div>
      <div class="grid grid-3" id="setGrid"></div>
    `;
    $$('#setTypeChips [data-type]').forEach(btn => btn.addEventListener('click', () => {
      state.sets.type = btn.dataset.type;
      $$('#setTypeChips [data-type]').forEach(b => b.classList.toggle('active', b === btn));
      renderSetsList();
    }));
    $('#setTodoToggle').addEventListener('click', e => {
      state.sets.onlyTodo = !state.sets.onlyTodo;
      e.currentTarget.classList.toggle('active', state.sets.onlyTodo);
      renderSetsList();
    });
    $('#setSearch').addEventListener('input', e => { state.sets.q = e.target.value; renderSetsList(); });
    renderSetsList();
  }

  function renderSetsList() {
    const totalMembers = setsData.reduce((sum, s) => sum + s.members.length, 0);
    const doneMembers = state.setMembersDone.size;
    const doneSets = setsData.filter(s => s.members.length && s.members.every(m => state.setMembersDone.has(`${s.id}:${m.id}`))).length;
    const pct = totalMembers ? Math.round((doneMembers / totalMembers) * 100) : 0;
    $('#setsProgress').innerHTML = `
      <div><strong>套组收集进度：单件 ${doneMembers} / ${totalMembers} · 已集齐 ${doneSets} / ${setsData.length} 套</strong> <span style="color:var(--text-muted);font-size:13px;">(${pct}%)</span></div>
      <div class="progress-bar"><div class="progress-fill" style="width:${pct}%"></div></div>
    `;

    const f = state.sets;
    const q = norm(f.q);
    const list = setsData.filter(s => {
      if (f.type !== '全部' && s.type !== f.type) return false;
      const dc = s.members.filter(m => state.setMembersDone.has(`${s.id}:${m.id}`)).length;
      if (f.onlyTodo && dc >= s.members.length) return false;
      if (q && !(`${s.name} ${s.en} ${s.desc} ${s.members.map(m => m.name).join(' ')}`).toLowerCase().includes(q)) return false;
      return true;
    });
    $('#setCount').textContent = `匹配 ${list.length} / ${setsData.length}`;
    const grid = $('#setGrid');
    if (!list.length) {
      grid.innerHTML = `<div class="empty-state" style="grid-column:1/-1;">没有匹配的风格套组。</div>`;
      return;
    }
    grid.innerHTML = list.map((s, idx) => {
      const dc = s.members.filter(m => state.setMembersDone.has(`${s.id}:${m.id}`)).length;
      const spct = s.members.length ? Math.round((dc / s.members.length) * 100) : 0;
      const isWish = isWishlisted('set', `${s.type}_${s.id}`);
      const isSuit = s.type === '服装套组';
      return `
        <article class="card card-hover" data-set-idx="${idx}">
          ${s.icon ? `<div class="set-cover ${isSuit ? 'is-suit' : ''}"><img src="${esc(s.icon)}" alt="${esc(s.name)}" loading="lazy" decoding="async" onerror="this.parentElement.style.display='none'" /></div>` : ''}
          <div class="card-head">
            <div>
              <h3 class="card-title">${esc(s.name)}</h3>
              <div class="card-sub">${esc(s.en || '')}</div>
            </div>
            <div class="card-actions">
              <button class="star-btn ${isWish ? 'active' : ''}" data-wish-set="${idx}" type="button" title="加入心愿单">${isWish ? '★' : '☆'}</button>
              <span class="tag ${isSuit ? 'tag-pink' : 'tag-green'}">${esc(s.type)}</span>
            </div>
          </div>
          ${s.desc ? `<p class="card-desc">${esc(s.desc)}</p>` : ''}
          <div class="mini-bar"><div class="mini-bar-fill" style="width:${spct}%"></div></div>
          <div class="card-foot">
            <span>已集 <strong>${dc} / ${s.members.length}</strong> 件${(s.frames && s.frames.length) ? ` · 🎬 ${s.frames.length} 帧` : ''}</span>
            <span>点击逐件打卡 →</span>
          </div>
        </article>
      `;
    }).join('');
    $$('[data-wish-set]', grid).forEach(btn => btn.addEventListener('click', e => {
      e.stopPropagation();
      const s = list[Number(btn.dataset.wishSet)];
      if (s) { toggleWishlist('set', `${s.type}_${s.id}`, s.name, `${s.type} · ${s.members.length} 件`); renderSetsList(); }
    }));
    $$('[data-set-idx]', grid).forEach(el => el.addEventListener('click', () => {
      showSetDetail(list[Number(el.dataset.setIdx)]);
    }));
  }

  // 7. 星海奇季（岛屿 / 奇季 / 活动 / 电视购物）
  let worldData = null;
  async function renderWorld() {
    worldData = await loadData('world');
    const tabs = [
      { id: 'islands', label: `⛵ 星海岛屿 (${worldData.islands.length})` },
      { id: 'season', label: `❄️ 奇季剧情 (${worldData.season?.chapters.length || 0})` },
      { id: 'activities', label: `🎉 节日与活动 (${worldData.activities.length})` },
      { id: 'tv', label: `📺 络米电视购物 (${worldData.tvShopping.length} 频道)` },
    ];
    $('#appMain').innerHTML = `
      <div class="page-head">
        <div>
          <h1 class="page-title">⛵ 星海探索与奇季专题</h1>
          <p class="page-sub">乘船驶入星海：查阅 87 座星海岛屿主题、沐雪季章节故事、限时活动与络米购物频道。</p>
        </div>
      </div>
      <div class="tabs" id="worldTabs">
        ${tabs.map(t => `<button class="tab-btn ${state.world.tab === t.id ? 'active' : ''}" data-tab="${t.id}" type="button">${esc(t.label)}</button>`).join('')}
      </div>
      <div id="worldContent"></div>
    `;
    $$('#worldTabs [data-tab]').forEach(btn => btn.addEventListener('click', () => {
      state.world.tab = btn.dataset.tab;
      $$('#worldTabs [data-tab]').forEach(b => b.classList.toggle('active', b === btn));
      renderWorldTab();
    }));
    renderWorldTab();
  }

  function renderWorldTab() {
    const tab = state.world.tab;
    const box = $('#worldContent');
    if (tab === 'islands') {
      const regions = ['全部', ...new Set(worldData.islands.map(i => i.region))];
      box.innerHTML = `
        <div class="toolbar">
          <div class="chip-group" id="islandRegionChips">
            ${regions.map(r => `<button class="chip ${state.world.region === r ? 'active' : ''}" data-reg="${esc(r)}" type="button">${esc(r)}</button>`).join('')}
          </div>
          <div class="filter-row">
            <input class="input-box" id="islandSearch" type="search" placeholder="搜索岛屿名或特产主题（如：河鱼、昆虫、矿石、甜瓜）..." value="${esc(state.world.q)}" />
            <span class="count-badge" id="islandCount"></span>
          </div>
        </div>
        <div class="grid grid-4" id="islandGrid"></div>
      `;
      const paint = () => {
        const q = norm(state.world.q);
        const list = worldData.islands.filter(i => {
          if (state.world.region !== '全部' && i.region !== state.world.region) return false;
          if (q && !(`${i.name} ${i.region} ${i.theme}`).toLowerCase().includes(q)) return false;
          return true;
        });
        $('#islandCount').textContent = `匹配 ${list.length} / ${worldData.islands.length}`;
        $('#islandGrid').innerHTML = list.map(i => `
          <article class="card">
            <h3 class="card-title">${esc(i.name)}</h3>
            <div class="card-meta">
              <span class="tag tag-blue">${esc(i.region)}</span>
              <span class="tag tag-green">${esc(i.theme)}</span>
            </div>
          </article>
        `).join('') || `<div class="empty-state" style="grid-column:1/-1;">没有匹配的星海岛屿。</div>`;
      };
      $$('#islandRegionChips [data-reg]', box).forEach(btn => btn.addEventListener('click', () => {
        state.world.region = btn.dataset.reg;
        $$('#islandRegionChips [data-reg]', box).forEach(b => b.classList.toggle('active', b === btn));
        paint();
      }));
      $('#islandSearch').addEventListener('input', e => { state.world.q = e.target.value; paint(); });
      paint();
    } else if (tab === 'season') {
      const s = worldData.season;
      if (!s) { box.innerHTML = `<div class="empty-state">暂无奇季数据</div>`; return; }
      box.innerHTML = `
        <article class="card" style="margin-bottom:16px;">
          <div class="card-head">
            <div>
              <span class="tag tag-blue">当前奇季主题</span>
              <h2 class="card-title" style="font-size:22px;margin-top:6px;">${esc(s.name)} · ${esc(s.subtitle)}</h2>
            </div>
            <span class="tag tag-gold">${esc(s.passName)}</span>
          </div>
          <p class="detail-text">${esc(s.passDesc)}</p>
        </article>
        <div class="grid grid-2">
          ${s.chapters.map(ch => {
            const imgs = [ch.cardImage, ch.photoImage].filter(Boolean);
            return `
            <article class="card">
              ${imgs.length === 1 ? `
                <div class="season-cover">
                  <img src="${esc(imgs[0])}" alt="${esc(ch.title)}" loading="lazy" decoding="async" onerror="this.parentElement.style.display='none'" />
                </div>` : imgs.length >= 2 ? `
                <div class="media-grid-2">
                  ${imgs.map((url, idx) => `
                    <a class="media-card-img aspect-wide" href="${esc(url)}" target="_blank" rel="noopener" title="点击查看大图">
                      <img src="${esc(url)}" alt="${esc(ch.title)} 配图 ${idx + 1}" loading="lazy" decoding="async" onerror="this.parentElement.style.display='none'" />
                    </a>
                  `).join('')}
                </div>` : ''}
              <div class="card-head">
                <div>
                  <span class="tag tag-purple">${esc(ch.volume || '章节')}</span>
                  <h3 class="card-title" style="margin-top:6px;">${esc(ch.title)}</h3>
                </div>
                <span class="tag">${ch.taskCount} 条任务配置</span>
              </div>
              <p class="detail-text">${esc(ch.summary)}</p>
            </article>
          `;
          }).join('')}
        </div>
      `;
    } else if (tab === 'activities') {
      box.innerHTML = `
        <div class="card" style="margin-bottom:16px;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px;">
          <div>
            <strong>📅 想查看最新网页活动时间、倒计时、官方直达链接与公测兑换码？</strong>
            <div class="card-sub" style="margin:2px 0 0;">「杏鲍菇转转乐」「好星友就这么搭」及国服/国际服兑换码已整合至首页活动专区。</div>
          </div>
          <a class="btn btn-primary btn-sm" href="#/events">前往首页活动与兑换码 →</a>
        </div>
        <div class="grid grid-3">${worldData.activities.map(a => `
          <article class="card">
            <div class="card-head">
              <h3 class="card-title">${esc(a.name)}</h3>
              <span class="tag tag-gold">#${a.id}</span>
            </div>
            <p class="detail-text">${esc(a.desc || '暂无详细说明')}</p>
            ${a.id === 80048 ? `<div class="card-foot" style="margin-top:10px;"><a class="btn btn-secondary btn-sm" href="https://mhyurl.cn/MX5x9lbAb" target="_blank" rel="noopener noreferrer">前往活动页面 ↗</a></div>` : ''}
          </article>
        `).join('')}</div>`;
    } else {
      box.innerHTML = `<div class="grid grid-2">${worldData.tvShopping.map(g => `
        <article class="card">
          <div class="card-head">
            <h3 class="card-title">📺 ${esc(g.channel)}</h3>
            <span class="tag tag-blue">${g.items.length} 件商品</span>
          </div>
          <div class="mat-list">
            ${g.items.map(it => `<span class="mat-pill">${renderPillIcon(it.icon, it.name)}${esc(it.name)}</span>`).join('')}
          </div>
        </article>
      `).join('')}</div>`;
    }
  }

  // 7.5 首页活动与兑换码（官方海报活动 + 周期时间轴 + 兑换码工作台）
  let eventsCache = null;

  function paintTimelineSection(container) {
    if (!container || !eventsCache) return;
    const nowMs = Date.now();
    const acts = eventsCache.activities || [];
    const codes = eventsCache.codes || [];
    const milestones = eventsCache.milestones || [];

    const limitedCodes = codes.filter(c => c.startTime && c.endTime);
    const tracks = acts.map(a => {
      const st = getActivityStatus(a, nowMs);
      return {
        id: a.id,
        title: a.title,
        badge: a.category || '官方活动',
        color: a.color || 'gold',
        startMs: Date.parse(a.startTime),
        endMs: Date.parse(a.endTime),
        startYmd: formatCnYmd(Date.parse(a.startTime)),
        rangeLabel: `${formatCnYmd(Date.parse(a.startTime)).slice(5)} ～ ${formatCnYmd(Date.parse(a.endTime)).slice(5)}`,
        statusLabel: `${st.label} · ${st.hint}`,
        statusCls: st.cls,
        url: a.url,
      };
    });

    if (limitedCodes.length) {
      const minStart = Math.min(...limitedCodes.map(c => Date.parse(c.startTime)));
      const maxEnd = Math.max(...limitedCodes.map(c => Date.parse(c.endTime)));
      const st = getCodeStatus(limitedCodes[0], nowMs);
      tracks.push({
        id: 'codes-limited',
        title: `前瞻直播兑换码（${limitedCodes.map(c => c.code).join(' / ')}）`,
        badge: '限时兑换',
        color: 'purple',
        startMs: minStart,
        endMs: maxEnd,
        startYmd: formatCnYmd(minStart),
        rangeLabel: `${formatCnYmd(minStart).slice(5)} ～ ${formatCnYmd(maxEnd).slice(5)}`,
        statusLabel: st.hint,
        statusCls: st.cls,
        route: '#/codes',
      });
    }

    const allPoints = [
      ...tracks.flatMap(t => [t.startMs, t.endMs]),
      ...milestones.map(m => Date.parse(`${m.date}T00:00:00+08:00`)),
    ].filter(Number.isFinite);
    if (!allPoints.length) {
      container.innerHTML = '';
      return;
    }

    const padMs = 3 * 86400000;
    const minMs = Math.min(...allPoints) - padMs;
    const maxMs = Math.max(...allPoints) + padMs;
    const spanMs = Math.max(86400000, maxMs - minMs);
    const pctOf = ms => Math.max(0, Math.min(100, ((ms - minMs) / spanMs) * 100));
    const todayPct = pctOf(nowMs);
    const showTodayLine = nowMs >= minMs && nowMs <= maxMs;

    const sortedMilestones = [...milestones]
      .map(ms => ({ ...ms, pct: pctOf(Date.parse(`${ms.date}T12:00:00+08:00`)) }))
      .sort((a, b) => a.pct - b.pct);

    container.innerHTML = `
      <section class="events-timeline-card" aria-label="活动周期时间轴">
        <div class="timeline-card-head">
          <div class="section-title-group">
            <img class="official-star-bullet" src="assets/official/star-brown.png" alt="" />
            <h2 class="section-title" style="font-size:17px;">活动周期时间轴</h2>
            <span class="section-sub">一眼掌握各活动起止跨度与关键日程节点</span>
          </div>
          <div class="timeline-milestones-legend">
            ${milestones.map(ms => `
              <span class="timeline-ms-chip" title="${esc(ms.desc)}">
                <span class="cal-legend-dot cal-span-${esc(ms.color || 'blue')}"></span>
                <span>${esc(ms.date.slice(5))} ${esc(ms.title)}</span>
              </span>
            `).join('')}
          </div>
        </div>

        <div class="timeline-board">
          <div class="timeline-axis-row">
            <div class="timeline-label-col">项目 / 状态</div>
            <div class="timeline-track-col timeline-axis-ticks">
              ${showTodayLine ? `<span class="timeline-today-badge" style="left:${todayPct.toFixed(2)}%;">今天 · ${esc(formatCnYmd(nowMs).slice(5))}</span>` : ''}
              ${sortedMilestones.map((ms, idx) => {
                const prev = sortedMilestones[idx - 1];
                const next = sortedMilestones[idx + 1];
                let shiftCls = '';
                if (next && (next.pct - ms.pct) < 7) shiftCls = 'is-shift-left';
                else if (prev && (ms.pct - prev.pct) < 7) shiftCls = 'is-shift-right';
                return `<span class="timeline-tick-pin ${shiftCls}" style="left:${ms.pct.toFixed(2)}%;"><i></i><b>${esc(ms.date.slice(5))}</b></span>`;
              }).join('')}
            </div>
          </div>

          <div class="timeline-rows-wrap" style="--today-ratio:${(todayPct / 100).toFixed(5)};">
            ${showTodayLine ? `<div class="timeline-today-line"></div>` : ''}
            ${tracks.map(t => {
              const leftPct = pctOf(t.startMs);
              const rightPct = pctOf(t.endMs);
              const widthPct = Math.max(4, rightPct - leftPct);
              const targetSel = t.id === 'codes-limited' ? '#homeCodesDeskBlock' : `#eventAct_${t.id}`;
              return `
                <div class="timeline-row">
                  <div class="timeline-label-col">
                    <div class="timeline-row-title">${esc(t.title)}</div>
                    <div class="timeline-row-meta">
                      <span class="tag ${t.statusCls}" style="font-size:10.5px;padding:1px 7px;">${esc(t.statusLabel)}</span>
                    </div>
                  </div>
                  <div class="timeline-track-col">
                    <div class="timeline-track-bg">
                      <button
                        class="timeline-bar timeline-bar-${esc(t.color)}"
                        style="left:${leftPct.toFixed(2)}%;width:${widthPct.toFixed(2)}%;"
                        data-tl-target="${esc(targetSel)}"
                        type="button"
                        title="${esc(t.title)}（${esc(t.rangeLabel)}）"
                      >
                        <span>${esc(t.rangeLabel)}</span>
                      </button>
                    </div>
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        </div>
      </section>
    `;

    $$('[data-tl-target]', container).forEach(btn => btn.addEventListener('click', () => {
      const target = $(btn.dataset.tlTarget);
      if (target) target.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }));
  }

  function paintActivitiesSection(container) {
    if (!container || !eventsCache) return;
    const nowMs = Date.now();
    const acts = eventsCache.activities || [];
    container.innerHTML = `
      <section class="wiki-section" id="homeEventsSection" style="margin-bottom:20px;">
        <div class="section-head">
          <div class="section-title-group">
            <img class="official-star-bullet" src="assets/official/star-brown.png" alt="" />
            <h2 class="section-title">官方网页活动</h2>
            <span class="section-sub">起止时间已核对官方活动规则，点击「前往参与」即可直达官方活动页</span>
          </div>
        </div>
        <div class="grid grid-2">
          ${acts.map(act => {
            const st = getActivityStatus(act, nowMs);
            const bgStyle = act.coverImage ? `style="background-image:url('${esc(act.coverImage)}')"` : '';
            return `
              <article class="event-poster-card" id="eventAct_${esc(act.id)}">
                <div class="event-poster-hero event-poster-${esc(act.color || 'gold')}" ${bgStyle}>
                  <div class="event-poster-scrim"></div>
                  <div class="event-poster-overlay">
                    <div class="card-meta" style="margin:0;">
                      <span class="tag ${st.cls}">${esc(st.label)} · ${esc(st.hint)}</span>
                      <span class="tag tag-blue">${esc(act.category)}</span>
                      <span class="tag tag-gold">${esc(act.badge)}</span>
                    </div>
                    <div class="event-poster-bottom">
                      <div>
                        <h3 class="event-poster-title">${esc(act.title)}</h3>
                        <p class="event-poster-time">${esc(act.startLabel)} ～ ${esc(act.endLabel)}</p>
                      </div>
                      <a class="btn btn-primary btn-sm" href="${esc(act.url)}" target="_blank" rel="noopener noreferrer">
                        <span>前往参与 ↗</span>
                        <img class="btn-corner-star" src="assets/official/star-cream.png" alt="" />
                      </a>
                    </div>
                  </div>
                </div>

                <div class="event-poster-body">
                  <p class="detail-text" style="margin:0;">${esc(act.summary)}</p>

                  <div>
                    <div class="kv-label" style="margin-bottom:5px;">活动奖励</div>
                    <div class="mat-list">
                      ${(act.rewards || []).map(rw => `<span class="mat-pill">${esc(rw)}</span>`).join('')}
                    </div>
                  </div>

                  ${(act.rules && act.rules.length) ? `
                    <details class="event-rules-details">
                      <summary>展开官方参与规则与领奖说明</summary>
                      <ul>
                        ${act.rules.map(r => `<li>${esc(r)}</li>`).join('')}
                      </ul>
                    </details>
                  ` : ''}
                </div>
              </article>
            `;
          }).join('')}
        </div>
      </section>
    `;
  }

  // 8. 全物图鉴
  let itemsData = null;
  async function renderItems() {
    itemsData = await loadData('items');
    const groups = ['全部', ...Array.from(new Set(itemsData.rows.map(r => r[3]))).sort()];
    $('#appMain').innerHTML = `
      <div class="page-head">
        <div>
          <h1 class="page-title">📦 全物图鉴数据库</h1>
          <p class="page-sub">收录 ${itemsData.rows.length.toLocaleString()} 件具名物品，点击任意条目可查「反向用途」关联并收藏到心愿单。</p>
        </div>
      </div>
      <div class="toolbar">
        <div class="filter-row">
          <input class="input-box" id="itemSearch" type="search" placeholder="搜索物品名、英文名、标签、获取来源或编号..." value="${esc(state.items.q)}" />
          <select class="select-box" id="itemGroup">${groups.map(g => `<option value="${esc(g)}" ${state.items.group === g ? 'selected' : ''}>分组：${esc(g)}</option>`).join('')}</select>
          <span class="count-badge" id="itemCount"></span>
        </div>
      </div>
      <div class="table-wrap">
        <table class="wiki-table">
          <thead><tr><th style="width:46px;">心愿</th><th>编号</th><th>物品名称</th><th>分组 / 标签</th><th>获取途径</th></tr></thead>
          <tbody id="itemTbody"></tbody>
        </table>
      </div>
      <div class="pagination" id="itemPager"></div>
    `;
    let timer = null;
    $('#itemSearch').addEventListener('input', e => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        state.items.q = e.target.value;
        state.items.page = 1;
        renderItemsTable();
      }, 120);
    });
    $('#itemGroup').addEventListener('change', e => {
      state.items.group = e.target.value;
      state.items.page = 1;
      renderItemsTable();
    });
    renderItemsTable();
  }

  function renderItemsTable() {
    const f = state.items;
    const q = norm(f.q);
    const filtered = itemsData.rows.filter(r => {
      if (f.group !== '全部' && r[3] !== f.group) return false;
      if (q && !(`${r[0]} ${r[1]} ${r[2]} ${r[4]} ${r[5]}`).toLowerCase().includes(q)) return false;
      return true;
    });
    const totalPages = Math.max(1, Math.ceil(filtered.length / f.pageSize));
    if (f.page > totalPages) f.page = totalPages;
    const start = (f.page - 1) * f.pageSize;
    const slice = filtered.slice(start, start + f.pageSize);

    $('#itemCount').textContent = `匹配 ${filtered.length.toLocaleString()} 件 · 第 ${f.page}/${totalPages} 页`;
    const tbody = $('#itemTbody');
    if (!slice.length) {
      tbody.innerHTML = `<tr><td colspan="5" style="text-align:center;padding:36px;color:var(--text-muted);">没有匹配的物品</td></tr>`;
    } else {
      tbody.innerHTML = slice.map((r, i) => {
        const wished = isWishlisted('item', r[0]);
        return `
          <tr class="clickable" data-row-idx="${i}">
            <td><button class="star-btn ${wished ? 'active' : ''}" data-wish-item="${i}" type="button" title="加入心愿单">${wished ? '★' : '☆'}</button></td>
            <td style="color:var(--text-muted);white-space:nowrap;">#${r[0]}</td>
            <td>
              <div class="item-cell">
                ${renderThumb(r[7], r[1], 'sm')}
                <div>
                  <strong>${esc(r[1])}</strong>${r[2] ? `<div style="font-size:12px;color:var(--text-muted);">${esc(r[2])}</div>` : ''}
                </div>
              </div>
            </td>
            <td><span class="tag tag-green">${esc(r[3])}</span> ${r[4] ? `<span class="tag">${esc(r[4])}</span>` : ''}</td>
            <td style="color:var(--text-2);">${esc(r[5] || '—')}</td>
          </tr>
        `;
      }).join('');
      $$('[data-wish-item]', tbody).forEach(btn => btn.addEventListener('click', e => {
        e.stopPropagation();
        const r = slice[Number(btn.dataset.wishItem)];
        if (r) { toggleWishlist('item', r[0], r[1], `${r[3]}${r[4] ? ` · ${r[4]}` : ''}`); renderItemsTable(); }
      }));
      $$('[data-row-idx]', tbody).forEach(tr => tr.addEventListener('click', () => {
        showItemDetail(slice[Number(tr.dataset.rowIdx)]);
      }));
    }

    $('#itemPager').innerHTML = `
      <button class="page-btn" id="itemPrev" ${f.page <= 1 ? 'disabled' : ''} type="button">上一页</button>
      <span style="font-size:13px;color:var(--text-muted);">第 ${f.page} / ${totalPages} 页</span>
      <button class="page-btn" id="itemNext" ${f.page >= totalPages ? 'disabled' : ''} type="button">下一页</button>
    `;
    $('#itemPrev')?.addEventListener('click', () => { state.items.page -= 1; renderItemsTable(); window.scrollTo({ top: 0, behavior: 'smooth' }); });
    $('#itemNext')?.addEventListener('click', () => { state.items.page += 1; renderItemsTable(); window.scrollTo({ top: 0, behavior: 'smooth' }); });
  }

  // 9. 成就系统
  let achData = [];
  async function renderAchievements() {
    achData = await loadData('achievements');
    const majors = ['全部', ...new Set(achData.map(a => a.major))];
    $('#appMain').innerHTML = `
      <div class="page-head">
        <div>
          <h1 class="page-title">🏆 成就系统一览</h1>
          <p class="page-sub">点击各成就档位胶囊即可递进打卡（勾选高档位自动联动低档位）。</p>
        </div>
      </div>
      <div class="progress-card" id="achProgress"></div>
      <div class="toolbar">
        <div class="chip-group" id="achMajorChips">
          ${majors.map(m => `<button class="chip ${state.achievements.major === m ? 'active' : ''}" data-major="${esc(m)}" type="button">${esc(m)}</button>`).join('')}
          <button class="chip ${state.achievements.onlyTodo ? 'active' : ''}" id="achTodoToggle" type="button">仅看未满档</button>
        </div>
        <div class="filter-row">
          <input class="input-box" id="achSearch" type="search" placeholder="搜索成就名称、描述或小类..." value="${esc(state.achievements.q)}" />
          <span class="count-badge" id="achCount"></span>
        </div>
      </div>
      <div class="grid grid-2" id="achGrid"></div>
    `;
    $$('#achMajorChips [data-major]').forEach(btn => btn.addEventListener('click', () => {
      state.achievements.major = btn.dataset.major;
      $$('#achMajorChips [data-major]').forEach(b => b.classList.toggle('active', b === btn));
      renderAchievementsList();
    }));
    $('#achTodoToggle').addEventListener('click', e => {
      state.achievements.onlyTodo = !state.achievements.onlyTodo;
      e.currentTarget.classList.toggle('active', state.achievements.onlyTodo);
      renderAchievementsList();
    });
    $('#achSearch').addEventListener('input', e => { state.achievements.q = e.target.value; renderAchievementsList(); });
    renderAchievementsList();
  }

  function renderAchievementsList() {
    const totalTiers = achData.reduce((s, a) => s + a.tiers.length, 0);
    const doneTiers = state.achTiersDone.size;
    const pct = totalTiers ? Math.round((doneTiers / totalTiers) * 100) : 0;
    $('#achProgress').innerHTML = `
      <div><strong>成就档位进度：${doneTiers} / ${totalTiers}</strong> <span style="color:var(--text-muted);font-size:13px;">(${pct}%)</span></div>
      <div class="progress-bar"><div class="progress-fill" style="width:${pct}%"></div></div>
      ${doneTiers ? `<button class="btn btn-ghost btn-sm" id="resetAchDone" type="button">重置进度</button>` : ''}
    `;
    $('#resetAchDone')?.addEventListener('click', () => {
      state.achTiersDone.clear();
      writeStorage(STORAGE.achTiersDone, []);
      renderAchievementsList();
      showToast('已重置成就打卡记录');
    });

    const f = state.achievements;
    const q = norm(f.q);
    const list = achData.filter(a => {
      if (f.major !== '全部' && a.major !== f.major) return false;
      const allDone = a.tiers.every(t => state.achTiersDone.has(`${a.id}:${t.tier}`));
      if (f.onlyTodo && allDone) return false;
      if (q && !(`${a.name} ${a.desc} ${a.major} ${a.minor}`).toLowerCase().includes(q)) return false;
      return true;
    });
    $('#achCount').textContent = `匹配 ${list.length} / ${achData.length}`;
    const grid = $('#achGrid');
    grid.innerHTML = list.map((a, idx) => `
      <article class="card">
        <div class="card-head">
          <div>
            <h3 class="card-title">${esc(a.name)}</h3>
            <div class="card-sub">${esc(a.desc)}</div>
          </div>
          <span class="tag tag-gold">${esc(a.major)}</span>
        </div>
        <div class="card-meta">
          ${a.minor ? `<span class="tag">${esc(a.minor)}</span>` : ''}
          ${a.tiers.map(t => {
            const done = state.achTiersDone.has(`${a.id}:${t.tier}`);
            return `<button class="tier-btn ${done ? 'done' : ''}" data-ach-idx="${idx}" data-tier="${t.tier}" type="button">${done ? '✓ ' : ''}档位 ${t.tier}：${t.target}</button>`;
          }).join('')}
        </div>
      </article>
    `).join('') || `<div class="empty-state" style="grid-column:1/-1;">没有匹配的成就。</div>`;

    $$('[data-ach-idx]', grid).forEach(btn => btn.addEventListener('click', () => {
      const ach = list[Number(btn.dataset.achIdx)];
      if (ach) {
        toggleAchTier(ach, Number(btn.dataset.tier));
        renderAchievementsList();
      }
    }));
  }

  // 10. 生活指南问答
  let guidesData = [];
  async function renderGuides() {
    guidesData = await loadData('guides');
    const cats = ['全部', ...new Set(guidesData.map(g => g.cat))];
    $('#appMain').innerHTML = `
      <div class="page-head">
        <div>
          <h1 class="page-title">📖 星球生活指南</h1>
          <p class="page-sub">整理自游戏内官方生活指南问答库（${guidesData.length} 篇），支持切换 PC 键鼠与移动端触屏提示。</p>
        </div>
        <div class="chip-group" id="guideModeSwitch">
          <button class="chip ${state.guideMode === 'pc' ? 'active' : ''}" data-mode="pc" type="button">💻 PC 键鼠说明</button>
          <button class="chip ${state.guideMode === 'touch' ? 'active' : ''}" data-mode="touch" type="button">📱 移动端触屏</button>
        </div>
      </div>
      <div class="toolbar">
        <div class="chip-group" id="guideCatChips">
          ${cats.map(c => `<button class="chip ${state.guides.cat === c ? 'active' : ''}" data-cat="${esc(c)}" type="button">${esc(c)}</button>`).join('')}
        </div>
        <div class="filter-row">
          <input class="input-box" id="guideSearch" type="search" placeholder="搜索玩法问题，如：浇水、家具互动、露卡树、联机..." value="${esc(state.guides.q)}" />
          <span class="count-badge" id="guideCount"></span>
        </div>
      </div>
      <div class="accordion" id="guideAccordion"></div>
    `;
    $$('#guideModeSwitch [data-mode]').forEach(btn => btn.addEventListener('click', () => {
      state.guideMode = btn.dataset.mode;
      writeStorage(STORAGE.guideMode, state.guideMode);
      $$('#guideModeSwitch [data-mode]').forEach(b => b.classList.toggle('active', b === btn));
      renderGuidesList();
    }));
    $$('#guideCatChips [data-cat]').forEach(btn => btn.addEventListener('click', () => {
      state.guides.cat = btn.dataset.cat;
      $$('#guideCatChips [data-cat]').forEach(b => b.classList.toggle('active', b === btn));
      renderGuidesList();
    }));
    $('#guideSearch').addEventListener('input', e => { state.guides.q = e.target.value; renderGuidesList(); });
    renderGuidesList();
  }

  function renderGuidesList() {
    const f = state.guides;
    const q = norm(f.q);
    const mode = state.guideMode;
    const list = guidesData.filter(g => {
      if (f.cat !== '全部' && g.cat !== f.cat) return false;
      if (q && !(`${g.cat} ${g.question} ${g.pages.map(p => p.pc).join(' ')}`).toLowerCase().includes(q)) return false;
      return true;
    });
    $('#guideCount').textContent = `匹配 ${list.length} / ${guidesData.length}`;
    const box = $('#guideAccordion');
    if (!list.length) {
      box.innerHTML = `<div class="empty-state">没有找到相关的生活指南。</div>`;
      return;
    }
    box.innerHTML = list.map((g, i) => `
      <div class="accordion-item">
        <button class="accordion-head" data-acc-btn="${i}" type="button">
          <span><span class="tag tag-green" style="margin-right:8px;">${esc(g.cat)}</span>${esc(g.question)}</span>
          <span style="color:var(--text-muted);">▾</span>
        </button>
        <div class="accordion-body" id="accBody_${i}" ${i === 0 && q ? '' : 'hidden'}>
          ${g.pages.map((p, pi) => {
            const text = mode === 'touch' ? (p.touch || p.pc) : (p.pc || p.touch);
            const img = mode === 'touch' ? (p.imgTouch || p.imgPc) : (p.imgPc || p.imgTouch);
            return `
              <div class="qa-page">
                ${g.pages.length > 1 ? `<strong>第 ${pi + 1} 步：</strong>\n` : ''}${esc(text)}
                ${img ? `<div class="guide-media"><img src="${esc(img)}" alt="${esc(g.question)} 教学示意图" loading="lazy" decoding="async" onerror="this.parentElement.style.display='none'" /></div>` : ''}
              </div>
            `;
          }).join('')}
        </div>
      </div>
    `).join('');
    $$('[data-acc-btn]', box).forEach(btn => btn.addEventListener('click', () => {
      const body = $(`#accBody_${btn.dataset.accBtn}`, box);
      if (body) body.hidden = !body.hidden;
    }));
  }

  // ---------------- 全局搜索 ----------------
  let searchLoaded = false;
  async function openSearchModal(initialQuery) {
    $('#searchModal').hidden = false;
    document.body.style.overflow = 'hidden';
    const input = $('#globalSearchInput');
    if (typeof initialQuery === 'string') {
      input.value = initialQuery;
    }
    input.focus();
    input.select();
    if (!searchLoaded) {
      $('#globalSearchResults').innerHTML = `<div class="search-empty-hint">正在建立全站搜索索引...</div>`;
      await Promise.all([
        loadData('creatures'),
        loadData('cooking'),
        loadData('crafting'),
        loadData('neighbors'),
        loadData('sets'),
        loadData('world'),
        loadData('events').catch(() => null),
        loadData('guides'),
        loadData('items'),
      ]);
      searchLoaded = true;
      runGlobalSearch(input.value);
    } else if (typeof initialQuery === 'string') {
      runGlobalSearch(input.value);
    }
  }

  function closeSearchModal() {
    $('#searchModal').hidden = true;
    document.body.style.overflow = '';
  }

  function runGlobalSearch(rawQuery) {
    const q = norm(rawQuery);
    const box = $('#globalSearchResults');
    if (!q) {
      box.innerHTML = `<div class="search-empty-hint">输入关键词即可跨全站检索，例如：<strong>三色锦鲤</strong>、<strong>花果茶</strong>、<strong>云果</strong>、<strong>麦田拾穗</strong>、<strong>浇水</strong></div>`;
      return;
    }
    const groups = [];
    const creatures = (DATA_CACHE.get('creatures') || []).filter(x => (`${x.name} ${x.habitat} ${x.region}`).toLowerCase().includes(q)).slice(0, 5);
    if (creatures.length) groups.push({ title: '生物图鉴', type: 'creature', items: creatures.map(x => ({ label: x.name, sub: `${x.cat} · ${x.region} · ${x.time}`, icon: x.icon, raw: x })) });

    const cooking = (DATA_CACHE.get('cooking') || []).filter(x => (`${x.name} ${x.summary}`).toLowerCase().includes(q)).slice(0, 5);
    if (cooking.length) groups.push({ title: '烹饪菜谱', type: 'cooking', items: cooking.map(x => ({ label: x.name, sub: `${x.appliance} · ${x.typeCn}`, icon: x.icon, raw: x })) });

    const crafting = (DATA_CACHE.get('crafting') || []).filter(x => (`${x.productName} ${x.cardName} ${x.matsText}`).toLowerCase().includes(q)).slice(0, 5);
    if (crafting.length) groups.push({ title: '家具制作', type: 'crafting', items: crafting.map(x => ({ label: x.productName, sub: x.matsText, icon: x.icon, raw: x })) });

    const neighbors = (DATA_CACHE.get('neighbors') || []).filter(x => (`${x.name} ${x.quotes.join(' ')}`).toLowerCase().includes(q)).slice(0, 4);
    if (neighbors.length) groups.push({ title: '友邻档案', type: 'neighbor', items: neighbors.map(x => ({ label: x.name, sub: `亲密度 ${x.affinity.length} · 委托 ${x.decor.length} · 故事 ${x.stories.length}`, icon: '', raw: x })) });

    const sets = (DATA_CACHE.get('sets') || []).filter(x => (`${x.name} ${x.en}`).toLowerCase().includes(q)).slice(0, 4);
    if (sets.length) groups.push({ title: '风格套组', type: 'set', items: sets.map(x => ({ label: x.name, sub: `${x.type} · ${x.members.length} 件`, icon: x.icon, raw: x })) });

    const evData = DATA_CACHE.get('events') || {};
    const evActs = (evData.activities || []).filter(x => (`${x.title} ${x.summary} ${x.rewards.join(' ')}`).toLowerCase().includes(q)).slice(0, 4);
    if (evActs.length) groups.push({ title: '活动日历', type: 'eventAct', items: evActs.map(x => ({ label: x.title, sub: `${x.startLabel} ～ ${x.endLabel}`, icon: 'assets/official/icon-tab-cal.png', raw: x })) });

    const evCodes = (evData.codes || []).filter(x => (`${x.code} ${x.region} ${x.reward} ${x.note || ''}`).toLowerCase().includes(q)).slice(0, 6);
    if (evCodes.length) groups.push({ title: '公测兑换码', type: 'eventCode', items: evCodes.map(x => ({ label: `${x.code}（${x.region}）`, sub: `${x.reward} · 截止：${x.endLabel}`, icon: 'assets/official/mascot-gift.png', raw: x })) });

    const guides = (DATA_CACHE.get('guides') || []).filter(x => (`${x.question} ${gText(x)}`).toLowerCase().includes(q)).slice(0, 4);
    if (guides.length) groups.push({ title: '生活指南', type: 'guide', items: guides.map(x => ({ label: x.question, sub: x.cat, icon: '', raw: x })) });

    const items = (DATA_CACHE.get('items')?.rows || []).filter(r => (`${r[1]} ${r[2]} ${r[5]}`).toLowerCase().includes(q)).slice(0, 8);
    if (items.length) groups.push({ title: '全物图鉴', type: 'item', items: items.map(r => ({ label: r[1], sub: `${r[3]} · ${r[5] || '无来源说明'}`, icon: r[7], raw: r })) });

    if (!groups.length) {
      box.innerHTML = `<div class="search-empty-hint">未找到与「<strong>${esc(rawQuery)}</strong>」相关的内容。</div>`;
      return;
    }

    const flat = [];
    box.innerHTML = groups.map(g => `
      <div class="search-group-title">${esc(g.title)}</div>
      ${g.items.map(it => {
        const idx = flat.push({ type: g.type, raw: it.raw }) - 1;
        return `
          <button class="search-item" data-sidx="${idx}" type="button">
            <div class="search-item-main">
              ${renderThumb(it.icon, it.label, 'sm')}
              <div>
                <strong>${esc(it.label)}</strong>
                <div style="font-size:12px;color:var(--text-muted);">${esc(it.sub)}</div>
              </div>
            </div>
            <span class="tag">查看</span>
          </button>
        `;
      }).join('')}
    `).join('');

    $$('[data-sidx]', box).forEach(btn => btn.addEventListener('click', () => {
      const hit = flat[Number(btn.dataset.sidx)];
      closeSearchModal();
      if (!hit) return;
      if (hit.type === 'creature') showCreatureDetail(hit.raw);
      else if (hit.type === 'cooking') showRecipeDetail(hit.raw);
      else if (hit.type === 'crafting') showCraftDetail(hit.raw);
      else if (hit.type === 'neighbor') showNeighborDetail(hit.raw);
      else if (hit.type === 'set') showSetDetail(hit.raw);
      else if (hit.type === 'eventAct') {
        if (state.route === 'home' || state.route === 'events' || state.route === 'codes') {
          $(`#eventAct_${hit.raw.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        } else {
          pendingHomeFocus = `act:${hit.raw.id}`;
          location.hash = '#/home';
        }
      } else if (hit.type === 'eventCode') {
        state.homeCodeRegion = hit.raw.region === '国际服' ? '国际服' : '国服';
        copyText(hit.raw.code, `已复制兑换码：${hit.raw.code}`);
        if (state.route === 'home' || state.route === 'events' || state.route === 'codes') {
          renderHome('codes');
        } else {
          pendingHomeFocus = 'codes';
          location.hash = '#/home';
        }
      } else if (hit.type === 'item') showItemDetail(hit.raw);
      else if (hit.type === 'guide') {
        state.guides.q = hit.raw.question;
        state.guides.cat = '全部';
        location.hash = '#/guides';
      }
    }));
  }

  function gText(g) {
    return (g.pages || []).map(p => p.pc).join(' ');
  }

  // ---------------- 路由 ----------------
  const ROUTE_HANDLERS = {
    home: () => renderHome(),
    creatures: renderCreatures,
    cooking: renderCooking,
    crafting: renderCrafting,
    neighbors: renderNeighbors,
    gardening: renderGardening,
    sets: renderSets,
    world: renderWorld,
    events: () => renderHome('events'),
    codes: () => renderHome('codes'),
    items: renderItems,
    achievements: renderAchievements,
    guides: renderGuides,
  };

  function parseRoute() {
    const raw = (location.hash || '#/home').replace(/^#\/?/, '').split('?')[0];
    return ROUTE_HANDLERS[raw] ? raw : 'home';
  }

  async function navigate() {
    const route = parseRoute();
    const navRoute = (route === 'events' || route === 'codes') ? 'home' : route;
    state.route = route;
    $$('#mainNav a, #mobileNavLinks a').forEach(a => {
      a.classList.toggle('active', a.dataset.route === navRoute);
    });
    $('#navEcoTrigger')?.classList.toggle('active', ECO_ROUTES.has(route));
    $('#navHomeTrigger')?.classList.toggle('active', HOME_ROUTES.has(route));
    $('#navMoreTrigger')?.classList.toggle('active', MORE_ROUTES.has(route));
    if (document.activeElement?.closest('.nav-drop-menu')) {
      document.activeElement.blur();
    }
    const popMenu = $('#journalPopMenu');
    if (popMenu) popMenu.hidden = true;
    $('#journalMenuTrigger')?.setAttribute('aria-expanded', 'false');
    $('#appMain').innerHTML = `<div class="loading-shell"><div class="orbit-loader"></div><p>正在加载星海资料...</p></div>`;
    try {
      await ROUTE_HANDLERS[route]();
    } catch (err) {
      $('#appMain').innerHTML = `
        <div class="empty-state">
          <h3>数据加载失败</h3>
          <p>${esc(err.message)}</p>
          <p style="font-size:13px;">请通过本地 HTTP 服务器（如 <code>python -m http.server</code>）访问 <code>site/</code> 目录，而非直接双击 <code>file://</code> 打开。</p>
        </div>
      `;
    }
    window.scrollTo({ top: 0 });
  }

  // ---------------- 初始化 ----------------
  function init() {
    applyTheme(readStorage(STORAGE.theme, 'day'));
    updateCraftBagBadge();
    updateWishlistBadge();
    updateJournalSummaryBadge();
    updateHeaderProgress();
    updateCodesNavBadge();

    const journalTrigger = $('#journalMenuTrigger');
    const journalMenu = $('#journalPopMenu');
    const closeJournalMenu = () => {
      if (journalMenu) journalMenu.hidden = true;
      journalTrigger?.setAttribute('aria-expanded', 'false');
    };

    journalTrigger?.addEventListener('click', e => {
      e.stopPropagation();
      if (!journalMenu) return;
      const nextHidden = !journalMenu.hidden;
      journalMenu.hidden = nextHidden;
      journalTrigger.setAttribute('aria-expanded', String(!nextHidden));
    });

    document.addEventListener('click', e => {
      if (journalMenu && !journalMenu.hidden && !$('#journalMenuWrap')?.contains(e.target)) {
        closeJournalMenu();
      }
    });

    const scrollToProgressBoard = () => {
      closeJournalMenu();
      $('#mobileNavDrawer').hidden = true;
      if (state.route === 'home') {
        $('#wikiProgressSection')?.scrollIntoView({ behavior: 'smooth' });
      } else {
        location.hash = '#/home';
        setTimeout(() => $('#wikiProgressSection')?.scrollIntoView({ behavior: 'smooth' }), 260);
      }
    };
    $('#headerProgressScrollBtn')?.addEventListener('click', scrollToProgressBoard);
    $('#mobileProgressBtn')?.addEventListener('click', scrollToProgressBoard);

    const mainRoutes = ROUTES.filter(r => r.group === 'main');
    const ecoRoutes = ROUTES.filter(r => r.group === 'eco');
    const homeRoutes = ROUTES.filter(r => r.group === 'home');
    const moreRoutes = ROUTES.filter(r => r.group === 'more');
    $('#mobileNavLinks').innerHTML = `
      <div class="mobile-nav-group-title">常用直达</div>
      <div class="mobile-nav-grid">
        ${mainRoutes.map(r => `<a href="#/${r.id}" data-route="${r.id}">${esc(r.label)}</a>`).join('')}
      </div>
      <div class="mobile-nav-group-title">生态图鉴</div>
      <div class="mobile-nav-grid mobile-nav-grid-3">
        ${ecoRoutes.map(r => `<a href="#/${r.id}" data-route="${r.id}">${esc(r.label)}</a>`).join('')}
      </div>
      <div class="mobile-nav-group-title">家园与友邻</div>
      <div class="mobile-nav-grid">
        ${homeRoutes.map(r => `<a href="#/${r.id}" data-route="${r.id}">${esc(r.label)}</a>`).join('')}
      </div>
      <div class="mobile-nav-group-title">更多攻略</div>
      <div class="mobile-nav-grid">
        ${moreRoutes.map(r => `<a href="#/${r.id}" data-route="${r.id}">${esc(r.label)}</a>`).join('')}
      </div>
    `;
    $$('#mobileNavLinks a').forEach(a => a.addEventListener('click', () => { $('#mobileNavDrawer').hidden = true; }));
    $('#mobileMenuBtn')?.addEventListener('click', () => { $('#mobileNavDrawer').hidden = false; });
    $$('[data-close-mobile]').forEach(el => el.addEventListener('click', () => { $('#mobileNavDrawer').hidden = true; }));
    $('#mobileSearchBtn')?.addEventListener('click', () => {
      $('#mobileNavDrawer').hidden = true;
      openSearchModal();
    });
    $$('[data-mobile-tool]').forEach(btn => btn.addEventListener('click', () => {
      $('#mobileNavDrawer').hidden = true;
      const t = btn.dataset.mobileTool;
      if (t === 'wishlist') openWishlistDrawer();
      else if (t === 'craftbag') openCraftBagDrawer();
      else if (t === 'memo') openMemoDrawer();
      else if (t === 'backup') openBackupDrawer();
    }));

    $('#themeToggle')?.addEventListener('click', () => {
      const cur = document.documentElement.getAttribute('data-theme');
      applyTheme(cur === 'night' ? 'day' : 'night');
    });
    $('#wishlistBtn')?.addEventListener('click', () => { closeJournalMenu(); openWishlistDrawer(); });
    $('#craftBagBtn')?.addEventListener('click', () => { closeJournalMenu(); openCraftBagDrawer(); });
    $('#memoBtn')?.addEventListener('click', () => { closeJournalMenu(); openMemoDrawer(); });
    $('#backupBtn')?.addEventListener('click', () => { closeJournalMenu(); openBackupDrawer(); });
    $('#closeDrawer')?.addEventListener('click', closeDrawer);
    $('#drawerBackdrop')?.addEventListener('click', closeDrawer);

    $('#openGlobalSearch')?.addEventListener('click', openSearchModal);
    $('#closeSearchModal')?.addEventListener('click', closeSearchModal);
    $('#searchBackdrop')?.addEventListener('click', closeSearchModal);
    let sTimer = null;
    $('#globalSearchInput')?.addEventListener('input', e => {
      clearTimeout(sTimer);
      sTimer = setTimeout(() => runGlobalSearch(e.target.value), 120);
    });

    window.addEventListener('keydown', e => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        openSearchModal();
      } else if (e.key === 'Escape') {
        if (!$('#searchModal').hidden) closeSearchModal();
        else if (!$('#detailDrawer').hidden) closeDrawer();
        else if (!$('#mobileNavDrawer').hidden) $('#mobileNavDrawer').hidden = true;
        else if (journalMenu && !journalMenu.hidden) closeJournalMenu();
      }
    });

    window.addEventListener('hashchange', navigate);
    navigate();
  }

  document.addEventListener('DOMContentLoaded', init);
})();
