# 数据优化清单 · 指导更新脚本与网站内容修改

> 基线：客户端 `1.0.0 / live_1.0 / 1661945`；站点 `public/data/*.json` 14 份指纹见 rea `expansion/current-planet-compare/*/README.md`。本文只列清单与口径，不包含任何代码改动。编写日期 2026-12-03。

## 0. 定位与原则

### 0.1 本文回答什么

对照 rea 侧多轮探索（`D:\code\rea\projects\petitplanet\expansion\**`、`.ai\findings\*.md`、`guides\*`）与 planet 当前工作树，列出**所有值得纳入网站的数据增量、勘误与工程配套**，每条写清：目标元数据字段、更新脚本要动哪里、网站要在哪里消费、证据与边界。

### 0.2 两条铁律

1. **脚本只生成元数据，不生成页面文案。** `scripts/` 的产物是 `public/data/*.json`（以及 `data_src/` 原始表）。脚本可以产出“原文引用、配置原值、关系、证据指针、置信状态”，不得产出“推荐做法、攻略结论、改写后的句子”。任何需要人写的句子（如机制速查的表述）必须以一条带证据指针的元数据记录存在，脚本只搬运。
2. **网站根据元数据构建内容。** `src/` 只读 JSON 字段渲染；页面不得硬编码数字、ID、时间、来源文字。页面需要的展示文案只能是**字段标签/枚举名**（如“配置值”“待实测”），不能是数据本身。手写内容只能引用元数据记录的 ID。

### 0.3 当前流水线（改动落点）

| 层 | 位置 | 职责 |
|---|---|---|
| L0 原始 | `data_src/raw/ed-*.jsonl.gz`、`data_src/library/*.jsonl.gz`、`data_src/client-media.jsonl`、`data_src/client-report.json` | 由 `scripts/client_tools/tools/rebuild_local.py` 从安装包重建；保留包名、槽、行、偏移 |
| L1 专题表 | `data_src/{cooking,ecology,gardening,items,lookup,relations,sources,story,topics}/*.csv` → `data_src/专题查询.sqlite`；`data_src/wiki.sqlite`（gallery_images / display_frames / npc_item_preferences） | 由 `source/tools/wiki_topics.py`、`wiki_tables.py`、`export_*.py` 等按已释义字段生成；CSV 空单元格入库为 NULL |
| L2 站点 JSON | `public/data/*.json` 共 14 份 | `scripts/build_data.py` 读 L1 生成基础对象；`scripts/client_data.py::apply_client_data` 用 L0 原始行叠加 `clientEvidence`、`codex`、`clientDetails` 等证据字段 |
| L3 页面 | `src/pages/**`、`src/lib/wiki.ts::load()`、`src/scripts/*.ts` | 只消费 L2 |
| 入口 | `scripts/update_from_client.py` | 预检 → 重建 L0/L1 → 临时目录生成 L2 → `verify_site_outputs` 校验图片引用 → 发布到 `public/` 并保存 `data_src/` |

所有新增字段都必须能回指到 L0 的 `(package, slot, row, offset, field)`，和现有 `clientEvidence` 结构一致（见 §2.1）。

### 0.4 证据口径（每条元数据必须带）

| 状态枚举 `confidence` | 含义 | 网站展示义务 |
|---|---|---|
| `原文` | 本地化明文或界面模板，同版原文逐字命中 | 可直接展示，附出处 |
| `配置` | 配置表原值（档位、阈值、字段整数） | 展示时必须带“配置值”字样，禁止换算成概率/价格/扣点 |
| `关联` | 由多端编号、同号行交叉建立的关联（B 级） | 展示时带“按配置关联” |
| `冲突` | 同版两段原文互相矛盾 | 两段并列展示，标“待实测”，不得择一 |
| `未解` | 引用落空、资源未定位、语义未定 | 保留原值与空值，标“未核实”，禁止补写 |

> 客户端配置 ≠ 线上开放、发奖时机、售价、概率、时间流速。这条边界写进 `meta.json.disclaimers`（见 ENG-02），页面统一渲染，不逐页手写。

---

## 1. 清单总表

优先级：P0 勘误/错误展示 → P1 现成字段、价值高 → P2 新数据集 → P3 边缘/待核。

| 编号 | 领域 | 内容 | 优先级 | 脚本落点 | 网站落点 |
|---|---|---|---|---|---|
| CREA-01 | 生物 | 41 个物种共用“大黑鳃金龟”展陈文本，加复用标记 | P0 | client_data `_nature` | creatures/[id] |
| CREA-03 | 生物 | 5 个 4800x 变体季节已写“未知”（seasonKnown=false） | 已完成 | — | 核对筛选器有“未知”项 |
| NEIG-04 | 友邻 | 伊佐奇委托 5：配置阈值 500 vs 文案 400 | P0 | client_data `_characters` | neighbors/[id] |
| GUIDE-01 | 指南 | 3 步移动端独有文案丢失（71/201/245） | P0 | build_data 指南段 | guides/[slug] |
| SHOP-03 | 世界 | 电视购物 7 个物品 ID 跨分组重复（30200/60318/60515/2497/2498/61398/61399），锚点冲突 | P0 | build_data `_world` | world/index |
| COOK-05 | 菜谱 | 5 道菜默认推荐与清单不符；exactText/rawSourceHint 未渲染 | P0 | wiki-client.ts 消费逻辑（读已有字段） | cooking/[id] |
| COOK-01 | 菜谱 | 166 道成品菜式标签（主食 40…） | P1 | 新专题或 client_data 读槽 327 字段 7 | cooking 列表筛选 + 详情 |
| COOK-02 | 菜谱 | 地域风味 45、甜咸调味 159、奇迹菜 8 | P1 | 同上（槽 327 字段 8、槽 125 F18、字段 6） | cooking 详情 |
| COOK-03 | 菜谱 | 103 道 → 111 条 Buff 效果引用（20 种） | P1 | 槽 125 F6/F8 → 槽 73/75 → 本地化 | cooking 详情“食用效果” |
| COOK-04 | 菜谱 | 客户端四档（简单/招牌/宴客/秘制）作为第二分类维 | P1 | 槽 124 本地化 | cooking 列表第二维 |
| COOK-06 | 菜谱 | 150 道“默认解锁或探索习得”改为基于奖励组的事实表述 | P1 | 字段已存在（rewardGroups） | cooking/[id] 文案 |
| COOK-07 | 菜谱 | 13 条分享装缺名、两处命名差异 | P2 | build_data 菜谱段 | cooking 详情注释 |
| COOK-08 | 菜谱 | 4 个素/荤表达式空候选 → 标“未核实” | P2 | recipe-ingredients.json 加状态 | 详情材料候选 |
| COOK-09 | 菜谱 | 完美调味乘数链作为“配置说明” | P2 | 槽 121/73/75 | cooking tips 卡片 |
| CROP-01 | 作物 | 三种肥料配置参数 + 两条矛盾说明 | P1 | 槽 232/142 评分行 + 语言库两键 | gardening/crops |
| CROP-02 | 作物 | 产量 63 / 虫害 17 / 品质 121 档原值、24 行条件评分 | P2 | 槽 141/143/152/142/145 | crops 详情“配置档位”折叠区 |
| CROP-04 | 花卉 | 51 株“花朵培育”杂交标签依据 | P2 | 槽 245 + 标签成员 | flowers 卡片 |
| CROP-05 | 花卉 | 浇水四档两组原值 + 访客分母 4 | P2 | 槽 246/247 | flowers/tips |
| CROP-06 | 花卉 | 百日菊两株“采收花材”说明 | P1 | 语言库键 3011631962/3293829209/2648741768 | flowers 卡片 |
| CROP-08 | 种植 | sourceTexts 中 2 条 `%s` 模板不展示 | P2 | build_data | tips |
| CREA-02 | 生物 | 2 条同实体关联 48004→43036、48005→43037 | P1 | nature-additions / 槽 334/209 | 详情“相关”区按元数据 |
| CREA-02b | 生物 | 相关列表不再“同类取前六”，改读关联元数据 | P1 | — | creatures/[id] |
| CREA-04 | 生物/材料 | 16 个鱼名 ID（1141000–1141015）标“食材候选、生态未核实” | P1 | client_data item_data | materials/cooking 候选 |
| CREA-05 | 生物 | 39 条展陈图引用未解、168 条未列图：输出状态而非空值 | P2 | wiki.sqlite gallery_images 加状态列 | creatures 详情 |
| CREA-06 | 生物 | 天气/季节限定路线（派生聚合） | P1 | 新聚合脚本：按 weather×time×habitat×season 分组 | creatures 新“天气清单”页 |
| NEIG-01 | 友邻 | 253 条具名来源 → 友邻反向索引（赠礼/事件/装修） | P1 | 从 lookup_物品获取查询 原文匹配 NPC 名 + 途径词 | neighbors/[id] “可获得”区 |
| NEIG-02 | 友邻 | 头像 16/17 已入 `avatar` 字段，仅图塔 `1014` 缺 | 已完成 | — | 核对 avatar() 回退不再触发 |
| NEIG-03 | 友邻 | 18 个客户端角色档案单列 | P2 | 新 JSON `npc-profiles.json` | neighbors 新“其他角色”页 |
| NEIG-05 | 友邻 | 家装委托条件树、扩建/滚筒刷/摆放任务步骤 | P2 | quests.jsonl → decor 元数据 | neighbors/[id] 委托区 |
| NEIG-06 | 友邻 | 10 个“好感”档无具名物品 → 显示说明而非空白 | P2 | 字段已存在 | neighbors/[id] |
| FURN-01 | 家具 | 补录 5 件（1896、2076–2078、2314） | P1 | client_data 纳入规则 | furniture 列表 |
| FURN-02 | 外观 | 套组标题 409「络米新星」以“文本关联”入列表 | P2 | client_data sets 段 | appearance/sets |
| FURN-03 | 家具 | 1502 缺主表名 → 标注来源为创想卡 | P2 | client_data | furniture/[id] |
| FURN-04 | 家具 | 30 张创想卡缺直接来源 → 标“未核实” | P2 | client_data | furniture 列表 |
| MAT-01 | 材料 | 4 条定性来源描述（特用萤石 152052 为站级新增） | P1 | client_data item_data desc 字段 27 | materials |
| MAT-02 | 材料 | 两株百日菊花材 harvestRelations 已有 → 页面显示 | P1 | — | gardening/flowers |
| ACH-01 | 成就 | 78 项计数类型、过滤器、每日刷新标志 | P1 | 新解析：槽 355 → 追踪器对象（块 63） | achievements 详情 |
| ACH-02 | 成就 | 255 档 rawRewardValue 原值（字段已有，页面未读） | P2 | — | achievements 档位表加列 |
| ACH-03 | 成就 | 316「同好的肯定」分类“待核”而非“其他” | P1 | build_data 成就段 | achievements |
| QUEST-01 | 任务 | 56 章 / 3,060 任务 / 3,045 步骤正文索引 → 新 JSON `quests.json` | P1 | 新解析器：块 52–83 class 1208 JSON + cs 目录 | 新页面 /quests |
| QUEST-02 | 任务 | 42 任务 → 52 张创想卡 58 对明示奖励 | P1 | 槽 575 奖励组 → relations_创想卡 | furniture 详情“任务来源” |
| QUEST-04 | 任务 | 缺口四类（空标题 88、未入章 653、落空 15、缺组 4）输出状态 | P1 | 同 QUEST-01 | /quests 标注 |
| SHOP-01 | 商店 | 格连 5 页签 / 52 组 / 1,149 行 / 459 条件 | P1 | 新解析：槽 678/672 + 追踪器 | 新页面 /shop |
| SHOP-02 | 商店 | 字段 10 原值输出但不标价 | P1 | topics_商店商品配置 已有 | /shop |
| SHOP-04 | 商店 | 街市兑换 35 / 西薇转盘 32 来源分开 | P2 | sources 来源字典 | gathering/furniture 来源标签 |
| GUIDE-02 | 指南 | 28 条机制补写线索 → 元数据 `guide-notes.json` | P1 | 从 mechanics/逐条出处.tsv 迁入 data_src | guides 新“机制速查”页 |
| GUIDE-03 | 指南 | 同版冲突（访客工具权限、配肥）标 `冲突` | P1 | 语言库键 974519623 / 144078792 | 速查页并列 |
| GUIDE-04 | 指南 | 3 条更新异常提示作排障条目 | P3 | 语言库键 3919346760 等 | 速查页 |
| GUIDE-05 | 指南 | events.redeemGuide 两步兑换说明未渲染 | P1 | — | 首页兑换码区 |
| GUIDE-06 | 指南 | 9 张指南分类/入口图未被 JSON 引用 | P2 | wiki.sqlite gallery_images | guides/index 分类头图 |
| WORLD-01 | 星屿 | 84 岛场景内部名（开发配置） | P2 | 槽 667 | world 岛屿卡折叠 |
| WORLD-02 | 星屿 | 岛屿 `itemIdsByField` 已有 744 条；补 610 条→生态的关联并展示 | P1 | 派生：itemIdsByField × habitats | world 岛屿“可找生物” |
| WORLD-03 | 星屿 | 30 条剧情锚点（标“非采集点”） | P3 | 世界调查 anchor-points | 不建议上站，留档 |
| WORLD-04 | 星屿 | 活动 30 条物品数值对、17 条页面路径 | P2 | 槽 16 字段 12/7 | world 活动 |
| WORLD-05 | 星屿 | 两卷简介 | P2 | 槽 699 | world 奇季 |
| COD-01 | 拾光 | 162 条用 codex.description 回退的展陈：与槽 189 正文分开标注 | P1 | client_data `_nature` | creatures 详情 |
| COD-02 | 拾光 | 48 张拾光季节图展示状态 | 已完成 | — | 核对即可 |
| MEDIA-01 | 媒体 | 887 张 UI 图未被 14 份 JSON 引用 | P3 | 建立引用审计（assess_usage） | 按需 |
| ENG-01 | 工程 | 证据结构 v2：统一 `confidence` 枚举（`field` 已部分存在） | P0 | client_data `evidence()` | 全站 |
| ENG-02 | 工程 | `meta.json` 增 `coverage` 与 `disclaimers` | P1 | build_data meta 段 | 页脚/各页顶部 |
| ENG-03 | 工程 | 回归测试覆盖新增字段 | P1 | `scripts/test_*.py` | — |
| ENG-04 | 工程 | 新解析器进 `client_tools`（任务 JSON、追踪器、格连货架） | P1 | `source/tools/` | — |
| ENG-05 | 工程 | `wiki.ts` Datasets 类型与 `load()` 扩展；搜索索引纳入新字段 | P1 | — | src |
| ENG-06 | 工程 | 派生聚合（CREA-06、NEIG-01、WORLD-02）单独成层，不混入 build_data | P1 | 新 `derive_*.py` | — |

---

### 1.1 对照现状已核实为“已完成，仅需回归核对”的项

rea 侧部分审计针对更早快照；下列项在当前工作树已成立，不再列入改动：

| 项 | 当前状态 |
|---|---|
| 5 个 4800x 变体季节“未知” | `seasonKnown=false` 已生效（CREA-03） |
| 友邻头像 | `avatar` 16/17（仅图塔缺）（NEIG-02） |
| 友邻台词截断 | `quotes` 已为全量（如伊佐奇 55/55） |
| 255 档 `rawRewardValue` | 字段已入 JSON，仅页面未读（ACH-02 降为网站项） |
| 48 张拾光季节图、744 条岛屿物品引用、未知石料 30137、家具 1132 件 | 均已在站 |
| 317 张创想卡 / 603 材料位 / 44 套 506 成员、17 作物 153 变体、95 花株 | 与客户端逐项一致 |
| 气象钟、收购价 12:00/20:00、次日 06:00 生效、漂流星沙滩拾取 | 指南已展示 |

---

## 2. 全局元数据规范

### 2.1 证据对象（沿用并扩展现有 `clientEvidence`）

```json
{
  "package": "ed.obb", "slot": 189, "row": 88, "offset": 5545716, "field": 6,
  "confidence": "原文",
  "note": "字段 6 指针指向与大黑鳃金龟 44083 相同的字符串"
}
```

- 现有字段 `path/package/slot/row/offset/fields` 及部分已带的 `field` 保持；统一补 `field`，新增 `confidence`、`note`。
- `meta.json.clientData.evidenceSchema` 从 1 升到 2；旧消费者按“无 confidence 即原文”兼容。
- 页面不得解释 confidence 以外的任何内容；`note` 为脚本搬运的原文摘录或空。

### 2.2 每条记录的通用字段

| 字段 | 类型 | 说明 |
|---|---|---|
| `status` | `正常 \| 候选 \| 占位 \| 测试 \| 未核实` | 记录级发布状态，由脚本按名称/标签规则给出 |
| `evidence[]` | 证据对象数组 | 至少一条 |
| `conflicts[]` | `{a: 证据, b: 证据}` | 同版矛盾时两段并列 |
| `derivedFrom` | 字符串数组 | 派生聚合记录指回源记录 ID |

### 2.3 新增 JSON 文件（建议）

| 文件 | 来源层 | 消费页 |
|---|---|---|
| `quests.json` | L0 块 52–83 + 槽 1 | /quests、furniture 任务来源 |
| `shop.json` | 槽 678/672/631/575 | /shop |
| `guide-notes.json` | 语言库键 + 槽 725/525 行 | /guides/notes |
| `npc-profiles.json` | 槽 44/428 | /neighbors/others |
| `mechanics.json`（访客分母、刷新时刻、耕地/果实槽解锁节点） | 槽 525、槽 558 ID 28、语言库 | 速查页 |
| `weather-routes.json`（派生） | creatures.json | /creatures/weather |

### 2.4 `meta.json` 扩展

```json
"counts": { "...现有...": 0, "recipesWithDishTags": 166, "recipesWithEffects": 103,
            "quests": 3060, "questSteps": 3045, "shopRows": 1149, "guideNotes": 28 },
"coverage": {
  "creatures": { "total": 322, "exhibitionReused": 41, "galleryUnresolved": 39, "galleryUnlisted": 168 },
  "materials": { "sourceEmpty": 24, "sourceEmptyExplained": 24 },
  "quests": { "emptyTitle": 88, "notInChapter": 653, "stepMissing": 15, "rewardGroupMissing": 4 }
},
"disclaimers": ["客户端配置不证明线上开放、发奖时机、售价或概率。", "..."]
```

`coverage` 全部由脚本统计，`disclaimers` 为站点维护常量（非客户端数据），两者分开存放以便审计脚本区分。

---

## 3. 逐项详情

### 3.1 菜谱（COOK）

**COOK-01 成品菜式标签** · P1
- 现状：`cooking.json` 无成品分类字段。
- 元数据：每道加 `dishTags: string[]`（来自槽 327 成品行字段 7 逗号分词，每道恰一个菜式：主食 40、甜点 31、饮品 28、烧烤 16、汤羹 15、炖菜 15、炒菜 10、炸物 7、神秘菜肴 4；另有荤素菜 53、素菜 31、荤菜 13，两类重叠）。
- 脚本：`client_data._recipes` 读 `src.by_id(327)[productId]` 字段 7；`evidence` 指向该行。
- 网站：cooking 列表增加“菜式”筛选胶囊；详情显示标签组。两类标签分开展示，不合并计数。

**COOK-02 风味 / 调味 / 奇迹菜** · P1
- 元数据：`regionFlavor`（槽 327 字段 8：禾夏 27、塔法 15、诺森 3，其余 121 空）、`taste`（槽 125 F18：甜 50、咸 80、甜或咸 29、缺省 7）、`isMiracle`（字段 6 含“奇迹菜”，8 道）。
- 网站：详情标签；空值不显示。

**COOK-03 食用效果** · P1
- 元数据：`effects: [{buffId, tier, slot: "F6"|"F8", name, desc, evidence[]}]`。按配方 ID × F6/F8 计 111 条，95 道仅主效果、8 道主副、63 道缺省；20 个 Buff ID。主效果分布：大力播洒 25、快速翻土 24、钓鱼之力 15、大力敲伐 14、轻盈潜行 14、快乐传递 8、神秘的味道 3。
- 脚本：槽 125 F6/F8 → 槽 73 效果行 → 槽 75 组件 → 本地化。desc 逐字搬运（例 `1000201` “浇水或施肥最多 12 块、4 次内有效”；`1000502` “40 秒”）。
- 网站：详情新增“食用效果”区。**不写**“做成即触发”，字段旁标“配置关联”。

**COOK-04 四档菜谱分类** · P1
- 元数据：`clientTier`（槽 124：简单 65 / 招牌 43 / 宴客 32 / 秘制 26），与现有 `type/typeCn`（常规 139 / 初始 1 / 秘制 26）并列。
- 网站：列表第二维筛选。说明文字由页面标签提供，数据由字段提供。

**COOK-05 默认推荐与未渲染字段** · P0（网站逻辑修正，不改数据）
- 现状：页面 `Set` 按物品 ID 记一次命中，时鱼汤 `2110027` 两鱼类槽位落到两种鱼；5 份清单（2110026、2110027、2110029、2110030、2110100）默认分配与 `exactConfig.assignmentBySlot` 不符。`exactText`、`rawSourceHint` 已在 JSON 但详情未渲染。
- 网站：默认推荐改读 `exactConfig.assignmentBySlot`（脚本已算好），不再在页面重算；渲染 `exactText`、`rawSourceHint`。

**COOK-06 空获取提示表述** · P1
- 现状：150 道 `obtain` 为空时页面统一显示“默认解锁或探索习得”；客户端仅 `2110026` 为 `INNATE`。
- 网站：空值时改读 `rewardGroupsText`，显示“列入奖励组：组 64…”；两者皆空显示“来源未配置”。删除硬编码句。

**COOK-07 分享装与命名差异** · P2
- 元数据：`shareRecipe`（53 条引用，40 条具名、13 条缺目标名保留原编号）、`nameVariants[]`（`2110073` 末尾空格、`2110117` 槽 127「梦幻甜莓甜梦汁」vs「梦幻甜瓜莓梦汁」）。
- 网站：详情“备注”区，标 `原文`。

**COOK-08 素/荤表达式** · P2
- 元数据：`recipe-ingredients.json` 每表达式加 `status`；`食材_素菜|食材_荤菜` 等标 `未核实`（涉及 10 道菜 19 个材料位）。
- 网站：候选为空时显示“该食材类别在客户端未找到对应物品”。

**COOK-09 完美调味链** · P2
- 元数据：一条 `cooking-notes` 记录：槽 121 `COOK_EAT_EFFECT_TYPE_PERFECT` → 槽 73 `1020104` → 槽 75 组件 15 乘数 2、组件 16 原串 `EAT_FOOD;-1`；三个界面模板名“基础力气/星级倍数/调味倍数”。`confidence: 配置`，备注“未找到模板实参与最终结算调用”。
- 网站：cooking tips 卡片；不得写成“完美调味恢复 ×2”。

### 3.2 作物、肥料与花卉（CROP）

**CROP-01 肥料** · P1
- 元数据：`fertilizers: [{itemId: 20080|20081|20082, name, desc, scoreRow, scoreValue, slot232F2, evidence[]}]`：`20080`→评分行 21 值 60、`20081`→行 20 值 100、`20082`→行 24 值 1000；槽 232 F2 依次 5000、2500、2500。`conflicts`: 语言库键 `3660953469`（食物类→增产、植物类→提质）vs `1862918956`（植物类→增产、食物类→提质）；指南 113“单日成熟作物不受速生肥影响”vs 305“成熟时间小于一天”。
- 网站：crops 页“肥料”卡片：效果取 desc 原文；配置值折叠显示并标“配置值”；两段矛盾原文并列，标“待实测”。

**CROP-02 档位原值** · P2
- 元数据：每个 seedId 加 `yieldTiers[]`（槽 141，63 行，例如小麦 `30212` 档 110 → `[65,20,5]`）、`pestTiers[]`（槽 143，17 行，末档原串 `44:5000`）、`qualityTiers[]`（槽 152，121 行）、`conditionRows[]`（槽 142，24 行；ID 22 为果王条件枚举）、`unnamedRows[]`（槽 145，5 行）。全部 `confidence: 配置`。
- 网站：crops 详情折叠区“配置档位（原始值）”。页面不得出现“%”。

**CROP-04 杂交标签依据** · P2
- 元数据：51 株 `56000–56050` 加 `hybridTag: 1728257200`，标签成员 205（51 株/花材/花苞/苗 + 测试种子 1）。
- 网站：flowers 卡片“花朵培育”标签旁加依据角标。不新增花株。

**CROP-05 浇水档位** · P2
- 元数据：`wateringTiers: {visitors: [1000,2500,3500,4500] (槽 246), neighbors: [1500,2500,3500,5000] (槽 247)}`；`visitorDisplayDenominator: 4`（SocialData.lua 显示算法）。`confidence: 配置`，备注“非随机抽取分母”。
- 网站：tips 页“浇水”卡片折叠区。

**CROP-06 百日菊采收说明** · P1
- 元数据：`50146/50148` 加 `harvestNote`（键 `3011631962`、`3293829209`：靠近百日菊按 F 可采花材）；`50148` 加任务文本引用（键 `2648741768`，带回种植）。植株 `source`、花苞、图片保持空。
- 网站：flowers 卡片显示 harvestNote；空值照旧显示“—”，不补图。

**CROP-08 模板文本** · P2
- 元数据：`sourceTexts` 中含 `%s` 的 2 条加 `template: true`。
- 网站：tips 不渲染 template 记录。

### 3.3 生物与拾光（CREA / COD）

**CREA-01 展陈文本复用** · P0
- 元数据：`exhibitionText` 保留；加 `exhibitionReused: {group: "44083", count: 41}` 仅对 41 个 ID；`evidence` 指向本行偏移与复用目标偏移。109 段独立文本中 1 段出现 41 次，含 `44083` 自身。
- 网站：这 41 条详情展陈区显示“客户端配置中与本组 41 个物种共用同一段介绍（原文出处：大黑鳃金龟）”。页面只读 `exhibitionReused` 是否存在，不写 ID。

**CREA-02 / CREA-02b 同实体关联** · P1
- 元数据：`relatedExhibitionId` 补 `48004→43036`、`48005→43037`；现有 `48003/48007/48008` 已有。每条带 `evidence`（同名、同图标字段 4/5、槽 209 字段 4 实体）。`48003` 标 `任务道具`。
- 网站：详情“相关”列表改读 `relatedExhibitionId` 数组；删除“同类取前六”的回退逻辑，或仅在无关联时显示“同类”并标明。

**CREA-03 变体季节** · 已完成（核对）
- 现状：`48003/48004/48005/48007/48008` 已为 `season: "未知"`、`seasonKnown: false`。
- 网站：仅需核对列表筛选器把“未知”作为独立选项显示。

**CREA-04 鱼名候选** · P1
- 元数据：`materials.json` 对 `1141000–1141015` 加 `status: "候选"`, `note: "客户端有物品与食材_鱼标签；无同号生态/展陈记录"`；`recipe-ingredients.json` 对应条目加同样状态。
- 网站：候选列表中显示角标“生态未核实”。

**CREA-05 展陈图状态** · P2
- 元数据：creatures 加 `galleryStatus: 已导出 \| 引用未定位 \| 未列图 \| 无同号展陈`（110 / 39 / 168 / 5）。39 条引用保留 `galleryRef` 原路径（`44073/jiangxingbujia` 命名模式，38 条不同路径）。
- 网站：无图时按状态显示一句标签。

**CREA-06 天气路线（派生）** · P1
- 元数据：新 `weather-routes.json`，由独立 `derive_weather.py` 从 `creatures.json` 聚合：`{weather, season, habitat, time, creatureIds[]}`，仅含 `weather !== 任意天气`（12 雨 / 10 雪，其中霸王叶春蜓、直升机豆娘有区域限制）。每条 `derivedFrom` 指回 creature ID。
- 网站：/creatures/weather 页按分组渲染表格；分组标题由字段拼接，不写“先去哪里”。

**COD-01 展陈正文来源标注** · P1
- 元数据：`exhibitionSource: "slot189" | "codexDescription"`（149 条 vs 162 条回退）。
- 网站：回退条目不显示“展陈手记”标题，改显示“拾光描述”。

### 3.4 友邻（NEIG）

**NEIG-01 奖励反向索引** · P1
- 元数据：neighbors 每人加 `rewards: [{itemId, itemName, kind: 赠礼|友邻事件|装修备忘|其他, sourceText, evidence}]`。由 `derive_neighbor_rewards.py` 扫 `lookup_物品获取查询.csv` 获取途径原文，匹配“{友邻名}赠礼获得 / {友邻名}友邻事件可获得 / {友邻名}相关装修备忘事项”等模式；10 人 253 条、243 个物品编号。匹配规则与命中原文一并输出，便于复核。
- 网站：neighbors/[id] 新“可获得”三栏；furniture 详情反向显示“某友邻赠礼”。

**NEIG-02 头像** · 已完成（核对）
- 现状：`neighbors[].avatar` 16/17 非空，仅图塔 `1014` 无可用头像（标准角色表未命中）。
- 网站：图塔沿用“图”字占位；`wiki.ts avatar()` 已优先读字段，不再需要路径回退。

**NEIG-03 其他角色档案** · P2
- 元数据：`npc-profiles.json` 18 条（槽 44 模型 + 槽 428 配置），字段 `npcId, name, modelPath, hasStory, storyCount`；`status: "档案"`，页面标签“客户端角色档案，非可入住友邻”。
- 网站：/neighbors/others 简表。

**NEIG-04 阈值冲突** · P0
- 元数据：`decor_rating` 对伊佐奇委托 5 加 `conflicts: [{配置 500, 文案 400}]`。
- 网站：满意度表该行并列显示两值并标“待实测”。

**NEIG-05 委托条件树与建造任务** · P2
- 元数据：`decor[].conditionTree`（槽 435 字段 9/10 原树）；关联任务步骤：`4296` 场景 80002 摆放 6 件、`4260` 滚筒刷动作 13 阈值 5、`4160/4352` 储蓄 1,200/5,000。
- 网站：委托区折叠“条件原文”。

**NEIG-06 “好感”档** · P2
- 元数据：`prefs.neutralNote`：“偏好档‘好感’的 10 行未配置具名物品”。
- 网站：喜好区底部一行说明。

### 3.5 家具与外观（FURN）

**FURN-01 五件补录** · P1
- 脚本：`apply_client_data` 的“定义 + 拾光 + 直接来源”纳入规则目前对 5 件未生效；按 equipment/priority-furniture.csv 核对为何漏（疑为 INVALID_NAME 或 group 判断）。
- 网站：自动出现。

**FURN-02 络米新星** · P2
- 元数据：sets 增 409，`members: []`, `textAssociationCount: 10`, `status: "标题"`。
- 网站：appearance/sets 列表显示“仅标题，10 件单品描述提及”。

**FURN-03 / FURN-04** · P2
- 元数据：`1502` 加 `nameFromCard: true`；30 张缺来源创想卡 `cardSource` 为空时加 `status: "未核实"`。

### 3.6 材料（MAT）

**MAT-01 定性来源** · P1
- 元数据：`materials.json` 对 `30115` 寒松木“从树上伐木获得”、`30299` 雪晶“从雪堆中发现”、`30300` 纯净雪花“堆雪人获得”、`152052` 特用萤石“从山崖碎石中开采出”（站级新增）加 `sourceDesc` + evidence（槽 334 字段 27）。`30032`、`30207` 保持 `status: "未核实"`。
- 网站：材料卡 `source || sourceDesc`，后者带“物品描述”角标。

**MAT-02 花材采收关系** · P1（仅网站）
- `harvestRelations` 已有（50147、50149），flowers 卡片未显示“种植收获”关联。

### 3.7 成就（ACH）

**ACH-01 计数条件** · P1
- 元数据：每项加 `tracker: {trackerId, counterType, filterTags[], isDailyRefresh, evidence[]}`（78 项）。例 101 → 100101 `museumDonateCount` 过滤 `[37,38]` daily=false。316 无链。
- 脚本：新解析器读取块 63 PathID 3459 等追踪器对象（见 ENG-04）。
- 网站：详情“计数依据”行，标“配置”。

**ACH-03** · P1：316 的 `major` 当前为“其他”（`categoryKnown` 已为 false）；页面改显示“分类待核”。

**ACH-02** · P2：`tiers[].rawRewardValue` 已在 JSON，页面档位表未读取；加一列并标“配置值”。

### 3.8 任务与商店（QUEST / SHOP）

**QUEST-01 任务索引** · P1
- 元数据：`quests.json`: `{chapters[], tasks[{id, title, chapterIds[], type, steps[{id, text, conditionTree, rewardGroupRef}], rewardGroups[{groupId, items[{itemId, qty}], status}], acceptTree, nextTaskIds[], status}]}`。标题 `confidence: 原文`（2,972 非空与 ed 中文逐字一致，7 条含 U+200B 保留）；条件树 `配置`。
- 脚本：`client_tools/source/tools/quests.py` 新增：扫描块 52–83 class 1208 负载、cs 目录复原类型+ID、槽 1 标题、槽 575 奖励组。
- 网站：/quests 章节树 + 任务详情；与奇季 6 章分别标注“奇季章节（配置 700）”与“任务章节（配置 Chapter 56 章）”，不做 56−6。

**QUEST-02 任务→创想卡** · P1
- 元数据：furniture.items 每张卡加 `questSources: [{taskId, chapterId, groupId, qty}]`（58 对）；4 个任务（10066、12014、13030、13041）缺明细保留引用。
- 网站：furniture 详情来源区新增“任务奖励”行。

**QUEST-04 缺口状态** · P1
- 网站：空标题显示“（未命名任务）”且默认不收录进搜索；落空引用显示原 ID + “未核实”。

**SHOP-01 格连货架** · P1
- 元数据：`shop.json`: `{tabs[5], groups[52], rows[{rowId, groupId, itemId, pageRefreshEnum, conditionField17, conditionField23, trackerRefs[], rawField10}], evidence[]}`。1,149 行、658 物品；459 条件引用（字段 17 327、字段 23 132）。
- 网站：/shop 页签 → 组 → 商品；条件列显示追踪器目标原文；`rawField10` 不显示。

**SHOP-03 电视购物重复锚点** · P0
- 现状：`world.json.tvShopping` 7 个分组的 `items[].id` 有 7 个重复（`30200/60318/60515` 每日上新与频道页签各一次；`2497/2498/61398/61399` 同理）。页面与搜索以“分组序号 + 物品 ID”作锚点，重复 ID 导致同页双锚点。
- 脚本：`_world` 为每条商品输出唯一 `anchor`（分组序号 + 频道 + 页签 + 物品 ID）。
- 网站：锚点改读 `anchor`。

### 3.9 指南与机制（GUIDE）

**GUIDE-01 平台文案** · P0
- 现状：build_data 指南段先合并再取首个非空正文，3 步丢失移动端差异。
- 脚本：按 (指南编号, 页序) 分别输出 `pc`、`touch` 正文；对照 guides-supplement.json `samePlatformTextDifferences`。
- 网站：已按 pc/touch 渲染，核对 `/guides/71/` 第 1 步不再漏 `]`。

**GUIDE-02 机制速查** · P1
- 元数据：`guide-notes.json` 28 条，每条 `{id, topic, statement, pending[], key, rowOffset, payloadOffset, relatedGuideIds[], confidence}`。statement 为逐条出处.tsv“可写表述”列**逐字搬运**，脚本不改写。
- 网站：/guides/notes 按 topic 分组；`pending` 非空时显示“待实测”列表。

**GUIDE-03 冲突条目** · P1
- 元数据：`conflicts[]`：访客工具权限（键 `974519623`“全部工具”vs `144078792`“部分工具”）；配肥见 CROP-01。
- 网站：并列展示。

**GUIDE-05 兑换说明** · P1（仅网站）
- `events.json.redeemGuide` 两步未渲染；首页兑换码区直接渲染。

**GUIDE-06 指南图** · P2
- 脚本：`wiki.sqlite gallery_images` 增 `domain='生活指南分类'` 9 条（7 分类图 + 2 入口图）。
- 网站：guides/index 分类头图。

### 3.10 星屿与世界（WORLD）

**WORLD-01 场景内部名** · P2
- 元数据：islands 加 `sceneInternalName`（84/85 非空，`28` 灰矿屿空）。`confidence: 配置`。
- 网站：岛屿卡折叠“开发配置名”。

**WORLD-02 岛→物品→生态** · P1
- 现状：`islands[].itemIdsByField` 已含字段 26/27 的 744 条引用（缺测试岛 2 条），`entityPathsByField` 已有；页面未展示，也未连生态。
- 元数据：islands 加 `creatures[]: [{itemId, creatureId}]`，由 `derive_island_creatures.py` 用 itemIdsByField × `ecology_habitats` 按物品 ID 连接（610 条）。`derivedFrom` 回指 habitats。
- 网站：岛屿详情“可找鱼虫”列表，链接到 creature 页。

**WORLD-04 / WORLD-05** · P2：活动加 `itemPairs[]`（3 个活动 30 对）、`pagePath`；奇季加 `volumes[2].intro`。

---

## 4. 不做清单（留档原因）

| 项 | 原因 |
|---|---|
| 17,165 条音频 | 无逐句角色/台词映射 |
| 10 张地形技术 PNG、2 张 R16 SDF | 无每岛定位与地图变换 |
| 30 条剧情锚点 | 剧情点非采集点，坐标不可换算 |
| 岛 `98` 占位、`101` 测试 | 符合过滤规则 |
| 4 个测试/占位生态 ID（41291、41294、48006、48009） | 名称含占位/test |
| `50129` 伴生草、`30207`、`30032`、`10187` | 无具名/无来源证据 |
| 12 条测试电视购物频道、4 条 `[test]` 指南 | 测试配置 |
| 逐菜力气回复、动作扣点、成熟天数（12 种）、概率分母、亲本配方、实测售价 | 客户端无证据；只能以“未核实”出现 |
| 版本历史/补丁说明 | 仅一个安装快照 |
| 漂流星固定坐标、采集路线 | 未取得 |

---

## 5. 实施顺序与验收

1. **P0**：ENG-01 证据结构 → CREA-01 / NEIG-04 / SHOP-03（脚本） → COOK-05 / GUIDE-01 / GUIDE-05（网站）。
2. **P1 字段类**：COOK-01/02/03/04/06、CROP-01/06、MAT-01/02、ACH-01/03、CREA-02/02b/04、COD-01、NEIG-01、FURN-01、WORLD-02。
3. **P1 新数据集**：ENG-04 解析器 → QUEST-01/02/04、SHOP-01/02、GUIDE-02/03、CREA-06。
4. **P2/P3**：其余。

验收口径（每项）：
- `python -B -X utf8 -m unittest discover -s scripts -p "test_*.py" -v` 通过，且新增字段有断言。
- `python scripts/update_from_client.py --dry-run` 后再实跑；`verify_site_outputs` 无断链。
- 14（+新增）份 JSON 的 SHA-256 记录进 `data_src/client-report.json`；rea 侧 `current-planet-compare/verify.py` 重跑，对照项从“可补”变为“已有”。
- 页面源码 grep 不到清单中任何具体数字/ID（允许出现在类型定义和标签文案中）。

---

## 6. 实施状态（2026-12-03，按 [dev-plan.md](dev-plan.md) 分 12 个子任务完成）

数据版本 `1661945-f5e785532927`（17 份 JSON 入哈希，`data_src/metadata-manifest.json` 同步）；回归 51 项通过；`pnpm build` 3,887 页。页面源码硬编码自检通过。

| 状态 | 编号 |
|---|---|
| 已完成（脚本+网站） | ENG-01/02/04/05/06、COOK-01~09、CROP-01/02/04/05/06/08、CREA-01/02/02b/04/05/06、COD-01、NEIG-01/04/06、FURN-03/04、MAT-01/02、ACH-01/03、QUEST-01/02/04、SHOP-01/02/03、GUIDE-01/02/03/05、WORLD-01/02 |
| 核对后确认已在站 | CREA-03、NEIG-02、FURN-01（五件早已入站，1132 件不变） |
| 降为网站小项未做 | ACH-02（rawRewardValue 列）、FURN-02（络米新星标题）、NEIG-03/05、SHOP-04、GUIDE-06（已核对无需导出）、WORLD-04/05 |
| 遗留 | 岛屿场景名源表 `data_src/raw/island-scenes.jsonl` 的提取尚未接入 `rebuild_local.py`，全量重建后需手动运行 `python -B -X utf8 scripts/derive_island_creatures.py --install <安装目录>`；格连 459 条商品条件缺追踪器目标原文，页面显示追踪器 ID；27 条商品行物品名未解析 |

新增脚本模块：metadata_version.py、derived_datasets.py、gardening_details.py、derive_neighbor_rewards.py、derive_island_creatures.py、derive_weather.py、guide_notes.py；client_tools/source/tools/{quests,shop,trackers,quest_assets}.py。新增 JSON：quests、shop、cooking-notes、guide-notes、weather-routes。

## 7. 参考路径

- 总览：`rea/projects/petitplanet/expansion/current-planet-compare/README.md`
- 农场/图鉴：`.../current-planet-compare/farm-catalog/README.md`（附 `comparison.json`）
- 任务/商店/机制：`.../current-planet-compare/quests-guides/README.md`（附 `stats.json`）
- 星屿/媒体：`.../current-planet-compare/world-media/README.md`
- 机制 28 条：`.../content-client-investigation/mechanics/逐条出处.tsv`
- 任务/货架/成就追踪器：`.../content-client-investigation/quests-build/{quests,gelian-shelves,shop-trackers,achievement-trackers}.jsonl`
- 图鉴勘误：`.../content-client-investigation/catalog/exhibition-anomalies.json`、`material-description-hints.json`
- 家具补录：`.../planet-audit/equipment/priority-furniture.csv`
- 友邻奖励：`rea/projects/petitplanet/guides/友邻奖励速查.csv`
- 农场事实与缺口：`rea/projects/petitplanet/.ai/findings/farm-client-1661945.md`
- 站点缺口：`rea/projects/petitplanet/.ai/findings/planet-data-gaps.md`
