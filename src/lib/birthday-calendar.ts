export const weekdays = ['一', '二', '三', '四', '五', '六', '日'];
export type Birthday = { npcId: number; name: string; avatar?: string | null; month: number; day: number };

// 北京时间自然日。用连续月份表示所选年月，跨年和跨月零点均不受设备时区影响。
export function calendarToday(now: number) {
  const date = new Date(now + 8 * 3600000);
  return { monthId: date.getUTCFullYear() * 12 + date.getUTCMonth(), day: date.getUTCDate() };
}

export function birthdayCalendar(birthdays: Birthday[], now: number, selected?: number) {
  const today = calendarToday(now);
  const monthId = selected ?? today.monthId;
  const year = Math.floor(monthId / 12);
  const month = monthId % 12 + 1;
  const offset = (new Date(Date.UTC(year, month - 1, 1)).getUTCDay() + 6) % 7;
  const length = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const friends = birthdays.filter(b => b.month === month && Number.isInteger(b.day) && b.day >= 1 && b.day <= length)
    .sort((a, b) => a.day - b.day || a.npcId - b.npcId)
    .map(b => ({ ...b, href: `/neighbors/${b.npcId}/`, label: `${month}月${b.day}日 · ${b.name}生日` }));
  const cells = Array.from({ length: Math.ceil((offset + length) / 7) * 7 }, (_, i) => {
    const day = i - offset + 1;
    return { index: i, day: day > 0 && day <= length ? day : null,
      today: today.monthId === monthId && day === today.day, friends: friends.filter(b => b.day === day) };
  });
  return { monthId, year, month, cells, friends };
}
