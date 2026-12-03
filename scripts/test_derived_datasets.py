import csv
import gzip
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

import derived_datasets


class DerivedDatasetsTest(unittest.TestCase):
    def test_joins_and_unresolved_references(self):
        with TemporaryDirectory() as temp:
            directory = Path(temp)

            def save(name, rows):
                path = directory / (name + '.jsonl')
                path.parent.mkdir(exist_ok=True)
                path.write_text(''.join(json.dumps(r) + '\n' for r in rows), encoding='utf8')

            ref = dict(package='example.blk', block=52, cab='CAB', pathID=1, offset=20, confidence='配置')
            group = dict(groupId=7, branch='def', status='关联', items=[
                dict(itemId=19, qty=3, evidence=[dict(ref, field=[0, 2, 4])])],
                         evidence=[dict(ref, field='galaxyRewardInfo.def.rewardId')])
            save('quests/chapters', [dict(id=1, taskIds=[2], evidence=[dict(ref, field=['alltaskid'])])])
            save('quests/tasks', [dict(id=2, title='', stepIds=[2, 99], nextTaskIds=[200],
                                       evidence=[dict(ref, field=['alltaskstepids', 'nexttaskids'])])])
            save('quests/steps', [dict(id=2, text=['正文'], conditionTree={'leaf': 42}, rewardGroupRef=[7, 7, 9],
                                       rewardGroups=[group, dict(group, branch='hexia'),
                                                     dict(groupId=9, status='未解', items=[])])])
            for key in ('tabs', 'groups', 'rows', 'conditions'):
                save('shop/' + key, [dict(id=42, rawField10=0)] if key == 'rows' else [])
            save('trackers/achievement-trackers', [dict(id=101, trackerId=12, counterType='museumDonateCount',
                                                        filterTags=[37, 38], isDailyRefresh=False, evidence=[ref])])
            (directory / 'relations').mkdir()
            with (directory / 'relations/创想卡与制作结果.csv').open('w', newline='', encoding='utf8') as f:
                csv.writer(f).writerows([['创想卡ID', '成品ID', 'ed槽580偏移'], [19, 11, 70], [20, 12, 71]])
            (directory / 'raw').mkdir()
            with gzip.open(directory / 'raw/ed-580.jsonl.gz', 'wt', encoding='utf8') as f:
                for i, (card, product) in enumerate([(19, 11), (20, 12)]):
                    f.write(json.dumps(dict(i=i, offset=70+i, fields={'0': card, '1': product})) + '\n')
            furniture = [dict(id=11, cardId=19), dict(id=12, cardId=20), dict(id=100)]
            achievements = [dict(id=101), dict(id=316)]
            outputs = {'furniture.json': {'items': furniture}, 'achievements.json': achievements}
            derived_datasets.apply(outputs, directory)
            task, = outputs['quests.json']['tasks']
            self.assertEqual(task['chapterIds'], [1])
            self.assertEqual(task['steps'][0]['conditionTree'], {'leaf': 42})
            self.assertEqual((task['steps'][1]['id'], task['steps'][1]['status']), (99, '未解'))
            self.assertEqual(task['missingNextTaskIds'], [200])
            self.assertEqual(task['rewardGroups'][-1]['groupId'], 9)
            self.assertEqual(task['status'], dict(emptyTitle=True, notInChapter=False, stepMissing=True,
                                                  rewardGroupMissing=True))
            source, = furniture[0]['questSources']
            self.assertEqual((source['taskId'], source['chapterId'], source['groupId'], source['qty']), (2, 1, 7, 3))
            self.assertEqual(source['evidence'][-1]['slot'], 580)
            self.assertEqual(furniture[1]['questSources'], [])
            self.assertNotIn('questSources', furniture[2])
            self.assertEqual(outputs['shop.json']['rows'], [dict(id=42, rawField10=0)])
            self.assertFalse(achievements[0]['tracker']['isDailyRefresh'])
            self.assertEqual(achievements[0]['tracker']['filterTags'], [37, 38])
            self.assertNotIn('tracker', achievements[1])
