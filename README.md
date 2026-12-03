# 星布谷地 Wiki · Petit Planet

《星布谷地》(Petit Planet) 静态攻略资料站，在线访问地址：[https://xbgd.pid.im](https://xbgd.pid.im)

## 内容模块

首页汇总活动时间轴、当季奇季和兑换码。攻略手账收录动物、植物与采集、菜谱、家具与家具套组、外观与服装套组、友邻、成就、星海奇季及生活指南。分类和详情均在构建时生成 HTML，关闭 JavaScript 也可以阅读。

全局搜索、筛选、心愿单、材料清单、收集进度和数据备份已预留交互入口，供下一阶段接入。

## 本地预览

```bash
pnpm install
pnpm dev
```

使用 `pnpm build` 生成 `dist/`，再用 `pnpm preview` 预览构建产物。已提交的 `public/data/` 可直接用于构建。有本地原始数据时，在仓库根目录运行 `python scripts/build_data.py` 可重新生成资料。兑换码和官方活动维护在 `public/data/events.json`，首页按构建时间判断兑换码有效期。

## 数据与素材更新

更新脚本唯一的导入来源是本地游戏客户端。解析源码随仓库提供，首次运行也不需要已有的原始数据、成品导出或补充包。

准备 Python 3.11 及以上，并确保 GCC、FFmpeg 在 PATH 中：

```powershell
python -m pip install -r scripts/requirements-client.txt
python scripts/update_from_client.py --client-dir "D:\Program Files\miHoYo Launcher\games\PetitPlanet Game"
pnpm build
```

脚本读取客户端真实版本，从安装文件重建普通表、语言库、专题数据库、物品图标、全部配置引用的界面图片、友邻偏好及指南/套组视频帧。界面素材阶段会校验并复用同一次任务刚生成的物品图标，避免重复解码，同时继续检查其它配置路径。随后在临时目录生成网站数据，验证图片引用，通过后再发布到 `public/` 并保存本次原始表到 `data_src/`。失败会退出，生成阶段不会拿旧数据或旧图片填补缺项。源配置引用未命中客户端资源时会保留原因，结构与解码失败会明确报告。

若未安装 Python `xxhash`，可以传入 `--xxhash-library "C:\path\xxhash.dll"`；脚本也会尝试发现本机 Scoop Wireshark 中的 DLL。使用 `--dry-run` 只检查安装、版本与依赖并显示提取计划；`--clean-unused-media` 在更新成功后把不再被数据引用的旧扩展素材移动到 `media_archive/` 本地留档（该目录不入库），避免部署产物超出 Cloudflare Pages 文件上限。更新脚本负责数据和素材，HTML 使用 `pnpm build` 构建。

家具和套组筛选、拾光说明与课题、展陈、生长阶段、角色台词和生活评论、岛屿与奇季资料、平台指南、菜谱来源和成就数值均从本次客户端配置生成，保留表槽与行偏移。拾光资料可从“更多 → 拾光收藏”浏览。本地原始表保留后，也可运行 `python scripts/build_data.py` 重新生成网站 JSON；这是构建步骤，不是另一个导入来源。

解析器依据已核验的客户端表结构工作，遇到字段或资源格式变化须调整解析器，不把旧版本固定计数当作新版本完整性的判断。客户端配置无法证明活动实时开放、奖励发放时机或概率。首页网页活动与兑换码仍由网站单独维护，客户端更新流程不生成这些运营内容。

可运行更新回归检查：

```powershell
python -B -X utf8 -m unittest discover -s scripts -p "test_*.py" -v
```

## 部署说明（Cloudflare Pages）

- 构建命令为 `pnpm build`，输出目录为 `dist`，自定义域名为 `xbgd.pid.im`。
- 缓存与响应头位于 `public/_headers`。图片资源缓存 30 天，JSON 数据缓存 5 分钟，HTML 需重新验证。
