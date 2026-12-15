export interface SeasonPreview {
  calendar: { season: string; start: string; endExclusive: string }[];
  leaving: Record<string, number[]>;
}

export function remainingSeasonCreatures(preview: SeasonPreview | undefined, now: number, collected: (id: number) => boolean) {
  const current = preview?.calendar.find(row => Date.parse(row.start) <= now && now < Date.parse(row.endExclusive));
  const ids = current && preview?.leaving[current.season];
  if (!ids?.length) return;
  return ids.filter(id => !collected(id)).length;
}
