"""Build the site indexes from the client's typed quest, shop and tracker records."""
import csv
import gzip
import json
from collections import defaultdict
from pathlib import Path


def read_rows(directory, name):
    with (directory / f'{name}.jsonl').open(encoding='utf8') as rows:
        return [json.loads(line) for line in rows]


def pointer(record, field, confidence):
    ref = next(ref for ref in record['evidence'] if isinstance(ref['field'], list) and field in ref['field'])
    return dict(ref, field=field, confidence=confidence)


def quest_index(directory):
    chapters = read_rows(directory, 'chapters')
    tasks = read_rows(directory, 'tasks')
    steps = {step['id']: step for step in read_rows(directory, 'steps')}
    task_ids = {task['id'] for task in tasks}
    membership = defaultdict(list)
    for chapter in chapters:
        for tid in chapter['taskIds']:
            membership[tid].append(chapter)
        missing = [tid for tid in chapter['taskIds'] if tid not in task_ids]
        if missing:
            chapter['missingTaskIds'] = missing
            chapter['evidence'].append(pointer(chapter, 'alltaskid', '未解'))
    for task in tasks:
        chapters_for_task = membership[task['id']]
        task['chapterIds'] = [chapter['id'] for chapter in chapters_for_task]
        task['evidence'].extend(pointer(chapter, 'alltaskid', '关联') for chapter in chapters_for_task)
        task['steps'] = []
        task['rewardGroups'] = []
        for sid in task.pop('stepIds'):
            step = steps.get(sid)
            if step is None:
                task['steps'].append(dict(id=sid, text=[], conditionTree=None, rewardGroupRef=[],
                                          status='未解', evidence=[pointer(task, 'alltaskstepids', '未解')]))
                continue
            task['steps'].append({k: v for k, v in step.items() if k != 'rewardGroups'})
            task['rewardGroups'].extend(step['rewardGroups'])
        task['status'] = dict(emptyTitle=not task['title'], notInChapter=not chapters_for_task,
                              stepMissing=any(s.get('status') == '未解' for s in task['steps']),
                              rewardGroupMissing=any(g['status'] == '未解' for g in task['rewardGroups']))
        missing = [tid for tid in task['nextTaskIds'] if tid not in task_ids]
        if missing:
            task['missingNextTaskIds'] = missing
            task['evidence'].append(pointer(task, 'nexttaskids', '未解'))
    return dict(chapters=chapters, tasks=tasks)


def attach_sources(furniture, tasks, directory):
    with gzip.open(directory / 'raw/ed-580.jsonl.gz', 'rt', encoding='utf8') as rows:
        recipes = {r['offset']: r for r in map(json.loads, rows)}
    links = {}
    with (directory / 'relations/创想卡与制作结果.csv').open(encoding='utf-8-sig', newline='') as file:
        for row in csv.DictReader(file):
            card, product = int(row['创想卡ID']), int(row['成品ID'])
            recipe = recipes[int(row['ed槽580偏移'])]
            if (card, product) != (recipe['fields']['0'], recipe['fields']['1']):
                raise ValueError(f'Recipe CSV disagrees with slot 580 at {recipe["offset"]}')
            links[card] = product, dict(package='ed.obb', slot=580, row=recipe['i'], offset=recipe['offset'],
                                        field=[0, 1], confidence='关联')
    sources = defaultdict(dict)
    for task in tasks:
        for group in task['rewardGroups']:
            for item in group['items']:
                card = item['itemId']
                if card not in links:
                    continue
                evidence = [pointer(task, 'alltaskstepids', '关联'),
                            *(ref for ref in task['evidence'] if ref['field'] == 'alltaskid'),
                            *group['evidence'], *item['evidence'], links[card][1]]
                by_task = sources[card]
                if task['id'] in by_task:
                    existing = by_task[task['id']]['evidence']
                    existing.extend(ref for ref in evidence if ref not in existing)
                else:
                    by_task[task['id']] = dict(taskId=task['id'], chapterId=next(iter(task['chapterIds']), None),
                                               groupId=group['groupId'], qty=item['qty'], evidence=evidence)
    for item in furniture:
        card = item.get('cardId')
        if card is not None:
            if links[card][0] != item['id']:
                raise ValueError(f'Furniture {item["id"]} disagrees with card {card}')
            item['questSources'] = list(sources[card].values())


def apply(outputs, data_src_dir):
    directory = Path(data_src_dir)
    quests = quest_index(directory / 'quests')
    shop = {k: read_rows(directory / 'shop', k) for k in ('tabs', 'groups', 'rows', 'conditions')}
    trackers = {r['id']: r for r in read_rows(directory / 'trackers', 'achievement-trackers')}
    attach_sources(outputs['furniture.json']['items'], quests['tasks'], directory)
    for achievement in outputs['achievements.json']:
        if tracker := trackers.get(achievement['id']):
            achievement['tracker'] = {k: v for k, v in tracker.items() if k not in ('id', 'type')}
        else:
            achievement.pop('tracker', None)
    outputs.update({'quests.json': quests, 'shop.json': shop})
