import contextlib
import io
import unittest
from unittest.mock import patch

import build_data


class GardeningDetailsTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.outputs = {}
        with patch.object(build_data, 'write_json', cls.outputs.__setitem__), \
                patch('metadata_version.write_manifest'), contextlib.redirect_stdout(io.StringIO()):
            build_data.main()
        cls.garden = cls.outputs['gardening.json']

    def test_fertilizers(self):
        fertilizers = self.garden['fertilizers']
        self.assertEqual([(f['itemId'], f['scoreRow'], f['scoreValue'], f['slot232F2']) for f in fertilizers],
                         [(20080, 21, 60, 5000), (20081, 20, 100, 2500), (20082, 24, 1000, 2500)])
        for fertilizer in fertilizers:
            self.assertEqual(len(fertilizer['conflicts']), 2)
            for pair in fertilizer['conflicts']:
                for quote in (pair['a'], pair['b']):
                    self.assertTrue(quote['text'] and quote['offset'])
                    self.assertEqual(quote['confidence'], '冲突')

    def test_crop_rows(self):
        crops = self.garden['crops']
        for key, total in (('yieldTiers', 63), ('pestTiers', 17), ('qualityTiers', 121)):
            self.assertEqual(sum(len(c[key]) for c in crops), total)
        wheat = next(c for c in crops if c['seedId'] == 30212)
        self.assertEqual(next(r['values'] for r in wheat['yieldTiers'] if r['tier'] == 110), [65, 20, 5])
        for key, total in (('conditionRows', 24), ('unnamedRows', 5)):
            self.assertEqual(len({r['evidence'][0]['offset'] for c in crops for r in c[key]}), total)
            self.assertTrue(all(len(c[key]) == total for c in crops))
        self.assertIn(22, {r['id'] for r in wheat['conditionRows']})

    def test_flowers_and_templates(self):
        flowers = self.garden['flowers']
        self.assertEqual(sum(f.get('hybridTag') == 1728257200 for f in flowers), 51)
        notes = [f for f in flowers if f.get('harvestNote')]
        self.assertEqual({f['plantId'] for f in notes}, {50146, 50148})
        for f in notes:
            self.assertFalse(f['source'] or f['budId'] or f['icon'])
            self.assertEqual(f['harvestNote'], f['harvestNoteEvidence'][0]['text'])
        self.assertEqual([f['plantId'] for f in flowers if f.get('taskNote')], [50148])
        tiers = self.garden['wateringTiers']
        self.assertEqual((tiers['visitors'], tiers['neighbors'], tiers['visitorDisplayDenominator']),
                         ([1000, 2500, 3500, 4500], [1500, 2500, 3500, 5000], 4))
        self.assertEqual(sum(bool(r.get('template')) for r in self.garden['sourceTexts']), 2)

    def test_achievement_and_card_provenance(self):
        achievements = self.outputs['achievements.json']
        self.assertEqual([(a['id'], a['major']) for a in achievements if not a['categoryKnown']],
                         [(316, '分类待核')])
        items = self.outputs['furniture.json']['items']
        from_card = [i for i in items if i.get('nameFromCard')]
        self.assertEqual([i['id'] for i in from_card], [1502])
        self.assertEqual(from_card[0]['clientEvidence']['nameFromCard']['fields'], [1])
        missing = [i for i in items if i.get('cardId') and not i['cardSource']]
        self.assertEqual(len(missing), 30)
        self.assertTrue(all(i['status'] == '未核实' for i in missing))
