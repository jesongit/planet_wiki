# 计划 · 烹饪列表页「食用效果」筛选与卡片展示

> 背景：详情页已有「食用效果」区（`src/pages/cooking/[id].astro`），列表页既不展示也没有筛选维度。元数据 `public/data/cooking.json` 每道菜的 `effects` 已完整（103 道 / 111 条引用，名称、描述无空值），**本次不改脚本、不改数据**，只动 `src/`。编写日期 2026-12-03。

## 1. 口径

| 项 | 决定 |
|---|---|
| 筛选粒度 | 按效果种类，共 7 种：大力播洒、快速翻土、钓鱼之力、大力敲伐、轻盈潜行、快乐传递、神秘的味道 |
| 档位 | 不参与筛选。`effect.name` 形如「大力播洒 一阶」，取第一个空格前的部分作为效果名 |
| 多效果 | 一道菜主副效果可不同（如大力播洒 + 快速翻土），卡片归属多个筛选项，任一命中即显示 |
| 无效果 | 63 道 `effects` 为空的菜归入一个选项「无食用效果」 |
| 多选 | 与现有筛选一致，同一维度单选 |
| 数据边界 | 「无食用效果」只表示客户端未配置 Buff 引用，不写成「食用无作用」；标签旁不加推断文案 |

7 种效果 + 无效果 = 8 个选项，加上「全部」共 9 个胶囊，不超过现有 `is-many`（>14）阈值，沿用普通一行样式。

## 2. 改动点

### 2.1 列表卡片 `src/pages/cooking/index.astro`

- 构建期派生一个纯函数（放在同文件 frontmatter，或提到 `src/lib/wiki.ts` 供详情页复用）：

  ```ts
  const effectKinds = (r: Recipe): string[] =>
    [...new Set(r.effects.map((e) => e.name.split(/\s+/)[0]).filter(Boolean))];
  ```

- `Card` 增加属性 `data-effects={effectKinds(r).join("、") || "无食用效果"}`。空值时写入「无食用效果」这个**标签文案**，不是数据，符合「页面只写标签」的原则。
- 卡片 `card-meta` 增加效果标签：有效果时每个种类一个 `tag tag-xs tag-green`（与详情页效果标签同色）；无效果时不加标签，卡片保持现状，避免 63 张卡片都挂一个「无」字。
- 卡片可见标签只显示种类，不显示档位；档位仍在详情页。

### 2.2 筛选器 `src/scripts/filters.ts`

- `pillDimensions.cooking` 在 `dishTags` 之后、`clientTierCn` 之前插入 `"effects"`，标签名「食用效果」。
- `names` 增加 `effects: "食用效果"`。
- `showCounts` 条件加入 `key === "effects"`，显示每个效果的菜数，与菜式、档位一致。
- `formatOptionLabel` 不需要改，「无食用效果」原样输出。
- 筛选逻辑无需改：`update()` 已按 `dataset[key].split("、")` 匹配，`data-effects` 用「、」分隔即可直接接入。

### 2.3 类型

`src/lib/wiki.ts` 的 `cooking` 类型由 `typeof import("../../public/data/cooking.json")` 推导，`effects` 已在 JSON 中，无需手改类型；新增的 `effectKinds` 若提到 `wiki.ts`，入参用 `Datasets["cooking"][number]`。

### 2.4 搜索（可选，建议一并做）

`src/scripts/search.ts:55` 目前只按菜名索引菜谱。可在 `add()` 时把效果种类并入关键词文本，让搜「钓鱼之力」能直接出菜谱列表。若 `add()` 不支持额外关键词则跳过，不阻塞主改动。

## 3. 实施步骤

1. `filters.ts`：加维度、标签、计数（3 行）。
2. `index.astro`：加 `effectKinds` 与 `data-effects`，卡片加标签。
3. `pnpm build`，确认页数不变（3,887）。
4. 按第 4 节验收。
5. 提交说明注明「COOK-03 列表页补齐」。

## 4. 验收

构建产物检查 `dist/cooking/index.html`：

| 检查 | 期望 |
|---|---|
| 含 `data-effects` 的卡片 | 166 |
| `data-effects="无食用效果"` | 63 |
| 各效果计数 | 大力播洒 25、快速翻土 24、钓鱼之力 15、大力敲伐 14、轻盈潜行 14、快乐传递 8、神秘的味道 3（按引用数；若同种主副并存需按菜去重，以构建后胶囊数字为准） |
| 「全部（166）」 | 不变 |
| 页面源码 grep | 不出现 buffId、菜谱 ID、效果描述原文 |

浏览器检查 `/cooking/`：

- 展开「收起筛选」后出现「食用效果」一行，9 个胶囊，计数之和 ≥ 166（多效果菜重复计入）。
- 点「无食用效果」后只剩 63 道，点任意效果只留对应菜。
- 「食用效果」与「菜式」「厨具」同时选中为交集。
- 「重置筛选」清掉该维度。
- 卡片标签与详情页「食用效果」区的名称一致。

回归：`python -B -X utf8 -m unittest discover -s scripts -p "test_*.py"` 应仍为 51 项通过（本次不改脚本，仅确认未误触）。

## 5. 不做

- 不改 `scripts/`、`public/data/*.json`、`meta.json`。
- 不新增按档位（一阶/二阶/三阶）的筛选。
- 不在列表卡片显示效果描述原文，描述只在详情页。
- 不处理 COOK-05（默认推荐分配）等清单其他项。
