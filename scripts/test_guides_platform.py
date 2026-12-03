import sqlite3
import unittest
from pathlib import Path

from build_data import guide_platform_text
from client_data import ClientSources, field
from guide_notes import guide_notes


class GuideTests(unittest.TestCase):
    def test_platform_rows_match_audited_steps(self):
        root = Path(__file__).resolve().parents[1] / 'data_src'
        modes = {field(row, 1): field(row, 15) for row in ClientSources.jsonl(root / 'raw/ed-725.jsonl.gz')}
        db = sqlite3.connect(root / '专题查询.sqlite')
        self.addCleanup(db.close)
        samples = [
            (71, 77, '在装修模式中，滑动左摇杆可移动镜头，滑动屏幕可旋转镜头。'),
            (201, 379, '在星空街市中，打开聊天框。'),
            (245, 246, '部分海岸生物非常警觉，需要潜行靠近。'),
        ]
        for pc, touch, first_line in samples:
            with self.subTest(guide=pc):
                self.assertEqual((modes[pc], modes[touch]), (1, 2))
                bodies = dict(db.execute('SELECT 指南编号, 正文 FROM topics_生活指南问答 WHERE 指南编号 IN (?, ?)', (pc, touch)))
                page = guide_platform_text({'pc': bodies[pc], 'touch': bodies[touch]})
                self.assertEqual(page['touch'].splitlines()[0], first_line)
                self.assertNotEqual(page['pc'], page['touch'])

    def test_single_shared_row_renders_both_layouts(self):
        page = guide_platform_text({'pc': '[LAYOUT_TOUCH#滑动][LAYOUT_KEYMOUSE#点击]屏幕'})
        self.assertEqual(page, {'pc': '点击屏幕', 'touch': '滑动屏幕'})

    def test_note_quotes_keep_their_own_offsets(self):
        notes = {note['id']: note for note in guide_notes()}
        for id, field_name, keys in [('M05', 'conflicts', {974519623, 144078792}),
                                     ('V01', 'quotes', {3919346760, 893776600, 3000967540})]:
            note = notes[id]
            self.assertEqual({quote['key'] for quote in note[field_name]}, keys)
            for quote in note[field_name]:
                ref = next(ref for ref in note['sources'] if ref['package'] == 'ed.obb' and ref['key'] == quote['key'])
                self.assertEqual((quote['rowOffset'], quote['payloadOffset']), (ref['rowOffset'], ref['payloadOffset']))
