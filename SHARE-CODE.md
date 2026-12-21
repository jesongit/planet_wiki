# 手账备份与 UID 短链维护

当前写入 **v6**，读取 **v3、v4、v5、v6**。2026-12-21 更新。协议版本独立于图鉴 `dataVersion`、PWA 缓存和客户端发布版本。先上线兼容新旧客户端的接口，再切换工具箱和小程序。本文记录开发状态，线上版本以部署回执为准。

## 工具箱机器人同步清单

1. 从网站仓库读取本文和 [协议源文件](<src/lib/journal-backup.ts>)。复制源文件到工具箱仓库的 `offline/lib/journal-backup.ts`，核对两个文件的 SHA-256。保留工具箱端适配代码，避免将本机数据库结构直接作为分享格式。
2. 对照下表检查 `scripts/catalog.mjs` 生成的 `limits`、`codexAliases`、家具别名及 `src/backup.ts` 分组映射。新增分组先确认 ID 和可编辑范围。只支持部分 ID 时加入 `mergeOnly`，未支持的分组不声明覆盖。
3. 检查工具箱 `src/BackupPanel.vue`、`src/components/useJournal.ts` 和网站 [备份面板](<apps/uni/src/components/JournalPanel.vue>)、[本机存储](<apps/uni/src/shared/journal.ts>)。备份默认携带当前用户信息和全部图鉴数据，不携带制作清单。更换 UID 时不得沿用旧账号识别信息。
4. 网站运行 `node --test scripts/stage4-journal-market.test.mjs scripts/collection-index.test.mjs`，工具箱运行 `pnpm test` 和 `pnpm build`。核对下方固定向量、旧版迁移、网站全量到工具箱、工具箱部分范围回传、低星合并、焕彩保护、纯名片、取消和存储失败。接口测试使用模拟短链和 KV，勿上传真实资料。
5. 修改数组槽位、字段含义、等级或 ID 语义时，评估是否升版。破坏兼容性时增加版本分支，保留旧向量和旧版读入，更新本文的版本表、示例和测试。提交或发布时分别记录两仓 SHA、服务端可读版本和实测端，避免把本地构建当成上线。

## 版本记录

| 版本 | 压缩数组第 4 项起的字段 | 读入规则 |
| --- | --- | --- |
| v3 | `wishlist, craftBag` | 只恢复图鉴，忽略历史心愿单和旧清单 |
| v4 | `wishlist, craftBag, creatureStars` | 增加生物 1–3 星，忽略旧清单 |
| v5 | `creatureStars, cookingStars` | 增加料理 1–4 星，生物仍限 1–3 星，曾按三星分享的焕彩无法反推 |
| v6 | `creatureStars, cookingStars, scope, profile, craftBag, mergeOnly` | 生物 4 表示焕彩，支持限定覆盖和部分合并。新备份写入用户信息，不写入制作清单 |

所有版本的前三项均为版本号、图鉴数据版本字符串或 `null`、分组数组。已下线的 `codes` 忽略。旧档按实际出现的分组推导范围，不根据星级表猜测。拒绝未知协议版本和损坏的数据，不回写原备份。

## v6 JSON 示例

下列数据仅用于协议测试。ID 使用字符串，`uid` 保留前导零。

```json
{
  "version": 6,
  "scope": ["creatures", "cooking", "flowers"],
  "collected": {"creatures": ["1", "3"], "cooking": ["9"], "flowers": ["10"]},
  "creatureStars": {"1": 4, "3": 2},
  "cookingStars": {"9": 4},
  "profile": {"nick": "云朵", "starCode": "DEMO_A-1", "uid": "000123"},
  "craftBag": {"1001": 2},
  "mergeOnly": ["flowers"]
}
```

- `scope` 列出来源管理的分组，覆盖时范围内缺失或空数组表示清空该组，范围外保持原样。发送端始终写出范围。JSON 读取兼容缺省范围，按 `collected` 的键推导。`mergeOnly` 可省略，必须是范围的无重复子集。纯资料分享使用空范围和空图鉴。工具箱在没有任何匹配标记时不清空本机。
- `collected` 每组为不重复的字符串数组。以此判断是否收集。已收集但无星级或星级为 0 按一星处理，未收集不计星。星级表使用十进制正整数 ID。合并取并集和最高等级。覆盖可降低普通星级，保留本机已点亮的焕彩。网页本机存三星加独立焕彩标记，分享时还原为 4，积分仍按三星计算。
- `profile` 仅在旧档或本地文件中可省略。只允许 `nick`、`starCode`、`uid` 三个字符串同时出现。昵称和星空码可为空，昵称最多 16 个 Unicode 码点且无 ASCII 控制字符。星空码非空时匹配 `^[A-Za-z0-9_-]{1,32}$`，UID 匹配 `^[0-9]{1,20}$`。**UID 是公开标识，知道 UID 的人可读取和更新备份**，上传前需确认。压缩不提供加密。凭证、会话、历史报价、识别记录、偏好设置和其他个人记录均不随备份上传。
- `craftBag` 可省略，键为家具数字 ID，值为正安全整数，表示计划制作件数。新备份和新分享码不写入该字段。旧备份仍可读取，兼容客户端在显式恢复时按旧规则处理，缺省时保持本机清单。工具箱忽略该字段。

## 图鉴范围与 ID

网站和小程序支持 19 组。工具箱导出前 8 组，后 3 个植物与采集分组始终仅合并。表中单独列出的 `codex` 只在读取时映射为本机条目。

| 共享键 | 内容及 ID | 工具箱 |
| --- | --- | --- |
| `creatures` | 生物 ID | `creatures`，1–4 星 |
| `cooking` | 菜谱 ID | `cooking`，1–4 星 |
| `furniture` | 家具 ID | `furniture`，处理家具别名 |
| `appearance` | 外观 ID | `appearance` |
| `achievement-tiers` | `成就ID-档位`，达成第 3 档同时写第 1、2、3 档 | `achievements`，读取有效最高档 |
| `crop-variants` | 变体 `plantId` | `crops`，仅合并 |
| `flowers` | 花株 `plantId` | `flowers`，仅合并 |
| `gathering` | 采集物 `id` | `other`，仅合并 |
| `codex` | 拾光收藏，果实 `fruitId`、花材 `materialId`、采集物 `id` | 仅导入可映射的别名 |
| `affinity`、`design-cards`、`actions`、`titles` | 亲密度任务、创想卡、动作、称号 | 跳过 |
| `gift-boxes`、`planet-decorations`、`avatars` | 礼包、星球装饰、头像 | 跳过 |
| `building-blueprints`、`ground-designs`、`items` | 建筑图纸、路面与印花、其他商品与奖励 | 跳过 |

v6 新增合法分组时，旧接收端跳过未知组。已识别组内的错误类型、重复 ID、越界星级或越权范围会导致整份校验失败。工具箱仅接受本机可编辑 ID，无法识别的条目不写入。

## 固定测试向量与接口

上述示例经 `compactBackup` 得到以下 9 项。可选槽位缺省用 `null`，不要移动下标。

```json
[6,null,[["creatures","BC"],["cooking","J"],["flowers","K"]],{"1":4,"3":2},{"9":4},["creatures","cooking","flowers"],{"nick":"云朵","starCode":"DEMO_A-1","uid":"000123"},{"1001":2},["flowers"]]
```

数值 ID 按升序对前一项做差，起点为 0。每个字符低 5 位存差值，低位先写，第 6 位表示后续还有数据，字母表为 `ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_`。非标准数字字符串保存在 `[数字串, 其他ID, ...]`。数组转 UTF-8 JSON，使用带 zlib 头和校验和的 deflate，再转无填充 base64url，前缀 `z`。不同压缩器的结果允许不同，比较解码内容。以下向量可直接离线解码。

```text
zeJxVjkEKwjAURO8y6y8kbRHMTqsbRTxACFLSKKUhgbTBRekh3HsNN55HPIekIMXlwMx7I5fkorUkJXQwVR-D6UDYlFAkob1vG3cFYT_li_U3E1LhAKVoAIcoCDlENtKAFUQx0j9pRvzGaeca3ULg_bp_Hk8Qur4Kpa8NBLa74-m8XnAQYlNDgDHGsxxJwBnjk2u-otQXPuA8Xg
```

- 直接链接仍形如 `https://xbgd.pid.im?import=z…`。超长链接使用 `?import=z#…`，读取时拼回 `z`。短链使用 `https://s.pid.im/xbgd/<uid>`。校验来源、根路径和用户信息。解压上限 16 MiB，压缩字节上限再加 128 KiB。小程序使用 [fflate 适配器](<apps/uni/src/shared/journal-backup-codec.ts>)。
- [UID 备份接口](<functions/api/journal-backup/index.ts>) 的 `POST /api/journal-backup` 请求体为原始 `z…` 文本。返回的 `code` 必须与提交的 UID 字符串完全一致，`link` 为 `https://s.pid.im/xbgd/<uid>`。更新时按 `scope` 替换，保留未涉及的组、焕彩、旧清单，按 `mergeOnly` 合并。纯名片使用空范围。并发冲突返回 409，应先重新读取确认。云端单条压缩串最多 1,990,000 个 ASCII 字符，超过容量拒绝写入，文件解压上限不变。
- `GET /api/journal-backup?uid=<uid>` 从 D1 读取最新 `{"token":"z…"}`，客户端解码后再次校验名片 UID。短链服务 `POST /api/links` 使用 `{url, group:"xbgd", code:uid}`，目标是固定的 `?import=@…` 链接，重复上传复用同一地址。核对响应的分组、短码和目标后才更新 D1，避免短链重复创建冲突或读到过期跳转。引用从最近一次上传起有效 30 天，两条接口均支持 `?ref=…` 读取。复用现有 `journal_share_v1` 和 `journal_rate_limit_v1`，无需新表。
- [旧接口](<functions/api/journal-share/index.ts>) 仅供已发布客户端和旧链接。`POST /api/journal-share` 生成默认分组六位随机码，`GET /api/journal-share?code=…` 仍按默认分组读取，旧码即使全为数字也不会读写同名 UID。可先打开旧链接预览、确认导入，再核对名片后上传 UID 备份。不要把生产短链、完整链接或名片写入日志、测试样本和版本记录。
- 市场与手账分开。插件只使用市场专用密钥同步当期行情，不上传手账。工具箱使用 `GET /api/market/consignments?view=all` 获取全部公开寄售，旧默认视图仍最多 200 条。三频道手动刷新可传 `fresh=1`，同一边缘节点短时间重复请求可复用刚更新的结果。
