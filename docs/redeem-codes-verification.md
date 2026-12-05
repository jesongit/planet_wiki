# 星布谷地公测兑换码核查

核查日期为 2026-12-05，表中时间统一使用北京时间（UTC+8）。共核查 24 串码，包含用户提供的 13 串、仓库原有的国际服前瞻码及另查到的 10 串。奖励采用项目用语。本次核查依据公开公告、活动页和公开兑换记录，未登录游戏逐码兑换。

## 国服

| 兑换码 | 奖励 | 生效 | 截止或领取条件 | 证据 |
| --- | --- | --- | --- | --- |
| `XBGD1204` | 奇物海哨 ×10 | 2026-12-04 09:00 公测开放 | **2027-01-03 10:00 前** | [国服官网][cn-official] |
| `XBGD1204CC` | 暖心小礼，碎钱 ×100、石英 ×1、碎石 ×10 | 公测开放后 | 码串的公开说明未写明截止。4399 同奖励「初遇礼包」列至 2027-01-03，发号页隐藏码串，无法确认两者相同 | [开服攻略][3h3] · [公测兑换码图][tap-launch] · [4399 初遇礼包][4399-first] |
| `XBGD666` | 碎钱 ×50、碎木 ×3 | 2026-12-04 已见公测清单 | 开服攻略与玩家清单均未给截止 | [开服攻略][3h3] · [玩家清单][douban] |
| `XBGDYYDS` | 碎钱 ×50、碎石 ×3 | 2026-12-04 已见公测清单 | 4399 同奖励「建造礼包」列至 2026-12-31，发号页隐藏码串，无法确认两者相同 | [开服攻略][3h3] · [玩家清单][douban] · [4399 建造礼包][4399-build] |
| `XBGDmysGZ` | 米游社专属头像（实机邮件核对） | 2026-12-04 已见玩家清单 | 公开清单无截止或渠道限制说明 | 用户实机邮件 2026-12-05 · [TapTap 社区相关推荐][tap-community] · [玩家清单][douban] |
| `XBGDbzYY` | B 站专属头像 | 公测开放后 | 项目原记长期有效。公开兑换码图没有截止时间，另有社区帖称四平台头像限量 | [公测兑换码图][tap-launch] · [社区限量提示][sina] |
| `XBGDtapHP` | TapTap 专属头像 | 公测开放后 | 同上。TapTap 签到活动另发礼包码，其期限只适用于签到礼包 | [公测兑换码图][tap-launch] · [社区限量提示][sina] · [TapTap 签到活动][tap-sign] |
| `XBGDhykbFX` | 好游快爆专属头像 | 公测开放后 | 项目原记长期有效。公开兑换码图没有截止时间，另有社区帖称四平台头像限量 | [公测兑换码图][tap-launch] · [社区限量提示][sina] |
| `XBGD4399ICON` | 4399 游戏盒专属头像 ×1 | 公测开放后 | 4399 发号页列至 2030-12-31，标注仅 4399 游戏盒、礼包可能提前失效。该页隐藏码串，期限及限制按该发号页记录 | [公测兑换码图][tap-launch] · [4399 头像礼包][4399-icon] |
| `XBGDwbTT` | 微博专属头像（实机邮件核对） | 2026-12-04 已见玩家清单 | 公开清单无截止 | 用户实机邮件 2026-12-05 · [微博公测话题][weibo] · [玩家清单][douban] |
| `HANVT5WDAL86` | 碎钱 ×300、足迹 ×200 | 2026-12-05 TapTap 清单记录 | TapTap 清单帖未说明截止 | [TapTap 清单帖][tap-all] · 用户提供 2026-12-05 |
| `XBGDdyHAO` | 抖音专属头像 | 2026-12-05 用户提供 | 公开清单暂未见此码，无截止说明 | 用户提供 2026-12-05 |
| `MWDX1204` | 小海哨 ×1、露芽 ×60 | 2026-12-04 开服 PV 发布 | PV 文案转载给出奖励，未给截止 | [开服 PV 文案转载][pv-cn] · [开服报道][pv-report] |
| `XBGDKLxhs` | 小红书专属头像（实机邮件核对） | 公测话题已见码串 | 公开清单无截止；社区称小红书头像需发笔记领取，领取方式未与此码绑定验证 | 用户实机邮件 2026-12-05 · [微博公测话题][weibo] · [TapTap 社区相关推荐][tap-community] |

`HANVT5WDAL86` 由用户提供，现已计入上表并写入 `public/data/events.json` 的国服兑换码（`validityType` 为 `unmarked`，起止时间留空）。区服与奖励依据 [TapTap 清单帖][tap-all]：区服列于国服段，奖励为碎钱 ×300、足迹 ×200，该帖未说明截止时间，也未见是否属于通用码的说明。 [项目兑换码记录](../public/data/events.json#L125)

前瞻码的 2027-01-03 10:00 在官网只对应 `XBGD1204`。部分媒体将同一时间套给开服动态码和四个平台头像码，页面没有提供逐码依据。项目原有的「官方标注长期有效」也缺少可追溯的原公告，现有证据能确认四款头像对应的码串，无法确认兑换资格或剩余名额。 [国服官网][cn-official] · [公测兑换码图][tap-launch] · [使用同一截止时间的报道][pinle] · [项目兑换码记录](../public/data/events.json#L88)

### 渠道领取入口

- TapTap 签到活动各档单独发码。活动到 2026-12-31 23:59:59，礼包码有效至 2027-01-01 00:00。活动页提供领取入口。 [TapTap 签到活动][tap-sign]
- 4399「新人礼包」经游戏盒扫码领取，页面标注全渠道通用，奖励为碎钱 ×50、珊瑚枝 ×5，截止 2027-03-31，未公开码串。 [4399 新人礼包][4399-new]

## 国际服

| 兑换码 | 奖励 | 生效 | 截止（UTC+8） | 证据 |
| --- | --- | --- | --- | --- |
| `PTPL1204` | 奇物海哨 ×10 | 2026-12-04 09:00 公测开放 | **2027-01-03 10:00 前** | [国际服官网][intl-official] |
| `CUPTPL1204` | 碎钱 ×100、碎石 ×10、石英 ×1 | 公测开放后 | **2027-02-24 23:59** | [官方 X 原帖][x-countdown] · [原帖镜像][x-mirror] |
| `EB6BZW2FK4YV` | 小海哨 ×1、露芽 ×60 | 开服前直播公布，公测开放后可兑 | **2027-02-24 23:59** | [发行方新闻稿][jp-pr] · [官方直播回放][jp-live] · [奖励与兑换记录][outputlag] |
| `PTPL1204MUFFIN` | 碎钱 ×100、碎木 ×10 | 2026-12-04 有实测记录 | 日文实测攻略列 **2027-02-24 23:59**，其他实测报道未列日期 | [日文实测][jp-tested] · [奖励与兑换记录][outputlag] |
| `PTPL1204smurfs` | 碎钱 ×100、热木 ×10 | 2026-12-04 有实测记录 | 日文实测攻略只列 **2027-02-24**，未列时分或时区，其他报道未列日期 | [日文实测][jp-tested] · [奖励与兑换记录][outputlag] · [兑换链接清单][renews] |
| `PTPL1204CHIITAN` | 碎钱 ×100、石英 ×2 | 2026-12-04 有实测记录 | 两份实测攻略均未列出截止 | [日文实测][jp-tested] · [奖励与兑换记录][outputlag] |
| `PTPL1204LIFESIM` | 碎钱 ×100、碎木 ×10、碎石 ×8 | 2026-12-04 有实测记录 | 实测报道未列截止 | [奖励与兑换记录][outputlag] · [繁中攻略][ldplayer] |
| `PTPL1204COZY` | 露芽 ×60 | 公测期间有实测记录 | 实测报道未列截止 | [奖励与兑换记录][outputlag] · [繁中攻略][ldplayer] |
| `PTPL1204LOOPY` | 碎钱 ×100、铁矿石 ×2 | 2026-12-04 有日文实测记录 | 日文实测攻略标为「期限未発表」 | [日文实测][jp-tested] · [兑换链接清单][renews] |

- `CUPTPL1204` 官方帖同时列出抽奖截止 2026-12-15 23:59 和兑换截止 2027-02-24 23:59。发行方把 `EB6BZW2FK4YV` 的期限写成日本时间 2 月 24 日 24:59，即日本时间 2 月 25 日 00:59，换算为北京时间 2 月 24 日 23:59。 [官方倒计时帖][x-mirror] · [发行方新闻稿][jp-pr]
- 前一版国际服直播码一度显示为占位符，完整码是 `EB6BZW2FK4YV`。蓝精灵码在繁中清单的兑换链接里写作 `PTPL1204smurfs`，两份实测清单写作 `PTPL1204SMURFS`。保留两个拼写记录，同一奖励只计一条。项目把 `Flamewood` 译为「热木」。 [兑换链接清单][renews] · [日文实测][jp-tested] · [奖励与兑换记录][outputlag] · [项目材料表](../public/data/materials.json)

## 兑换说明

游戏内进入「设置」→「账号」→「兑换码」，兑换后到飞件箱领取。两服官网均说明前瞻码奖励飞件有效期为 30 天。这个期限从奖励发到飞件箱后计算，码本身的兑换截止时间见上表。 [国服官网][cn-official] · [国际服官网][intl-official]

## 项目字段参考

- `id` 和 `code` 使用完整码串，保留来源中的大小写。`region` 沿用 `国服` 或 `国际服`。区服未确定的码可先保留在核查文档。
- `startTime` 在已确认随公测开放时可写 `2026-12-04T09:00:00+08:00`。只有报道日期的条目，`startLabel` 可写「2026-12-04 公开记录」，实际起始时刻留空。
- 有逐码官方时刻时，`endTime` 用带 `+08:00` 的 ISO 时间，`validityType` 用 `limited`。只有日期、资料互相冲突或缺少逐码出处时，`endTime` 留空，`validityType` 用 `unmarked`，在 `endLabel` 或 `note` 里保留对应证据。飞件保存时间单独记在兑换说明。 [项目兑换码记录](../public/data/events.json#L88)

[cn-official]: https://planet.mihoyo.com/?utm_source=share&utm_medium=bbs&utm_campaign=app&shareCode=2KU0WIMN
[3h3]: https://www.3h3.com/news/252852.html
[tap-launch]: https://www.taptap.cn/moment/877845799952714570
[tap-community]: https://www.taptap.cn/moment/877927393354845330
[tap-all]: https://www.taptap.cn/moment/878096488272494872
[4399-first]: https://fahao.4399.cn/libao/158533.html
[4399-build]: https://fahao.4399.cn/libao/158534.html
[4399-icon]: https://fahao.4399.cn/libao/158363.html
[4399-new]: https://fahao.4399.cn/libao/158415.html
[tap-sign]: https://www.taptap.cn/events/game-sign/cbrhhiz8?share_id=e45f66f4dcbb&utm_medium=share&utm_source=copylink
[douban]: https://www.douban.com/group/topic/507694701/
[sina]: https://www.sina.cn/news/detail/5371792858288630.html
[weibo]: https://m.weibo.cn/search?containerid=231522type%3D1%26t%3D10%26q%3D%23%E6%98%9F%E5%B8%83%E8%B0%B7%E5%9C%B0%E6%AD%A3%E5%BC%8F%E4%B8%8A%E7%BA%BF%23&extparam=%23%E6%98%9F%E5%B8%83%E8%B0%B7%E5%9C%B0%E6%AD%A3%E5%BC%8F%E4%B8%8A%E7%BA%BF%23&luicode=10000011&lfid=231522type%3D1%26t%3D10%26q%3D%23%E7%BB%9D%E5%8C%BA%E9%9B%B6%23&featurecode=20000320&launchid=10000360-QQ_liulanqi_resou
[pv-cn]: https://www.onlinedown.net/article/10049819.htm
[pv-report]: https://post.smzdm.com/p/ak8o4ee4/
[pinle]: https://www.pinlekeji.com/news/2026-12-04-1-petit-planet-launch-day-global-live.html
[intl-official]: https://planet.hoyoverse.com/zh-tw/?utm_source=share&utm_medium=link&utm_campaign=web&c=campaign&af_adset=eventpage&af_ad=hyg_ww_launchaplanet_campaign_Pre-OB_1101&pid=campaign_eventpage&shareCode=6IJX86NN
[x-countdown]: https://x.com/PetitPlanetGame/status/2126504562337173864
[x-mirror]: https://api.fxtwitter.com/PetitPlanetGame/status/2126504562337173864
[jp-pr]: https://prtimes.jp/main/html/rd/p/000000475.000096124.html
[jp-live]: https://youtube.com/live/0mBUSq_URXw
[jp-tested]: https://www.shangrila69.com/petit-planet-review/
[outputlag]: https://outputlag.com/codes/petit-planet/
[ldplayer]: https://www.ldplayer.tw/blog/petit-planet-code.html
[renews]: https://re-news.tw/gbyhn/78301
