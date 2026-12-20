import type { Flower } from './gardening';

export function flowerSources(flower: Flower) {
  return [...new Set(flower.source?.split(/[；;]/).map(s => s.trim()
    .replace(/^铲子挖取获得$/, '挖取').replace(/获得$/, '')).filter(Boolean))];
}
