import { SITE_NAME } from "./site.ts";

export const about = {
  title: `关于${SITE_NAME}`,
  intro: `${SITE_NAME}是《星布谷地》的非官方资料站，方便玩家查图鉴、看攻略、记录收集进度。`,
  sources: "图鉴资料整理自游戏客户端，成本和利润按配方与价格计算，市场报价由玩家分享。",
  toolbox: "在 Windows 上查图鉴、看行情、管理每日任务。",
  feedback: "发现错误或有建议？欢迎进群交流。",
} as const;
