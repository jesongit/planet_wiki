import { birthdayOnTimeline, currentCalendarMonth, timelineDate, timelineRange, timelineRatio } from "@/lib/timeline-calendar";

const board = document.querySelector<HTMLElement>("[data-timeline-board]");
if (board) {
  const rows = board.querySelector<HTMLElement>("[data-timeline-rows]")!;
  const badge = board.querySelector<HTMLElement>("[data-timeline-today-badge]")!;
  const line = board.querySelector<HTMLElement>("[data-timeline-today-line]")!;
  const empty = board.querySelector<HTMLElement>("[data-birthdays-empty]")!;
  const ticks = board.querySelectorAll<HTMLElement>("[data-timeline-tick]");
  const tracks = Array.from(board.querySelectorAll<HTMLElement>("[data-timeline-activity]"), (row) => ({
    bar: row.querySelector<HTMLElement>("[data-timeline-activity-bar]")!,
    startMs: Number(row.dataset.startMs),
    endMs: Number(row.dataset.endMs),
  }));
  const birthdays = Array.from(board.querySelectorAll<HTMLElement>("[data-birthday-month]"), (node) => ({
    node,
    month: Number(node.dataset.birthdayMonth),
    day: Number(node.dataset.birthdayDay),
    label: node.querySelector<HTMLElement>("[data-birthday-label]")!,
    marker: node.querySelector<HTMLElement>("[data-birthday-marker]"),
  }));
  let timer: ReturnType<typeof setTimeout>;

  function updateCalendar() {
    clearTimeout(timer);
    const now = Date.now();
    const month = currentCalendarMonth(now);
    const range = timelineRange(month, tracks);
    const pct = (ms: number) => timelineRatio(ms, range) * 100;

    for (const axisTick of ticks) {
      axisTick.textContent = timelineDate(range.startMs + (range.endMs - range.startMs) * Number(axisTick.dataset.timelineTick));
    }
    for (const { bar, startMs, endMs } of tracks) {
      bar.style.left = `${pct(startMs)}%`;
      bar.style.width = `${pct(endMs) - pct(startMs)}%`;
    }
    let anyBirthdays = false;
    for (const birthday of birthdays) {
      const { node, label, marker } = birthday;
      const occurrence = birthdayOnTimeline(birthday, month, now);
      node.hidden = !occurrence;
      if (!occurrence) continue;
      anyBirthdays = true;
      node.dataset.birthdayStatus = occurrence.status;
      label.textContent = occurrence.label;
      if (marker) {
        const position = pct(occurrence.startMs);
        marker.style.left = `${position}%`;
        marker.classList.toggle("is-label-left", position > 50);
      }
    }
    empty.hidden = anyBirthdays;
    const ratio = timelineRatio(now, range);
    badge.textContent = `今天 · ${timelineDate(now)}`;
    badge.style.left = `${ratio * 100}%`;
    badge.hidden = false;
    rows.style.setProperty("--today-ratio", String(ratio));
    line.hidden = false;

    timer = setTimeout(updateCalendar, month.nextDayMs - now);
  }

  updateCalendar();
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) updateCalendar();
  });
}
