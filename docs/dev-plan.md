# 开发计划 · 元数据版本化与数据优化清单落地

依据 [data-optimization-checklist.md](data-optimization-checklist.md)。编排者（lead）负责规划、分派、审查；实现由 subagent_codex 完成。基线：36 项回归测试通过；工作树处于 `site/ → public/` 迁移的未提交状态，**任何人不得执行改变 git 状态的命令**。

## 1. 元数据版本模型（新增 WP1）

每个数据版本 = 游戏版本 + 元数据哈希，记录在 `meta.json.dataVersion` 与 `data_src/metadata-manifest.json`：

```json
"dataVersion": {
  "id": "1661945-<metadataHash 前 12 位>",
  "schemaVersion": 2,
  "metadataHash": "sha256(按文件名排序的 'path\\nsha256\\n' 拼接)",
  "generatedAt": "2026-12-03T02:00:00Z",
  "game": { "version": "1.0.0", "branch": "live_1.0", "revision": "1661945", "platform": "StandaloneWindows64" },
  "sources": { "ed.obb": "…", "ed_login.obb": "…", "cs.obb": "…" },
  "files": { "cooking.json": "…", "…": "…" }
}
```

- `metadataHash` 覆盖 `public/data/` 下除 `events.json`（站点自维护）和 `meta.json` 自身以外的全部 JSON，按字节 SHA-256。
- `data_src/metadata-manifest.json` 另记 L1 输入（专题 SQLite、CSV、wiki.sqlite）的哈希，便于追溯“同游戏版本、不同元数据”的差异。
- `generatedAt` 不参与哈希。
- 网站页脚显示 `dataVersion.id` 与游戏版本；页脚只读字段。
- `evidence` 对象统一带 `confidence ∈ {原文, 配置, 关联, 冲突, 未解}`；`meta.clientData.evidenceSchema` 升为 2。

## 2. 工作包与分派顺序

| 阶段 | WP | 范围（清单编号） | 独占文件 | 可并行 |
|---|---|---|---|---|
| S1 | WP1 | 元数据版本 + 证据 v2 + `meta.coverage/disclaimers`（ENG-01/02） | scripts/client_data.py、build_data.py、update_from_client.py、test_*.py | 单独 |
| S2a | WP2 | 菜谱字段、生物勘误与图状态、材料来源（COOK-01~09、CREA-01/02/04/05、COD-01、MAT-01） | client_data.py 的 `_recipes/_nature`、build_data.py 菜谱段 | 与 S3 |
| S2b | WP3 | 友邻反向索引与冲突、世界锚点与岛屿生态、家具/成就小项、肥料与花卉（NEIG-01/04/06、SHOP-03、WORLD-01/02、FURN-01/03/04、ACH-03、CROP-01/04/05/06/08）；派生脚本新建 `scripts/derive_*.py` | client_data.py 的 `_characters/_world`、build_data.py 园艺段、新文件 | 接在 S2a 后 |
| S3 | WP4 | 新解析器进 `client_tools`：任务正文、格连货架、成就追踪器（QUEST-01/02/04、SHOP-01/02、ACH-01）；产出 `data_src/{quests,shop,trackers}/*.jsonl` 与 `public/data/{quests,shop}.json` | 仅新建文件 + build_data.py main 末尾一处调用 | 与 S2b |
| S4 | WP5–WP11 | 网站层，按页面目录独占：cooking、creatures(+weather)、neighbors、gardening、world、guides(+notes/redeemGuide)、quests/shop/achievements 新页、全局（Footer 版本、wiki.ts 类型、search.ts、disclaimers） | 见各任务 | 全并行；全局最后 |
| S5 | 审查 | lead：测试、构建、diff 审阅、清单逐项核对、更新 `client-report.json` 指纹 | — | — |

依赖：S1 → S2a → S2b；S3 依赖 S1；S4 依赖对应 S2/S3 产出的 JSON；全局 WP 依赖所有 S4。

## 3. 每个子任务的统一约束

1. 只做任务书列出的清单编号，不扩散。
2. 脚本只生成元数据；页面只读字段渲染；禁止页面硬编码数字、ID、来源文字。
3. 现有文件只用定点编辑，不得整文件重写；不执行 git 写操作；不改 `public/data/events.json`。
4. 每个新增字段带 `evidence`（package/slot/row/offset/field/confidence）。
5. 交付报告：改动文件清单、新增字段 schema、测试结果、未完成项及原因。
