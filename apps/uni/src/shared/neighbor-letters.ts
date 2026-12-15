// 老站列表没有 letterCount。只用于兼容入口和旧清单，不从姓名或署名猜测寄件人。
const senders = new Set([3, 5, 7, 11, 12, 16, 1005, 1007, 1008, 1009, 1010, 1011, 1013, 1015, 1017, 1018, 1019]);

export function senderId(value?: string | number) {
  const id = Number(value);
  return String(id) === String(value) && senders.has(id) ? id : 0;
}
