"""Extract cross-table links with domain-specific keys for build 1661945."""
import csv
import struct
import sys
from collections import defaultdict
from pathlib import Path

PROJECT = Path(__file__).resolve().parents[1]
ART = PROJECT / '.ai/artifacts'
sys.path.insert(0, str(ART / 'catalog'))
from obb_tables import ROOT, Tables


def load(path):
    with path.open(encoding='utf-8-sig', newline='') as source:
        return list(csv.DictReader(source))


def run():
    t = Tables((ROOT / 'GenerateAssets/ed.obb').read_bytes())
    names = {int(row['配置编号']): row['简体中文名'] for row in load(ART/'content/item-index.csv')}
    out = PROJECT/'data/relations'
    out.mkdir(parents=True, exist_ok=True)

    def save(name, headers, rows):
        with (out/(name+'.csv')).open('w', newline='', encoding='utf-8-sig') as handle:
            writer = csv.writer(handle)
            writer.writerow(headers.split('|'))
            writer.writerows(rows)

    cards, ingredients, boxes, effects, assets, seasons, constants = [], [], [], [], [], [], []
    for r in t.rows(580):
        f = t.fields(r)
        card, product = t.u32(f[0]), t.u32(f[1]); parts = []
        for k in range(12, 22, 2):
            assert (k in f) == (k+1 in f)
            if k in f:
                item, count = t.u32(f[k]), t.u32(f[k+1]); assert 0 < count <= 40
                parts.append(f'{names[item]} ×{count}')
                ingredients.append([card,product,(k-12)//2+1,item,names[item],count,k,k+1,r])
        cards.append([card,names[card],product,names.get(product),len(parts),'；'.join(parts),r])
    save('创想卡与制作结果','创想卡ID|创想卡名|成品ID|成品名|材料位数|材料与数量（按字段配对）|ed槽580偏移',cards)
    save('创想卡制作材料','创想卡ID|成品ID|材料位|材料ID|材料名|数量|材料字段|数量字段|ed槽580偏移',ingredients)
    rewards = defaultdict(list)
    for x in load(ART/'sources-shop/奖励组明细.csv'):
        rewards[x['奖励组编号']].append(x)
    for r in t.rows(343):
        f=t.fields(r); item=t.u32(f[0]); effect=t.text(t.ptr(f[1])); param=t.text(t.ptr(f[2])) if 2 in f else ''
        effects.append([item,names.get(item),effect,param,r]);
        if effect == 'ITEM_USE_EFFECT_OPEN_RANDOM_BOX' and param and param in rewards:
            for x in rewards[param]:
                boxes.append([item,names.get(item),param,x['物品ID'],x['物品名'],x['数量字段4'],x['配置备注原文'],r,x['槽575行偏移']])
    save('物品使用效果','物品ID|物品名|效果枚举|参数原文|ed槽343偏移',effects)
    save('可开启道具与奖池物品','开启道具ID|开启道具名|奖励组ID|奖励物品ID|奖励名称|数量字段4|组内备注|ed槽343偏移|ed槽575偏移',boxes)
    for r in t.rows(209):
        f=t.fields(r)
        if 0 in f and 4 in f:
            path=t.text(t.ptr(f[4])); i=t.u32(f[0])
            if path and '/' in path and i in names and path.split('/')[-1].startswith(str(i)+'_'):
                assets.append([i,names[i],path,r])
    save('物品与实体路径','物品ID|物品名|路径（文件名与字段0同号）|ed槽209偏移',assets)
    for r in t.rows(211):
        f=t.fields(r); i=t.u32(f[1]); season=t.text(t.ptr(f[4])) if 4 in f else None; path=t.text(t.ptr(f[7])) if 7 in f else None
        seasons.append([t.u32(f[0]),i,names.get(i),season,path,r])
    save('季节植被模型','配置ID|字段1物品ID|物品名|季节原文|模型路径|ed槽211偏移',seasons)
    for r in t.rows(155):
        f=t.fields(r); raw=t.u32(f[2]) if 2 in f else None
        val=struct.unpack('>f',raw.to_bytes(4,'big'))[0] if raw is not None else None
        constants.append([t.u32(f[0]),t.text(t.ptr(f[1])),raw,val,t.text(t.ptr(f[3])) if 3 in f else None,r])
    save('作物市场常数','配置ID|常数枚举|字段2原始整数|按float32解读|字段3原文|ed槽155偏移',constants)
    loc, vector = t.localization()

    def read_value(f, k, kind):
        if k not in f:
            return None
        val=t.u32(f[k])
        if kind == 'n':
            return val
        if kind == 'i':
            return names.get(val)
        if kind == 't':
            return t.text(t.ptr(f[k]))
        if val in loc:
            translated=t.fields(t.ptr(vector+4+4*loc[val]))
            if 1 in translated:
                return t.text(t.ptr(translated[1]))
        return None

    grouping = {int(x['配置编号']): x['字段6原始标签'] for x in load(ART/'content/item-index.csv')}
    members = []
    for slot, category in [(266,'家具套组'), (531,'服装套组')]:
        for r in t.rows(slot):
            f = t.fields(r)
            if 9 not in f:
                continue
            item, group = t.u32(f[0]), t.u32(f[9])
            if grouping.get(group) == category:
                members.append([category, group, names[group], item, names.get(item), slot, r])
    save('套组与成员','类型|套组物品ID|套组名|成员配置ID|对应物品名|来源槽|行偏移',members)
    definitions = [
        (189,'生物图鉴正文','图鉴编号|图鉴名|同号物品名|图鉴正文|插图路径',['n0','z1','i0','t6','t11']),
        (44,'NPC模型与名称','NPC编号|名称|模型路径|模型路径2|体型枚举',['n0','z1','t2','t3','t5']),
        (432,'NPC关联服饰编号组','NPC编号|配置名|编号组2|编号组3|编号组4|编号组5',['n0','t1','t2','t3','t4','t5']),
        (487,'NPC服饰模型','配置编号|同号物品名|分组字段1|版型字段2|模型路径',['n0','i0','n1','n2','t3']),
        (195,'家具染色配置','物品编号|配置名|同号物品名|分组字段2|染色配置路径',['n0','t1','i0','n2','t3']),
        (356,'信件正文','信件编号|寄件类型|寄件原文|收件类型|称呼|信件正文|信纸资源',['n0','t3','t4','t5','z6','z7','t9']),
        (583,'刷新策略','策略编号|原文|策略枚举|配置参数',['n0','t1','t2','t3']),
        (355,'成就分类索引','大类编号|大类键|小类编号|小类键|成就编号|说明|分类图标',['n0','t1','n2','t3','n4','t6','t7']),
    ]
    for slot, title, headers, specs in definitions:
        rows=[]
        for r in t.rows(slot):
            fields=t.fields(r)
            rows.append([*(read_value(fields,int(s[1:]),s[0]) for s in specs),r])
        save(title,headers+f'|ed槽{slot}偏移',rows)
    print('Card, parts, boxes, box links, assets:',len(cards),len(ingredients),len(set(x[0] for x in boxes)),len(boxes),len(assets))


if __name__ == '__main__':
    run()
