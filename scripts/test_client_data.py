"""Behavioral coverage for native client projections, independent of game files."""
import copy
import csv
import gzip
import json
from pathlib import Path
import tempfile
import unittest
from collections import Counter

from client_data import ClientSources, apply_client_data, evidence, matching_assignment, symbolic_key
from build_data import clean_rich_text


def raw(iid, fields=None, texts=None, localized=None, offset=100):
    return dict(i=0, offset=offset, fields={'0': iid, **(fields or {})}, text=texts or {}, localization=localized or {})


def loc(key, zh, en='English'):
    return dict(key=key, offset=9000 + key, zh=zh, en=en)


class ClientDataTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name) / 'data_src'
        self.assets = Path(self.temp.name) / 'public/assets/wiki/client'
        (self.root / 'raw').mkdir(parents=True)
        self.assets.mkdir(parents=True)
        self.out = {'furniture.json': {'items': [], 'sets': []},
                    'appearance.json': {'items': [], 'sets': []},
                    'creatures.json': [], 'gardening.json': dict(crops=[], flowers=[], chains=[], tips=[], gathering=[]),
                    'neighbors.json': [], 'world.json': dict(islands=[], activities=[], tvShopping=[], season=None),
                    'guides.json': [], 'cooking.json': [], 'recipe-ingredients.json': {}, 'materials.json': {},
                    'achievements.json': [], 'meta.json': dict(revision='future-client-42', counts={})}

    def rows(self, slot, rows):
        path = self.root / f'raw/ed-{slot}.jsonl.gz'
        with gzip.open(path, 'wt', encoding='utf8') as stream:
            for row in rows:
                stream.write(json.dumps(row, ensure_ascii=False) + '\n')

    def csv(self, name, rows):
        path = self.root / name
        path.parent.mkdir(parents=True, exist_ok=True)
        with path.open('w', encoding='utf-8-sig', newline='') as stream:
            writer = csv.DictWriter(stream, fieldnames=list(rows[0]))
            writer.writeheader()
            writer.writerows(rows)

    def library(self, rows):
        path = self.root / 'library/ed.jsonl.gz'
        path.parent.mkdir(parents=True, exist_ok=True)
        with gzip.open(path, 'wt', encoding='utf8') as stream:
            for row in rows:
                stream.write(json.dumps(row, ensure_ascii=False) + '\n')

    def media(self, logical='UISprite/Load/Test', filename='png/test.png'):
        path = self.assets / filename
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(b'fixture')
        entry = dict(logical_path=logical, path='Assets/MoleRes/Rel/SRes/' + logical + '.png', file=filename)
        index = self.root / 'client-media.jsonl'
        with index.open('a', encoding='utf8') as stream:
            stream.write(json.dumps(entry) + '\n')

    def apply(self):
        return apply_client_data(self.out, self.root, self.assets, clean_rich_text)

    def test_furniture_is_selected_by_join_not_id_and_all_tagged_titles_exist(self):
        self.rows(327, [raw(987654, {'1': 101}, {'6': '道具'}, {'1': loc(101, '客户端家具')}),
                        raw(888, {'1': 102}, {'6': '服装套组'}, {'1': loc(102, '客户端系列')}),
                        raw(889, {'1': 103}, {}, {'1': loc(103, '系列成员')})])
        self.rows(266, [raw(987654, offset=26601), raw(777)])
        self.rows(96, [raw(987654, {'4': 301}, localized={'4': loc(301, '图鉴正文')}, offset=9601)])
        self.rows(334, [raw(987654, {'27': 401}, {'4': 'UISprite/Load/Test', '5': 'UISprite/Load/Test'}, {'27': loc(401, '家具描述')})])
        self.csv('lookup/物品获取查询.csv', [{'物品编号': 987654, '获取途径原文': '商店购买'}])
        self.media()
        self.apply()
        item, = self.out['furniture.json']['items']
        self.assertEqual(item['id'], 987654)
        self.assertEqual(item['clientEvidence']['definition']['offset'], 26601)
        self.assertEqual(item['clientEvidence']['definition']['confidence'], '配置')
        self.assertEqual(self.out['meta.json']['clientData']['evidenceSchema'], 2)
        self.assertEqual(item['codex']['source_offset'], 9601)
        self.assertEqual(item['icon'], 'assets/wiki/client/png/test.png')
        self.assertEqual(self.out['appearance.json']['sets'][0]['id'], 888)
        self.assertEqual(self.out['appearance.json']['sets'][0]['members'], [])
        self.assertEqual(self.out['meta.json']['revision'], 'future-client-42')
        self.assertEqual(self.out['meta.json']['counts']['furniture'], 1)
        before = copy.deepcopy(self.out)
        self.apply()
        self.assertEqual(self.out, before)

    def test_codex_localization_key_must_match_and_images_use_index(self):
        self.rows(96, [raw(9, {'4': 1, '7': 3, '16': 5},
                               {'22': 'UISprite/Load/Test'},
                               {'4': loc(2, '错误文本'), '7': loc(3, '研究'), '16': loc(5, '学名')}, offset=501)])
        self.media()
        self.apply()
        codex, = self.out['codex.json']
        self.assertIsNone(codex['description'])
        self.assertEqual(codex['research_objectives']['7']['zh'], '研究')
        self.assertEqual(codex['season_images'][0]['url'], 'assets/wiki/client/png/test.png')
        self.assertEqual(codex['evidence']['slot'], 96)
        self.assertEqual(codex['evidence']['confidence'], '原文')

    def test_evidence_confidence_defaults_and_overrides(self):
        row = raw(1, {'1': 5, '2': 6}, {'3': '明文'}, {'2': loc(6, '译文')})
        for n, expected in ((1, '配置'), (2, '原文'), (3, '原文')):
            self.assertEqual(evidence(1, row, [n])['confidence'], expected)
        for state in ('关联', '冲突', '未解'):
            self.assertEqual(evidence(1, row, confidence=state)['confidence'], state)
        with self.assertRaises(ValueError):
            evidence(1, row, confidence='未知状态')

    def test_media_normalizes_full_paths_and_rejects_traversal(self):
        self.media()
        src = ClientSources(self.root, self.assets)
        self.assertTrue(src.media('assets/moleres/rel/sres/uisprite/load/test.PNG'))
        self.assertEqual(src.media('UISprite/Load/NotPresent'), [])
        (self.root / 'client-media.jsonl').write_text(json.dumps(dict(logical_path='evil', file='../other.png')), encoding='utf8')
        with self.assertRaises(ValueError):
            ClientSources(self.root, self.assets).media('evil')

    def test_nature_exhibition_task_variant_season_and_mineral_rule(self):
        self.out['creatures.json'] = [dict(id=1, season='全年'), dict(id=2, season='全年')]
        self.rows(327, [raw(2, texts={'6': '任务道具'}), raw(31, texts={'6': '宝石基石'}), raw(32, texts={'6': '宝石基石'})])
        self.rows(334, [raw(i, texts={'4': 'UISprite/A', '5': 'UISprite/B'}) for i in (1, 2)])
        self.rows(209, [raw(i, texts={'4': 'Entity/Creature/A'}) for i in (1, 2)])
        self.rows(189, [raw(1, texts={'6': '展览正文'})])
        self.csv('relations/生物图鉴正式地区.csv', [{'物品编号': 1, '季节': ''}])
        self.csv('sources/物品来源.csv', [{'物品ID': 31, '来源原文': '从矿石中敲出'}, {'物品ID': 32, '来源原文': '特别玩法获得'}])
        self.apply()
        self.assertFalse(self.out['creatures.json'][0]['seasonKnown'])
        self.assertEqual(self.out['creatures.json'][0]['season'], '未知')
        self.assertEqual(self.out['creatures.json'][0]['exhibitionText'], '展览正文')
        self.assertEqual(self.out['creatures.json'][1]['relatedExhibitionId'], 1)
        self.assertEqual([r['id'] for r in self.out['gardening.json']['gathering']], [31])

    def test_guide_platform_field_selects_exact_body_and_ignores_test(self):
        self.out['guides.json'] = [dict(id=70, cat='基础功能', question='操作', pages=[dict(seq=1, pc='错误', touch='错误')])]
        self.rows(725, [raw(1, {'1': 70, '7': 10, '12': 11, '15': 1}, localized={'7': loc(10, '操作'), '12': loc(11, 'PC正文')}),
                        raw(2, {'1': 71, '7': 10, '12': 12, '15': 2}, localized={'7': loc(10, '操作'), '12': loc(12, '触屏正文')}),
                        raw(3, {'1': 69, '7': 10, '12': 13, '15': 2}, localized={'7': loc(10, '操作'), '12': loc(13, '[test]错误')})])
        self.apply()
        page = self.out['guides.json'][0]['pages'][0]
        self.assertEqual((page['pc'], page['touch']), ('PC正文', '触屏正文'))
        self.assertEqual(len(page['clientSources']), 3)
        self.assertEqual(page['clientSources'][0]['source']['slot'], 725)

    def test_character_symbolic_library_speech_and_explicit_avatar(self):
        token = 'NpcStar_' + 'Ability_42_1'
        comment = 'Food_Comment_42'
        self.out['neighbors.json'] = [dict(npcId=42, quotes=['保留'], prefs={'like': [], 'dislike': []})]
        self.library([dict(key=symbolic_key(token), row_offset=810, **{'zh-Hans': '特别能力'}),
                      dict(key=symbolic_key(comment), row_offset=820, **{'zh-Hans': '作物评价'})])
        self.rows(428, [raw(42, texts={'8': 'UISprite/Load/Test'})])
        self.rows(426, [raw(1, {'4': 42}, {'6': '<b>新增台词</b>'})])
        self.rows(430, [raw(1, {'1': 42}, {'2': comment})])
        self.rows(474, [raw(42, {'2': 100, '3': 3}, {'4': token})])
        self.media()
        self.apply()
        npc, = self.out['neighbors.json']
        self.assertEqual(npc['quotes'], ['保留', '新增台词'])
        self.assertEqual(npc['specialAbilities'][0]['text'], '特别能力')
        self.assertEqual(npc['foodCropComments'][0]['text'], '作物评价')
        self.assertEqual(npc['avatar'], 'assets/wiki/client/png/test.png')
        self.assertTrue(npc['clientDetails']['profile'])

    def test_recipes_exact_assignment_reward_membership_and_achievement_raw_value(self):
        self.out['cooking.json'] = [dict(id=50, productId=60, conds=[dict(slot=1, qty=2, itemId=None, cond='食材_鲜花')], exact=[dict(itemId=70, qty=2)])]
        self.out['recipe-ingredients.json'] = {'食材_鲜花': [dict(itemId=70), dict(itemId=71)]}
        self.out['achievements.json'] = [dict(id=81, tiers=[dict(tier=1, target=5)])]
        self.rows(125, [raw(50, {'3': 55})])
        self.rows(522, [raw(60, texts={'1': '70:2'}, offset=52201)])
        self.rows(349, [raw(81, {'3': 1, '5': 5, '6': 4567}, offset=34901)])
        self.rows(355, [raw(1, {'4': 81})])
        self.csv('sources/奖励组明细.csv', [{'物品ID': 50, '奖励组编号': 999, '槽575行偏移': 57501}])
        self.csv('lookup/菜谱获取与做法.csv', [{'配方配置编号': 50, '菜谱所在奖励组': '奖励组999'}])
        self.apply()
        recipe = self.out['cooking.json'][0]
        self.assertEqual(recipe['shareRecipeId'], 55)
        self.assertEqual(recipe['rewardGroups'][0]['奖励组编号'], '999')
        self.assertEqual(recipe['exactConfig']['assignmentBySlot'], {1: 70})
        self.assertEqual(recipe['exactConfig']['raw522']['offset'], 52201)
        achievement = self.out['achievements.json'][0]
        self.assertTrue(achievement['categoryKnown'])
        self.assertEqual(achievement['tiers'][0]['rawRewardValue'], 4567)
        self.assertEqual(achievement['tiers'][0]['evidence']['offset'], 34901)

    def test_world_projects_current_timestamps_paths_and_localized_fields(self):
        self.out['world.json'].update(islands=[dict(id=10)], activities=[dict(id=20)], season=dict(chapters=[dict(id=40)]))
        self.rows(667, [raw(10, {'1': 1, '16': 123}, {'25': '主题', '26': '90,91', '5': 'Entity/Island'}, {'1': loc(1, '岛', 'Island')})])
        self.rows(16, [raw(20, {'1': 2, '16': 3}, {'7': 'Panel/Current', '12': '90,2'}, {'1': loc(2, '活动'), '16': loc(3, '出发')})])
        self.rows(693, [raw(30, texts={'23': '2030-01-01 06:00:00', '24': '2030-02-01 05:59:59'})])
        self.rows(700, [raw(40, {'4': 4}, localized={'4': loc(4, '章节', 'Chapter')})])
        self.apply()
        world = self.out['world.json']
        self.assertEqual(world['islands'][0]['sceneId'], 123)
        self.assertEqual(world['activities'][0]['ctaText'], '出发')
        self.assertEqual(world['season']['configuredStartRaw'], '2030-01-01 06:00:00')
        self.assertEqual(world['season']['chapters'][0]['titleEn'], 'Chapter')

    def test_gardening_preserves_branch_order_offsets_and_library_prose(self):
        garden = self.out['gardening.json']
        garden.update(flowers=[dict(plantId=10, plantName='白百日菊植株', materialId=20, budId=30)],
                      crops=[dict(seedId=40, variants=[dict(plantId=50, fruitId=60)])],
                      chains=[dict(seedId=1, chain='种子 → 花株')])
        self.rows(245, [raw(10, {'1': 20, '2': 20, '3': 30}, offset=24501)])
        self.rows(140, [raw(50, {'1': 60}, offset=14001), raw(51, {'1': 61})])
        self.rows(147, [raw(40, offset=14701)])
        self.rows(343, [raw(1, offset=34301)])
        self.csv('ecology/seed-growth.csv', [{'种子编号': 1, '名称链（含种子）': '种子 → 花株', '完整编号链': '1 → 2', '效果枚举': 'GROW', '关联花材编号': 20}])
        self.csv('gardening/作物种植周期.csv', [{'种子编号': 40, '槽147字段4苗编号（原序）': '99,98', '周期枚举原文': 'DAILY'}])
        self.csv('gardening/果株收获与变异.csv', [{'种子编号': 40, '果株编号': 50, '果实编号': 60, '形态枚举': 'GIANT', '品质枚举': 'TOP'}])
        self.library([dict(key=987, row_offset=456, **{'zh-Hans': '采摘百日菊花材'})])
        self.apply()
        self.assertEqual(garden['crops'][0]['stageIds'], [99, 98])
        self.assertEqual(garden['crops'][0]['variants'][0]['formEnum'], 'GIANT')
        self.assertEqual(garden['flowers'][0]['harvestEvidence']['harvest_text'][0]['key'], 987)
        self.assertEqual(garden['chains'][0]['clientEvidence'][0]['offset'], 34301)
        self.assertEqual(garden['harvestOnly'][0]['plant_id'], 51)

    def test_never_reads_analysis_outputs_or_revision_specific_evidence(self):
        ignored = self.root / 'audit'
        ignored.mkdir()
        (ignored / 'site-inventory.json').write_text('not JSON', encoding='utf8')
        self.rows(96, [raw(1)])
        self.apply()
        self.assertEqual(len(self.out['codex.json']), 1)
        self.assertNotIn('auditSupplement', self.out['meta.json'])
        self.assertEqual(self.out['meta.json']['revision'], 'future-client-42')

    def test_assignment_detects_incompatible_counts(self):
        from collections import Counter
        self.assertIsNone(matching_assignment([(1, 2, [7])], Counter({7: 1})))


class ClientCatalogTests(unittest.TestCase):
    def test_current_neighbor_furniture_and_world_joins(self):
        root = Path(__file__).resolve().parents[1]
        if not (root / 'data_src/raw/ed-667.jsonl.gz').is_file():
            self.skipTest('需要本地客户端原始表')

        def published(name):
            return json.loads((root / 'public/data' / name).read_bytes())

        neighbors = [dict(npcId=n['npcId'], name=n['name']) for n in published('neighbors.json')]
        world = published('world.json')
        world = dict(islands=[dict(id=i['id']) for i in world['islands']],
                     tvShopping=[dict(channel=g['channel'], items=[dict(id=i['id']) for i in g['items']])
                                 for g in world['tvShopping']])
        priority = {1896, 2076, 2077, 2078, 2314}
        furniture = published('furniture.json')
        furniture['items'] = [i for i in furniture['items'] if i['id'] not in priority]
        out = {'neighbors.json': neighbors, 'world.json': world, 'furniture.json': furniture}
        apply_client_data(out, root / 'data_src', root / 'public/assets/wiki/client')
        rewards = [r for n in neighbors for r in n['rewards']]
        self.assertEqual(sum(bool(n['rewards']) for n in neighbors), 10)
        self.assertEqual(len(rewards), 253)
        self.assertEqual(len({r['itemId'] for r in rewards}), 243)
        self.assertEqual(Counter(r['kind'] for r in rewards), {'赠礼': 89, '友邻事件': 89, '装修备忘': 10, '其他': 65})
        self.assertEqual(sum('neutralNote' in n.get('prefs', {}) for n in neighbors), 10)
        izochi = next(n for n in neighbors if n['npcId'] == 1009)
        conflicts = [c for r in izochi['clientDetails']['decor_rating'] if r['raw_row']['fields']['0'] == 5
                     for c in r.get('conflicts', [])]
        self.assertIn((500, 400), [(c['配置'], c['文案']) for c in conflicts])
        for iid in priority:
            item, = [i for i in furniture['items'] if i['id'] == iid]
            self.assertTrue(item['clientEvidence']['sources'])
        sources = {r['itemId'] for r in rewards}
        self.assertTrue(all(bool(i.get('neighborSources')) == (i['id'] in sources) for i in furniture['items']))
        anchors = [i['anchor'] for g in world['tvShopping'] for i in g['items']]
        self.assertEqual(len(set(anchors)), len(anchors))
        self.assertEqual(sum(bool(i['sceneInternalName']) for i in world['islands']), 84)
        self.assertEqual([i['id'] for i in world['islands'] if not i['sceneInternalName']], [28])
        self.assertEqual(sum(len(i['creatures']) for i in world['islands']), 610)

    def test_current_recipe_creature_and_material_projections(self):
        root = Path(__file__).resolve().parents[1]
        if not (root / 'data_src/raw/ed-125.jsonl.gz').is_file():
            self.skipTest('需要本地客户端原始表')

        def published(name):
            return json.loads((root / 'public/data' / name).read_bytes())

        recipes = [dict(id=r['id'], productId=r['productId']) for r in published('cooking.json')]
        creatures = [dict(id=r['id'], gallery=r['gallery']) for r in published('creatures.json')]
        materials = {iid: dict(source=r['source']) for iid, r in published('materials.json').items()}
        out = {'cooking.json': recipes, 'creatures.json': creatures, 'materials.json': materials,
               'recipe-ingredients.json': published('recipe-ingredients.json')}
        apply_client_data(out, root / 'data_src', root / 'public/assets/wiki/client')
        self.assertEqual(Counter(len(r['dishTags']) for r in recipes), {1: 166})
        self.assertEqual(sum(bool(r['effects']) for r in recipes), 103)
        self.assertEqual(sum(len(r['effects']) for r in recipes), 111)
        self.assertEqual(sum(bool(r.get('exhibitionReused')) for r in creatures), 41)
        links = {r['id']: r for r in creatures}
        for iid, target in ((48004, 43036), (48005, 43037)):
            self.assertEqual(links[iid]['relatedExhibitionId'], target)
            self.assertEqual({e['slot'] for e in links[iid]['clientEvidence']['relatedExhibitionId']},
                             {334, 209, 189})
        self.assertEqual(Counter(r['galleryStatus'] for r in creatures),
                         {'已导出': 110, '引用未定位': 39, '未列图': 168, '无同号展陈': 5})
        self.assertEqual(sum(r['exhibitionSource'] == 'codexDescription' for r in creatures), 162)
        self.assertEqual({iid for iid, r in materials.items() if r.get('sourceDesc')},
                         {'30115', '30299', '30300', '152052'})
        self.assertEqual(sum(r.get('status') == '候选' for r in materials.values()), 16)
        note, = out['cooking-notes.json']
        self.assertEqual([(r['id'], r['value']) for r in note['components'][:2]], [(15, '2'), (16, 'EAT_FOOD;-1')])
        self.assertTrue(all(r['text'] for r in note['templates']))
        self.assertEqual(Counter(out['recipe-ingredients.json']['_status'].values()), {'正常': 94, '未核实': 4})


if __name__ == '__main__':
    unittest.main()
