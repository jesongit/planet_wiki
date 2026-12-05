# 星露谷手帐

星露谷手帐是《星布谷地》（Petit Planet）的静态攻略资料站。在线访问 [xbgd.pid.im](https://xbgd.pid.im)。

## 内容模块

首页汇总活动时间轴、当季奇季和兑换码。攻略手账收录动物、植物与采集、菜谱、家具与家具套组、外观与服装套组、友邻、成就、星海奇季及生活指南。分类和详情均在构建时生成 HTML，关闭 JavaScript 也可以阅读。

全局搜索、筛选、心愿单、材料清单、收集进度和数据备份已预留交互入口，供下一阶段接入。

## 导入个人拾光收藏

「拾光收藏」按生物、植物、菜肴、家具、服饰、杂物浏览客户端槽 96 的 2,748 条配置，可按名称或拾光 ID 查找。Wiki 类别依据同号配置、成品关联和物品标签，包含套组、变体和沐雪季图鉴条目。当前实机首页的 2,283 项采用游戏内统计口径。生物生态、配方、家具与服饰卡片以及植物来源沿用已有 Wiki 数据；年鉴配图读取槽 96 字段 22。有同号物品说明或关联详情时直接展示，缺文时保留条目名称和 ID。

在「拾光收藏」页展开「导入我的拾光收藏」，选择本机上的 UTF-8 JSON 文件。浏览器在本地读取文件，并将匹配项合并到当前浏览器的手账记录中。点击「已收集」可查看结果，也可与类别和搜索条件组合。手账备份也包含这些记录。

拾光页只保留收藏系统级内容：套组成员与完成奖励、活动/卡池关联、沐雪季配图、三类收藏奖励表。物品属性放在对应页面：研究课题、配置展示编号、获取方式在生物详情；收藏积分、获取方式、套组归属在菜谱详情及家具/外观/作物/花卉/采集卡片的「拾光收藏」块。没有独立卡片页的 155 条（生物与植物套组、无图鉴菜谱）仍在拾光页展示全部字段，家具与外观的商店上架条件也保留在拾光页。


```json
{
  "schema": "petitplanet.codex-observations.v1",
  "collectedIds": []
}
```

v1 文件只接受这两个字段。上面的空数组是格式模板，请填写已确认收集的拾光 ID。ID 采用正安全整数或纯十进制数字字符串，按 Wiki 当前版本词表核对。重复值合并，未知 ID 跳过并提示，格式或 ID 类型错误时整份导入停止。数组中没有出现的 ID 不会取消原有记录。导入过程无需游戏登录或提供凭据，文件内容只在当前浏览器中处理。

### v2 个人明细

将 `schema` 设置为 `petitplanet.codex-observations.v2`，保留 `collectedIds`，可加入 `details` 数组。每条明细必须有 `id`、`kind` 和至少一个下表所列字段。同一 ID 在明细中只能出现一次，须出现在同一文件的 `collectedIds`，类型须与 Wiki 类别对应。

| `kind` | 可选字段 |
| --- | --- |
| `capture` 生物 | `firstCaughtOn`、`caughtCount`、`bestLengthCm`、`bestCaughtOn`、`stars`、`collectionPoints` |
| `cooking` 菜肴 | `collectedOn`、`collectionPoints`、`cookedCount`、`proficiencyLevel`、`observedStamina`（个人图鉴显示） |
| `furniture` 家具 | `collectedOn`、`collectionPoints` |
| `plant` 植物 | `collectedOn`、`collectionPoints`、`obtainedCount`、`treeFruitObtainedCount` |
| `material` 杂物 | `collectedOn`、`collectionPoints`、`obtainedCount` |
| `appearance` 服饰 | `collectedOn`、`collectionPoints` |

日期使用有效的 `YYYY-MM-DD` 字符串。`bestLengthCm` 使用非负有限数，`stars` 使用 1–3 的整数，其他数值使用非负安全整数。缺省值保留现有记录，显式 `0` 会保存。未知 ID 和对应明细一起跳过，其他校验错误会拒绝整份文件。展开项目即可看到「我的图鉴记录」。现行 v3 手账备份会收录可选的 `codexDetails`，恢复较早且没有该字段的 v3 备份时，个人明细将清空。

## 本地预览

```bash
pnpm install
pnpm dev
```

使用 `pnpm build` 生成 `dist/`，再用 `pnpm preview` 预览构建产物。已提交的 `public/data/` 可直接用于构建。有本地原始数据时，在仓库根目录运行 `python scripts/build_data.py` 可重新生成资料。兑换码和官方活动维护在 `public/data/events.json`，首页按构建时间判断兑换码有效期。

## 数据与素材更新

更新图片后，可用 Pillow 12.2.0（libwebp 1.6.0）运行 `python scripts/compress_site_images.py` 来更新全站 WebP 和内部 URL 清单。脚本选择站点数据引用且 Git 跟踪的至少 500,000 字节的静态 PNG/JPEG，保留原图尺寸和透明度，对同内容的图片复用同一个衍生文件。首页沿用 720w、1100w 两档响应式封面，星海奇季专用图片由 `python scripts/compress_world_images.py` 生成。将衍生图片和清单随素材更新一起纳入版本管理，常规 Astro 构建直接使用这些文件。运行 `python scripts/compress_site_images.py --check` 可核对生成结果。

更新脚本唯一的导入来源是本地游戏客户端。解析源码随仓库提供，首次运行也不需要已有的原始数据、成品导出或补充包。

脚本先读取安装包的资源版本，再检查 `PetitPlanet_Data/Persistent/versions`。同一分支有更高的资源 revision 时，采用该版本的 `res_versions.json`，并用 `data_versions.json` 补充或覆盖同路径的配置。块、OBB 与视频按清单相对路径解析，优先读取 Persistent，未变更的文件从安装包读取；已退出清单的块不参与枚举。下载未结束、所需文件缺失或热更文件校验失败时会停止更新。没有适用热更时仍使用安装包。可在 `data_src/client-report.json` 和 `data_src/catalog.json` 中核对生效版本、来源目录及三个 OBB 的 SHA256。

准备 Python 3.11 及以上，并确保 GCC、FFmpeg 在 PATH 中：

```powershell
python -m pip install -r scripts/requirements-client.txt
python scripts/update_from_client.py --client-dir "D:\Program Files\miHoYo Launcher\games\PetitPlanet Game"
pnpm build
```

脚本读取客户端真实版本，从安装文件重建普通表、语言库、专题数据库、物品图标、全部配置引用的界面图片、友邻偏好及指南/套组视频帧。界面素材阶段会校验并复用同一次任务刚生成的物品图标，避免重复解码，同时继续检查其它配置路径。随后在临时目录生成网站数据，验证图片引用，通过后再发布到 `public/` 并保存本次原始表到 `data_src/`。失败会退出，生成阶段不会拿旧数据或旧图片填补缺项。源配置引用未命中客户端资源时会保留原因，结构与解码失败会明确报告。

若未安装 Python `xxhash`，可以传入 `--xxhash-library "C:\path\xxhash.dll"`；脚本也会尝试发现本机 Scoop Wireshark 中的 DLL。使用 `--dry-run` 只检查安装、版本与依赖并显示提取计划；`--clean-unused-media` 在更新成功后把不再被数据引用的旧扩展素材移动到 `media_archive/` 本地留档（该目录不入库），避免部署产物超出 Cloudflare Pages 文件上限。更新脚本负责数据和素材，HTML 使用 `pnpm build` 构建。

家具和套组筛选、拾光说明与课题、展陈、生长阶段、角色台词和生活评论、岛屿与奇季资料、平台指南、菜谱来源和成就数值均从本次客户端配置生成，保留表槽与行偏移。拾光资料可从“更多 → 拾光收藏”浏览。本地原始表保留后，也可运行 `python scripts/build_data.py` 重新生成网站 JSON；这是构建步骤，不是另一个导入来源。

生物页和拾光详情的「图鉴体长范围」按 D1749617 槽 135 的 F4、F5 分别乘以 IEEE 754 单精度的 F6，显示两位小数。只显示槽 96 和 189 同时收录且有可靠尺寸配置的 317 条。账号的最佳捕获长度由本地个人明细保存。

「图鉴出没地」用 D1749617 槽 334 字段 30 的原始键按当前本地化字典复算，仅展示 13 种已在同版拾光详情验证的专用译名，覆盖 316 条。暴风雪豹纹守宫的「崖壁」尚无同版详情证实，暂省略。站点原有的「栖息生境」仍用于导航和筛选。

作物页和拾光详情中的「图鉴成熟周期」「图鉴收获茬数」对应 D1749617 的游戏图鉴。构建按种子 ID 读槽 147，优先采用 F6 后续茬苗向量的长度，回退 F4 首茬苗向量，以 F5 作为茬数。卡片显示「N天成熟」「收获 N茬」，不再展示教程初次结果天数。甜瓜、玉米的教程写 3 天，图鉴周期为 2 天，实际种下至首次结果用时待实测。

家具列表、套组成员和拾光详情共用家具配置资料。尺寸用槽 327 的物品 ID 与类别连接槽 209 的实体 ID 与类型，按界面规则将两个轴分别除以 2；仅对槽 265、266 同时定义的家具读取唯一的正值实体行。D1749617 的 81 件同结构硬装采用类型 800 实体尺寸，露芽星墙纸和地板的两条实机样例均显示 0.5 × 0.5。道路尺寸暂未核实。

普通家具默认颜色来自槽 327 字段 9，D1749617 的可染色家具默认颜色来自区域默认色块。材质按槽 327 字段 11 查询游戏界面的简中标签，含未取得完整译名的条目保留原文并标为「配置材质」。例如「纸制」在界面显示为「纸质」，「冰雪」暂保留配置原文。站内查表随代码提供，记录资源定位和 SHA-256，只有资源版本、玩法数据修订和主包 SHA-256 均匹配才采用这批增强数据。 [家具资源查表](scripts/data/furniture-ui-d1749617.json)

服饰配置默认颜色、材质、风格来自 D1749617 主包槽 327 字段 9、11、12，沿用同一份资源查表，经 GameplayTag、TagUIData 与本地化字典生成界面名称。服饰卡、套组成员与拾光详情共用结果，缺少标签的字段省略。所属套装沿用槽 531 的既有成员关系。

菜谱的基础力气来自当前客户端玩法数据修订 D1749617。构建时用槽 125 将配方 ID 核对到成品 ID，再读取槽 334 的 `BItemCfg.powerrecovery`（字段 8）。166 条结果与同版静态导出逐条一致，炒鲜蔬 40、炒蟹贝 45 也与实机图鉴显示一致。基础力气对应成品配置，实际食用恢复量可能受料理品质等加成影响。历史静态安装包 1661945 的来源和范围仍记录在本地提取目录的数据说明中。构建使用其他修订时，菜谱页暂不显示这批力气值。

解析器依据已核验的客户端表结构工作，遇到字段或资源格式变化须调整解析器，不把旧版本固定计数当作新版本完整性的判断。客户端配置无法证明活动实时开放、奖励发放时机或概率。首页网页活动与兑换码仍由网站单独维护，客户端更新流程不生成这些运营内容。

可运行更新回归检查：

```powershell
python -B -X utf8 -m unittest discover -s scripts -p "test_*.py" -v
```

## 部署说明（Cloudflare Pages）

- 构建命令为 `pnpm build`，输出目录为 `dist`，自定义域名为 `xbgd.pid.im`。
- 缓存与响应头位于 `public/_headers`。图片资源缓存 30 天，JSON 数据缓存 5 分钟，HTML 需重新验证。
