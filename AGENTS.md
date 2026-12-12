# 提交前验证

- 每次提交前检查手账备份格式版本（`src/lib/journal-backup.ts` 的 `JOURNAL_VERSION`）是否需要升级。核对备份字段结构、编码和解码、导入校验、条目 ID 的含义及旧版备份兼容性。沿用现有结构且旧备份仍能正确恢复时保持版本；若格式或字段语义发生不兼容变化，升级版本并验证旧版迁移、新版导入导出往返。站点图鉴数据版本单独管理。
- 新增或修改图片时先把原图放入 `media_archive/local-workspace/public/assets`，再用本地归档中的 `pages-images.mjs --write <图片相对路径>` 生成 `public/assets` 下的发布版。大图优先使用 WebP 并保留透明通道和原尺寸。由 PNG 转换的图片使用 `.png.webp` 后缀，发布目录每张图只保留一个版本。部署构建只复制已准备好的图片并校验单张上限 **512 KiB**，超限时构建失败。
- 每次提交前运行 `pnpm build`，递归检查实际 Pages 输出目录 `dist-h5`。正式站通过推送 GitHub 的 `main` 分支触发 Cloudflare Pages 自动部署，核对部署的提交号和线上页面。旧版 Astro 可用 `pnpm build:astro` 单独构建至 `dist`。本项目使用的 Cloudflare Pages 免费套餐每次部署最多 **20,000 个文件**，单个文件最大 **25 MiB**。统计必须覆盖全部构建产物，包括静态页面、图片、字体和数据。资源总容量不能代替文件数量检查。参见 [Cloudflare Pages 限制](https://developers.cloudflare.com/pages/platform/limits/)。
- 如果超过限制，先优化素材或缩小部署目录的范围，再重新构建和检查。不要通过删掉页面实际引用的资源来通过校验。

## 推送前检查

- 每次推送前，核对暂存区和相对目标远端分支的每个待推送提交。使用 `git diff --cached --name-status` 检查暂存文件，使用 `git log --name-status <远端分支>..HEAD` 检查待推送提交中的文件，包括中途加入后又删除的文件。
- 只推送部署所需的源码、依赖清单、配置、构建输入和线上资源，以及仓库规则与忽略配置。Cloudflare 在 GitHub 拉取源码后构建，因此构建必需的输入要保留，即使它们不会直接发布到网站。
- 原始素材归档、本地数据、临时文件、缓存和本地产物等无需部署的文件一律加入 `.gitignore`。若这类文件已被跟踪、暂存或写入待推送的提交，先从待推送内容中移除，再重新检查。`.gitignore` 不会自动忽略已经跟踪的文件。
