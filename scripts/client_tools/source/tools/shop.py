"""Select the groups named by the Gelian store UI before joining product conditions."""
from collections import defaultdict
import re

from quest_assets import Ed
from trackers import catalogue, resolve


def parse(install, *, assets=None):
    assets = assets if assets is not None else catalogue(install)
    store, store_ref = assets['store']
    ed = Ed(install)
    pages = defaultdict(list)
    for fields, ref in ed.rows(678):
        pages[ed.number(fields, 6)].append(dict(id=ed.number(fields, 0), refresh=ed.text(fields, 4),
                                              evidence=dict(ref, field=[0, 4, 6], confidence='配置')))
    tabs, groups, conditions, rows = [], [], [], []
    by_group = {}
    for i, tab in enumerate(store['1']['packetTabInfos']):
        key = f'1.packetTabInfos[{i}]'
        tab_id = tab['storeTabId']
        token = tab['name']['textId']
        title, refs = ed.localized(token)
        group_ids = []
        for j, filt in enumerate(tab['FilterDatas']):
            if filt['$type'].split(',')[0] != 'StoreTabFilterByGroupIdInfo':
                raise ValueError(f'Unknown store filter: {filt}')
            for n, gid in enumerate(filt['groupIds']):
                group_ids.append(gid)
                group_pages = pages.get(gid, [])
                evidence = [dict(store_ref, field=f'{key}.FilterDatas[{j}].groupIds[{n}]',
                                 confidence='关联' if group_pages else '未解')]
                evidence.extend(p['evidence'] for p in group_pages)
                group = dict(id=gid, type='StoreGroup', tabId=tab_id, pages=group_pages, evidence=evidence)
                groups.append(group)
                by_group[gid] = group
        tabs.append(dict(id=tab_id, type='StoreTab', title=title, titleToken=token, groupIds=group_ids,
                         evidence=[dict(store_ref, field=key, confidence='配置'), *refs]))
    for fields, ref in ed.rows(672):
        gid = ed.number(fields, 1)
        if gid not in by_group:
            continue
        group = by_group[gid]
        row_id = ed.number(fields, 0)
        enums = [p['refresh'] for p in group['pages']]
        row = dict(id=row_id, rowId=row_id, type='StoreProduct', groupId=gid, itemId=ed.number(fields, 2),
                   rawField10=ed.number(fields, 10), pageRefreshEnum=enums[0] if len(enums) == 1 else enums,
                   trackerRefs=[], evidence=[dict(ref, field=[0, 1, 2, 10, 17, 18, 23, 24], confidence='配置'),
                                             *group['evidence']])
        for field in (17, 23):
            kind, param = ed.text(fields, field), ed.text(fields, field + 1)
            row[f'cond{field}'] = dict(typeRaw=kind, parameterRaw=param) if kind or param else None
            if kind != 'SHOP_SALE_CONDITION_TRACKER_GOAL_DONE':
                continue
            match = re.fullmatch(r'(\d+),(\d+)', param or '')
            link = dict(ref, field=[field, field + 1])
            tracker = (resolve(int(match[1]), assets['tracker'], link) if match else
                       dict(trackerId=None, status='未解', evidence=[dict(link, confidence='未解')]))
            conditions.append(dict(id=f'{row_id}/{field}', type=kind, rowId=row_id, field=field,
                                   parameterRaw=param, **tracker))
            row['trackerRefs'].append(tracker['trackerId'])
        rows.append(row)
    return dict(tabs=tabs, groups=groups, rows=rows, conditions=conditions)
