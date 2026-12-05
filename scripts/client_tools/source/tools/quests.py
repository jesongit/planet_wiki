"""Reconstruct chapter, task and step records from client JSON and OBB references."""
from collections import defaultdict

from quest_assets import Ed, cs_tasks, objects


def parse(install):
    paths = cs_tasks(install)
    ed = Ed(install)
    rewards = defaultdict(list)
    for fields, ref in ed.rows(575):
        rewards[ed.number(fields, 0)].append(dict(
            itemId=ed.number(fields, 2), qty=ed.number(fields, 4),
            evidence=[dict(ref, field=[0, 2, 4], confidence='配置')]))

    records = {'chapters': [], 'tasks': [], 'steps': []}
    seen = set()
    for doc, ref in objects(install, range(52, 84), keys=(b'"alltaskstepids"', b'"FinishConditionTree"', b'"chaptertype"', b'"chapterType"')):
        if 'alltaskstepids' in doc:
            kind = 'Task'
        elif 'FinishConditionTree' in doc:
            kind = 'Step'
        else:
            kind = 'Chapter'
        ident = doc.get('id')
        key = kind, ident
        if key not in paths:
            continue
        if key in seen:
            raise ValueError(f'Duplicate {key} at {ref}')
        seen.add(key)
        evidence = [paths[key]]
        title_field = doc.get('name_l10n') or {}
        title = title_field.get('value')
        token = title_field.get('textId')
        translated, loc_ref = ed.localized(token)
        status = '未解' if not title or translated is None else ('原文' if translated == title else '冲突')
        evidence.append(dict(ref, field='name_l10n', confidence=status))
        evidence.extend(loc_ref)
        record = dict(id=ident, type=kind, title=title, titleToken=token, titleStatus=status,
                      evidence=evidence)
        if status == '冲突':
            record['localizedTitle'] = translated
        if kind == 'Chapter':
            record.update(typeRaw=doc.get('chaptertype'), taskIds=doc.get('alltaskid') or [])
            fields = ['id', 'chaptertype', 'alltaskid']
            dest = 'chapters'
        elif kind == 'Task':
            record.update(typeRaw=doc.get('tasktype'), nextTypeRaw=doc.get('nexttype'),
                          description=(doc.get('desc_l10n') or {}).get('value'),
                          stepIds=doc.get('alltaskstepids') or [], acceptTree=doc.get('gettaskconditiontree'),
                          nextTaskIds=doc.get('nexttaskids') or [])
            fields = ['id', 'tasktype', 'nexttype', 'desc_l10n', 'alltaskstepids', 'gettaskconditiontree', 'nexttaskids']
            dest = 'tasks'
        else:
            groups = []
            for branch, info in (doc.get('galaxyRewardInfo') or {}).items():
                if isinstance(info, dict) and info.get('rewardId'):
                    gid = info['rewardId']
                    items = rewards.get(gid, [])
                    group_status = '关联' if items else '未解'
                    groups.append(dict(groupId=gid, branch=branch, status=group_status, items=items,
                                       evidence=[dict(ref, field=f'galaxyRewardInfo.{branch}.rewardId',
                                                      confidence=group_status)]))
            tracking = (doc.get('finishConditionTrackingTree') or {}).get('lstTrackingDes') or []
            record.update(text=[(node.get('conditionDes_l10n') or {}).get('value') for node in tracking],
                          description=(doc.get('desc_l10n') or {}).get('value'),
                          conditionTree=doc.get('FinishConditionTree'),
                          rewardGroupRef=[group['groupId'] for group in groups], rewardGroups=groups)
            fields = ['id', 'finishConditionTrackingTree.lstTrackingDes', 'desc_l10n', 'FinishConditionTree',
                      'galaxyRewardInfo']
            dest = 'steps'
        evidence.append(dict(ref, field=fields, confidence='配置'))
        records[dest].append(record)
    if missing := paths.keys() - seen:
        raise ValueError(f'CS catalogue objects absent from scanned blocks: {sorted(missing)}')
    for rows in records.values():
        rows.sort(key=lambda r: r['id'])
    return records
