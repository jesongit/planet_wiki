"""在任意目录运行 python -B 导出.py。仅写脚本所在目录。"""
import csv
import hashlib
import re
import sys
from collections import Counter, defaultdict
from pathlib import Path

out = Path(__file__).resolve().parent
sys.dont_write_bytecode = True
sys.path.insert(0, str(out.parent / 'catalog'))
from obb_tables import Tables, ROOT

obb = ROOT / 'GenerateAssets/ed.obb'
p = Tables(obb.read_bytes())
keys, values = p.localization()
index_file = out.parent / 'content/item-index.csv'
with index_file.open(encoding='utf-8-sig', newline='') as file:
    idx = {int(x['配置编号']): x for x in csv.DictReader(file)}

def rows(slot):
    for row in p.rows(slot):
        yield row, p.fields(row)

def num(fields, k):
    return p.u32(fields[k]) if k in fields else None

def text(fields, k):
    return p.text(p.ptr(fields[k])) if k in fields else None

def zh(key):
    if key not in keys:
        return None
    return text(p.fields(p.ptr(values + 4 + 4 * keys[key])), 1)

def name(item):
    return idx.get(item, {}).get('简体中文名', '')

def save(name, header, data):
    with (out / name).open('w', encoding='utf-8-sig', newline='') as file:
        writer = csv.writer(file)
        writer.writerow(header.split('|'))
        writer.writerows(data)
    with (out / name).open(encoding='utf-8-sig', newline='') as file:
        assert sum(1 for _ in csv.reader(file)) == 1 + len(data)

source = {num(f, 0): (zh(num(f, 1)), num(f, 1), row) for row, f in rows(631)}
source_rows = []
locations = defaultdict(dict)
counts = Counter()
for row, f in rows(334):
    if 2 not in f:
        continue
    item = num(f, 0)
    vec = p.ptr(f[2])
    for j in range(p.u32(vec)):
        key = p.u32(vec + 4 + 4*j)
        label, loc, offset = source.get(key, ('', None, None))
        counts[key] += 1
        source_rows.append([item, name(item), key, label, row, j, offset, loc])
        if label:
            locations[item][key] = label
save('物品来源.csv', '物品ID|物品名|来源编号|来源原文|槽334行偏移|来源向量序号|槽631行偏移|来源文本键', source_rows)
save('来源字典.csv', '来源编号|来源原文|槽631行偏移|来源文本键|物品来源引用次数', [[k, label, offset, loc, counts[k]] for k, (label, loc, offset) in source.items()])

channels = {num(f, 0): (zh(num(f, 2)), r) for r, f in rows(726)}
tabs = {num(f, 0): (num(f, 6), zh(num(f, 4)), r, text(f, 2)) for r, f in rows(727)}
paths = defaultdict(list)
for r, f in rows(728):
    channel, cr = channels[num(f, 1)]
    for tid in map(int, text(f, 6).split(',')):
        group, tab, tr, tab_type = tabs[tid]
        paths[group].append((channel, zh(num(f, 4)), tab, cr, r, tr, text(f, 3), tab_type))

shop = []
page = []
for r, f in rows(672):
    product, group, item = (num(f, i) for i in (0, 1, 2))
    currency = num(f, 11)
    assert name(item)
    hints = '；'.join(locations[item].values())
    shop.append([item, name(item), product, group, hints, r, num(f, 9), num(f, 10), currency, name(currency)])
    for channel, title, tab, cr, pr, tr, pt, tt in paths[group]:
        page.append([item, name(item), product, group, channel, title, tab, pt, tt, r, tr, pr, cr])
save('商店商品.csv', '物品ID|物品名|商品编号|商品组编号|同物品详情来源原文（可含其他途径）|槽672行偏移|字段9原值|字段10原值|字段11原值|字段11同号物品名', shop)
save('电视购物页面商品.csv', '物品ID|物品名|商品编号|商品组编号|频道名|页面名|页签名|页面枚举|页签枚举|槽672行偏移|槽727行偏移|槽728行偏移|槽726行偏移', page)
reward = []
for r, f in rows(575):
    item = num(f, 2)
    assert name(item)
    reward.append([item, name(item), num(f, 0), text(f, 9), num(f, 4), num(f, 1), num(f, 5), r])
save('奖励组明细.csv', '物品ID|物品名|奖励组编号|配置备注原文|数量字段4|字段1原值|字段5原值|槽575行偏移', reward)
print('SHA256', hashlib.sha256(p.data).hexdigest(), hashlib.sha256(index_file.read_bytes()).hexdigest())
for title, data in [('来源',source_rows), ('商品',shop), ('频道',page), ('奖励',reward)]:
    print(title, len(data), '不同物品',len({r[0] for r in data}))
print('来源有效',sum(bool(r[3] and r[1]) for r in source_rows),len({r[0] for r in source_rows if r[3] and r[1]}),'空标签',Counter(r[2] for r in source_rows if not r[3]),'缺物品名',Counter(r[0] for r in source_rows if not r[1]))
print('页面商品数',len({r[2] for r in page}),'商品组',len({r[3] for r in shop}),'奖励组',len({r[2] for r in reward}))
for k in [102,124,141,144,151,161,188,200,252,164,216]:
    examples=[r for r in source_rows if r[2]==k]; print(k,len(examples),examples[:1])
print('页面示例',page[:2]); print('奖励示例',[r for r in reward if r[2]==30009]);print('页面名',Counter(r[4] for r in page))
