// 仅微信省去这批大占位图。两类套装各保留前三张，其余图标默认内置。
// 按原图标识选择，预制清单重新排序时不会误删其他频道的图片。
const furnitureSets = [
  'fdda0029dc6a149511a96fe7', // 朝芒
  'db6da3fe2fafd6c6c9bdb1f0', // 沐芒
  '3309493f858dee5a0d75740f', // 牧流云
  'be2080c5fa24ff12807d23e1', // 暖家
  '13c56d6ebb305a02b58b5a6e', // 绵朵莉手作玩偶铺
  '57d9845c9557902dcdfa090d', // 小雏菊
  '6622b656d189793e715434c2', // 红伞之森
  '78ca6d4014915308c0b434bb', // 花叶拼布
  'fd040d04f971aeef3295f63f', // 凉草
];
const appearanceSets = [
  19425, 62435, 52708, 93014, 85827, 12846, 48803, 66364, 9820,
];
export const remoteSetCovers = new Set([
  ...furnitureSets.map(hash => `/assets/wiki/optimized/${hash}.webp`),
  ...appearanceSets.map(id => `/assets/standalone/${id}.png`),
]);
