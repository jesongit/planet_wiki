const dayMs = 86_400_000;
// 游戏日历按北京时间计算，避免依赖客户端时区和 Intl 的地区日期格式。
const shanghaiDate = (ms: number) => new Date(ms + 8 * 3_600_000).toISOString().slice(0, 10);

type TimeRange = { startMs: number; endMs: number };
type DateOfBirth = { month: number; day: number };

const twoDigits = (value: number) => String(value).padStart(2, "0");
const midnight = (year: number, month: number, day: number) =>
  Date.parse(`${year}-${twoDigits(month)}-${twoDigits(day)}T00:00:00+08:00`);

export function timelineDate(ms: number) {
  return shanghaiDate(ms).slice(5).replace("-", ".");
}

export function currentCalendarMonth(now: number) {
  const [year, month, day] = shanghaiDate(now).split("-").map(Number);
  return {
    year,
    month,
    startMs: midnight(year, month, 1),
    endMs: month === 12 ? midnight(year + 1, 1, 1) : midnight(year, month + 1, 1),
    nextDayMs: midnight(year, month, day) + dayMs,
  };
}

function birthdayStart(year: number, { month, day }: DateOfBirth) {
  if (!Number.isInteger(month) || month < 1 || month > 12 || !Number.isInteger(day) || day < 1 || day > 31) return;
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCDate() === day) return date.getTime() - 8 * 3_600_000;
}

// 本月尚有生日时沿用日程轴。2 月 29 日只在闰年提醒，跨世纪最长间隔 8 年。
export function nextMonthBirthdays<T extends DateOfBirth>(birthdays: T[], now: number) {
  const { year, endMs, nextDayMs } = currentCalendarMonth(now);
  const today = nextDayMs - dayMs;
  const next: T[] = [];
  let first = Infinity;
  for (let y = year; y <= year + 8 && !next.length; y++) {
    for (const birthday of birthdays) {
      const start = birthdayStart(y, birthday);
      if (start === undefined || start < today || start > first) continue;
      if (start < endMs) return;
      if (start < first) next.length = 0;
      first = start;
      next.push(birthday);
    }
  }
  if (next.length) return { next, startMs: first, days: (first - today) / dayMs };
}

export function birthdayOnTimeline(birthday: DateOfBirth, month: ReturnType<typeof currentCalendarMonth>, now: number) {
  if (birthday.month !== month.month) return undefined;
  const startMs = birthdayStart(month.year, birthday);
  if (startMs === undefined) return undefined;
  if (now < startMs) return { startMs, status: "upcoming", label: "未到" } as const;
  if (now >= startMs + dayMs) return { startMs, status: "ended", label: "已过期" } as const;
  return { startMs, status: "active", label: "进行中" } as const;
}

export function timelineRange(month: TimeRange, tracks: TimeRange[]) {
  return {
    startMs: Math.min(month.startMs, ...tracks.map(({ startMs }) => startMs)) - 2 * dayMs,
    endMs: Math.max(month.endMs, ...tracks.map(({ endMs }) => endMs)) + 2 * dayMs,
  };
}

export function timelineRatio(ms: number, range: TimeRange) {
  return (ms - range.startMs) / (range.endMs - range.startMs);
}
