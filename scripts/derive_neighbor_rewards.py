"""Index individually named acquisition hints and retain the matched lookup records."""
from collections import defaultdict
import json
import re


LOOKUP = 'lookup/物品获取查询.csv'
# Each pattern matches the entire suffix after the exact neighbor name.
RULES = {
    '赠礼': r'赠礼获得',
    '友邻事件': r'友邻事件(?:可)?获得.*',
    '装修备忘': r'相关装修备忘事项.*',
    '其他': r'特别玩法获得|居住在星球且亲密度.*',
}


def attach_rewards(src, neighbors, furniture):
    owners = {n['name']: n for n in neighbors if n.get('name')}
    for npc in neighbors:
        npc['rewards'] = []
    sources = defaultdict(list)
    audit = []
    direct = {(r['物品ID'], r['来源原文']): r for r in src.csv('sources/物品来源.csv')}
    for number, row in enumerate(src.csv(LOOKUP), 2):
        for clause in row['获取途径原文'].split('；'):
            for name, npc in owners.items():
                if not clause.startswith(name):
                    continue
                suffix = clause[len(name):]
                kind = next((k for k, rule in RULES.items() if re.fullmatch(rule, suffix)), None)
                if kind is None:
                    continue
                ref = dict(path='data_src/' + LOOKUP, row=number, field='获取途径原文', confidence='原文')
                source = direct.get((row['物品编号'], clause))
                if source:
                    ref['sourceRow'] = source
                iid = int(row['物品编号'])
                reward = dict(itemId=iid, itemName=row['简体中文名'], kind=kind, sourceText=clause, evidence=ref)
                npc['rewards'].append(reward)
                audit.append(dict(npcId=npc['npcId'], npcName=name, **reward))
                sources[iid].append(dict(npcId=npc['npcId'], kind=kind, sourceText=clause))
    sets = furniture.get('sets', [])
    for entry in furniture.get('items', []) + sets + [m for s in sets for m in s['members']]:
        if entry['id'] in sources:
            entry['neighborSources'] = sources[entry['id']]
        else:
            entry.pop('neighborSources', None)
    dest = src.root / 'derived/neighbor-rewards.json'
    dest.parent.mkdir(exist_ok=True)
    dest.write_text(json.dumps(dict(suffixFullmatchRules=RULES, rewards=audit),
                               ensure_ascii=False, indent=2) + '\n', encoding='utf8')
