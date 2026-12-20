import { islandResourceGroups, type IslandResources } from './starsea-travel.ts';

export function mapSpecialties(points: readonly { id: number }[], resources: (id: number) => IslandResources | undefined) {
  const groups = islandResourceGroups.flatMap(([key, label]) => {
    const byItem = new Map<string, { key: string; name: string; icon?: string; tier?: string; specialty?: string; islandIds: number[] }>();
    for (const { id } of points) {
      for (const item of resources(id)?.[key] ?? []) {
        if (item.referenceOnly) continue;
        const itemKey = `${key}-${item.id ?? item.name}`;
        let entry = byItem.get(itemKey);
        if (!entry) {
          entry = { key: itemKey, name: item.name, icon: item.icon, tier: item.tier, specialty: item.specialty, islandIds: [] };
          byItem.set(itemKey, entry);
        }
        if (item.specialty) entry.specialty = item.specialty;
        if (!entry.islandIds.includes(id)) entry.islandIds.push(id);
      }
    }
    return byItem.size ? [{ key, label, items: [...byItem.values()] }] : [];
  });
  const featured = groups.flatMap(group => group.items.filter(item => item.specialty));
  return featured.length ? [{ key: 'specialties', label: '本星域特产', items: featured }, ...groups] : groups;
}
