"""Export verified slot-327 keys, tags and all same-key slot-334 icon paths."""
import csv
import json
import sys
from collections import Counter, defaultdict
from pathlib import Path

PROJECT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(PROJECT / '.ai/artifacts/catalog'))
from obb_tables import ROOT, Tables


def run():
    tables = Tables((ROOT / 'GenerateAssets/ed.obb').read_bytes())
    root = tables.fields(tables.u32(0))
    wrapper = tables.fields(tables.ptr(root[1]))
    local = tables.fields(tables.ptr(wrapper[0]))
    buckets, rows = (tables.ptr(local[k]) for k in (3, 4))
    loc_by_key = {}
    indices = set()
    for i in range(tables.u32(buckets)):
        p = buckets + 4 + i * 8
        entry = int.from_bytes(tables.data[p:p+8], 'big') ^ 0x5f0235010135025f
        if entry != 0xffffffff:
            index = (entry >> 8) & 0xffffff
            indices.add(index)
            loc_by_key[entry >> 32] = (index, tables.ptr(rows + 4 + 4 * index))
    assert len(loc_by_key) == tables.u32(rows) and indices == set(range(tables.u32(rows)))

    def localized(key, language=1):
        if key not in loc_by_key:
            return ''
        _, row = loc_by_key[key]
        field = tables.fields(row).get(language)
        if field is None:
            return ''
        header = tables.ptr(field)
        return tables.text(header) or ''

    icons = defaultdict(list)
    for row in tables.rows(334):
        fields = tables.fields(row)
        number = tables.u32(fields[0])
        graphics = [s for k, _, s in tables.strings(row) if k in (4, 5, 6) and '/' in s]
        description_key = tables.u32(fields[27]) if 27 in fields else None
        icons[number].append({'offset': row, 'paths': list(dict.fromkeys(graphics)), 'description_key': description_key, 'description': localized(description_key)})
    output = PROJECT / '.ai/artifacts/content'
    # Labels summarize observed tags within each numeric class in this build.
    groups = {20:'服装与外观',501:'服装套组',9:'家具与装饰',800:'地板与墙面',27:'花株及花',74:'果苗',75:'作物变体',1:'树木',77:'种子袋',3:'草',32:'灌木',73:'生长苗',66:'昆虫',26:'赶海生物',7:'河鱼等',50:'海鱼',300:'菜谱',204:'食物与果实',8:'制作材料'}
    counts = Counter()
    keys = set()
    joined = 0
    with (output / 'item-index.csv').open('w', newline='', encoding='utf-8-sig') as handle:
        w = csv.writer(handle)
        w.writerow(['配置编号','简体中文名','英文名','中文描述（同号行去重）','名称键','文本行序号','字段6原始标签','字段7原始标签','其它原始标签（字段号）','表327行偏移','表334同号图标行（偏移和路径）','字段2分类号','浏览分组（推定）'])
        for row in tables.rows(327):
            fields = tables.fields(row)
            number = tables.u32(fields[0])
            if number in keys:
                raise ValueError(f'duplicate item key {number}')
            keys.add(number)
            tags = {k: s for k, _, s in tables.strings(row) if 5 <= k <= 20}
            main = tags.pop(6, '')
            counts[main] += 1
            extra = tags.pop(7, '')
            joined += bool(icons.get(number))
            name_key = tables.u32(fields[1]) if 1 in fields else None
            descriptions = list(dict.fromkeys(entry['description'] for entry in icons[number] if entry['description']))
            class_num = tables.u32(fields[2]) if 2 in fields else None
            w.writerow([number, localized(name_key), localized(name_key, 0), '\n'.join(descriptions), name_key, loc_by_key.get(name_key, ('',))[0], main, extra, json.dumps(tags, ensure_ascii=False), row, json.dumps(icons[number], ensure_ascii=False), class_num, groups.get(class_num, '')])
    with (output / 'tag-counts.csv').open('w', newline='', encoding='utf-8-sig') as handle:
        w = csv.writer(handle)
        w.writerow(['表327字段6原文（可为空）','独立编号数'])
        w.writerows(counts.most_common())
    topics = [(135, 1, '生物'), (153, 1, '作物'), (195, 1, '家具染色配置'), (477, 1, 'NPC服装及通用部位'), (515, 2, '服装版型及部位'), (723, 1, '植物阶段'), (329, 1, '食材分类'), (127, 1, '菜品与饮品')]
    with (output / 'named-catalog.csv').open('w', newline='', encoding='utf-8-sig') as handle:
        w = csv.writer(handle)
        w.writerow(['分类','配置内名称','表槽','表内行序（从0起）','字段0原值','行偏移','名称字节偏移','其他直接文本（字段号）'])
        for slot, name_field, group in topics:
            for i, row in enumerate(tables.rows(slot)):
                strings = {k: (p, s) for k, p, s in tables.strings(row) if k > 0}
                pos, name = strings.pop(name_field, ('', ''))
                w.writerow([group, name, slot, i, tables.u32(tables.fields(row)[0]), row, pos, json.dumps({k:s for k, (_,s) in strings.items()}, ensure_ascii=False)])
    print(len(keys), joined, len(counts), sum(counts.values()))


if __name__ == '__main__':
    run()
