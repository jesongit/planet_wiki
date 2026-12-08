const dayMs = 86_400_000;
const shanghaiDate = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Shanghai", year: "numeric", month: "2-digit", day: "2-digit",
});

type TimeRange = { startMs: number; endMs: number };
type DateOfBirth = { month: number; day: number };

const twoDigits = (value: number) => String(value).padStart(2, "0");
const midnight = (year: number, month: number, day: number) =>
  Date.parse(`${year}-${twoDigits(month)}-${twoDigits(day)}T00:00:00+08:00`);

export function timelineDate(ms: number) {
  return shanghaiDate.format(ms).slice(5).replace("-", ".");
}

export function currentCalendarMonth(now: number) {
  const [year, month, day] = shanghaiDate.format(now).split("-").map(Number);
  return {
    year,
    month,
    startMs: midnight(year, month, 1),
    endMs: month === 12 ? midnight(year + 1, 1, 1) : midnight(year, month + 1, 1),
    nextDayMs: midnight(year, month, day) + dayMs,
  };
}

export function birthdayOnTimeline(birthday: DateOfBirth, month: ReturnType<typeof currentCalendarMonth>, now: number) {
  if (birthday.month !== month.month) return undefined;
  const startMs = midnight(month.year, birthday.month, birthday.day);
  if (!Number.isFinite(startMs) || startMs >= month.endMs) return undefined;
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
