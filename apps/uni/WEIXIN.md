# 微信小程序域名配置与验收

在仓库根目录执行命令。以下三种命令均只生成本地产物，生成预览码和上传开发版需要单独授权并调用微信官方工具。

| 用途 | 构建命令 | 地址缺失时 |
| --- | --- | --- |
| 本地调试 | `pnpm build:mp-weixin` 或 `pnpm build:mp-weixin --local` | 列出缺失项并警告，应用默认地址为 `https://xbgd.pid.im` |
| 正式真机预览前 | `pnpm build:mp-weixin --preview` | 立即报错，停止构建 |
| 上传候选包前 | `pnpm build:mp-weixin --upload` | 立即报错，停止构建 |

正式流程须使用对应参数。两个正式模式采用相同校验规则。上传时复用已验收的同一候选包，重新构建后须重新验收。若校验失败，不能使用输出目录中残留的旧包。

## 逐项核对微信公众平台的服务器域名

从进程环境或仓库根目录的 `.env` 读取配置，进程环境优先，显式空值视作缺失。三个地址可以相同，也可以独立设置。每项都填 HTTPS 根地址，允许末尾单个 `/`。应用会自行拼接路径，地址中不要写 `/api`、`/data`、`/assets`、账号、查询参数或片段。

| 变量 | 示例 | 微信后台配置 | 真机核对 |
| --- | --- | --- | --- |
| `VITE_API_BASE` | `https://api.example.com` | `request` 合法域名 | 登录及市场接口 |
| `VITE_DATA_BASE` | `https://data.example.com` | `request` 合法域名 | `/data/manifest.json` 和版本数据 |
| `VITE_ASSET_BASE` | `https://img.example.com` | `downloadFile` 合法域名 | 未缓存的远程图片和缩略图下载 |

按目标 AppID 分别检查 `request` 和 `downloadFile` 两份列表。即使三个地址共用一个域名，也要在两份列表中分别核对。开启合法域名校验，关闭开发者工具的跳过校验选项。构建参数只检查本地配置，微信后台授权、证书和实际网络仍需真机核验。原生图片可见时，也要确认 `wx.downloadFile` 成功并能复用本地缓存。

微信明确提示资源域名不在合法列表时，本次小程序会话对该资源域停用文件缓存，图片改用原图地址。修正配置后完全退出并重新启动小程序再测。普通超时、DNS 失败和 HTTP 错误仅影响本次下载，下次请求仍会尝试缓存。

## 独立测试

`node --test scripts/weixin-config.test.mjs scripts/image-cache.test.mjs` 使用模拟环境变量和微信接口替身，无需构建、联网或上传。
