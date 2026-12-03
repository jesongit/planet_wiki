import json
import unittest
from pathlib import Path

from derive_weather import weather_routes


class WeatherRoutesTests(unittest.TestCase):
    def test_groups_match_creature_records(self):
        path = Path(__file__).resolve().parents[1] / 'public/data/creatures.json'
        creatures = json.loads(path.read_bytes())
        limited = {c['id']: c for c in creatures if c['weather'] != '任意天气'}
        fields = ('weather', 'season', 'habitat', 'time', 'region')
        groups = weather_routes(creatures)['groups']
        self.assertEqual(len(groups), len({tuple(c[f] for f in fields) for c in limited.values()}))
        self.assertCountEqual([i for group in groups for i in group['creatureIds']], list(limited))
        self.assertTrue(any(group['region'] != '全地区' for group in groups))
        for group in groups:
            self.assertEqual(group['derivedFrom'], [f'creatures.json#id={i}' for i in group['creatureIds']])
            for creature_id in group['creatureIds']:
                self.assertEqual([group[f] for f in fields], [limited[creature_id][f] for f in fields])
