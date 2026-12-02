# 星布谷地 Wiki · Petit Planet

《星布谷地》(Petit Planet) 静态攻略资料站，在线访问地址：[https://xbgd.pid.im](https://xbgd.pid.im)

## 内容模块

- **首页工作台**：活动周期时间轴、当季奇季轮播、全站极速检索、国服 / 国际服可用兑换码（点击复制）、攻略资料导航、收集度看板、官方网页活动。
- **图鉴与百科**：生物图鉴、种植花艺、全物图鉴、烹饪菜谱、家具制作、风格套组、友邻档案、星海奇季、成就系统、生活指南。
- **我的手账**：本地收集打卡、心愿单、家具制作材料清单、随手备忘与 JSON 备份导出。

## 本地预览

站点为纯静态架构，直接以 `site/` 作为根目录启动静态服务即可预览：

```bash
python -m http.server 8080 --directory site
```

浏览器访问 `http://127.0.0.1:8080`。

## 部署说明（Cloudflare Pages）

本项目通过 Cloudflare Pages 连接 GitHub 自动部署：

- **Framework preset**：None
- **Build command**：留空
- **Build output directory**：`site`
- **Custom domain**：`xbgd.pid.im`
- 缓存与响应头规则位于 `site/_headers`（图片资源缓存 30 天，HTML 不缓存，JS / CSS / JSON 数据缓存 5 分钟）。
