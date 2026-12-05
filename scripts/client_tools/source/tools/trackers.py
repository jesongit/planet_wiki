"""Join achievement configuration and shop conditions to serialized tracker objects."""
import json

from quest_assets import Ed, objects


def catalogue(install):
    assets = {}
    for doc, ref in objects(install, [63], keys=(b'"packetTabInfos"', b'"goalprogresslist"')):
        if isinstance(doc.get('1'), dict) and 'packetTabInfos' in doc['1']:
            kind = 'store'
        elif any(isinstance(row, dict) and 'goalprogresslist' in row and 'conditionjson' in row
                 for row in doc.values()):
            kind = 'tracker'
        else:
            continue
        if kind in assets:
            raise ValueError(f'发现多个 {kind} 配置：{ref}')
        assets[kind] = doc, ref
    return assets


def tag_values(node):
    if isinstance(node, dict):
        for key, value in node.items():
            if key == 'tagEnumValue':
                yield from value
            else:
                yield from tag_values(value)
    elif isinstance(node, list):
        for value in node:
            yield from tag_values(value)


def resolve(tracker_id, asset, link):
    docs, ref = asset
    doc = docs.get(str(tracker_id))
    if doc is None:
        return dict(trackerId=tracker_id, status='未解', evidence=[dict(link, confidence='未解')])
    if doc['id'] != tracker_id:
        raise ValueError(f'Tracker key disagrees with id: {tracker_id}')
    tree = json.loads(doc['conditionjson']) if doc.get('conditionjson') else {}
    counters = [key for key, node in tree.items() if isinstance(node, dict)]
    return dict(trackerId=tracker_id, counterType=counters[0] if len(counters) == 1 else counters,
                filterTags=list(tag_values(tree)), isDailyRefresh=doc.get('isdailyrefresh'),
                conditionTree=tree, goals=doc.get('goalprogresslist'), status='关联',
                evidence=[dict(link, confidence='关联'), dict(ref, row=tracker_id,
                          field=[f'{tracker_id}.{key}' for key in ('id', 'conditionjson', 'isdailyrefresh',
                                                                  'goalprogresslist')], confidence='配置')])


def parse(install, *, assets=None):
    asset = (assets if assets is not None else catalogue(install))['tracker']
    ed = Ed(install)
    records = []
    for fields, ref in ed.rows(355):
        tracker = resolve(ed.number(fields, 5), asset, dict(ref, field=[4, 5]))
        records.append(dict(id=ed.number(fields, 4), type='AchievementTracker', **tracker))
    return records
