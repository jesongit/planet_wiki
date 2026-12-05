"""从单一已验证版本的 ed.obb 导出菜谱关系，输出固定在脚本目录。"""
import csv
import hashlib
import json
import re
import sys
from collections import Counter
from pathlib import Path

sys.dont_write_bytecode = True
OUT = Path(__file__).resolve().parent
sys.path.insert(0, str(OUT.parent / 'catalog'))
from obb_tables import LAYOUT, Tables


def save(name, headers, rows):
    with (OUT / name).open('w', encoding='utf-8-sig', newline='') as stream:
        writer = csv.writer(stream)
        writer.writerow(headers.split('|'))
        writer.writerows(rows)


def run():
    source = LAYOUT.obb('ed.obb')
    ed = Tables(source.read_bytes())
    coverage = json.loads((OUT.parent / 'catalog/obb_coverage.json').read_bytes())
    assert hashlib.sha256(ed.data).hexdigest() == coverage['ed.obb']['sha256']
    with (OUT.parent / 'content/item-index.csv').open(encoding='utf-8-sig', newline='') as handle:
        items = {int(a['配置编号']): a for a in csv.DictReader(handle)}

    def name(key):
        return items.get(key, {}).get('简体中文名', '')

    def number(fields, col):
        return ed.u32(fields[col]) if col in fields else None

    def text(fields, col):
        return ed.text(ed.ptr(fields[col])) if col in fields else None

    def index(slot):
        rows = ed.rows(slot)
        result = {number(ed.fields(r), 0): r for r in rows}
        assert len(result) == len(rows)
        return result

    keys, vector = ed.localization()
    item_rows = index(327)
    assert set(item_rows) == set(items)
    for key, offset in item_rows.items():
        assert offset == int(items[key]['表327行偏移'])
        name_key = number(ed.fields(offset), 1)
        localized = ed.ptr(vector + 4 + 4 * keys[name_key])
        assert text(ed.fields(localized), 1) == name(key)
    named = index(127)
    explicit = index(522)
    gear = {number(ed.fields(r), 2): text(ed.fields(r), 1) for r in ed.rows(129)}
    recipes, positions, concrete, compare = [], [], [], []
    products, books, duplicates = set(), set(), Counter()
    for book, row in index(125).items():
        fields = ed.fields(row)
        product = number(fields, 4)
        if book == product:
            duplicates['同号'] += 1
            continue
        assert product in items and product not in products
        products.add(product)
        books.add(book)
        share = number(fields, 3)
        if share:
            assert share not in items or '分享装' in name(share)
            books.add(share)
        loc_key = number(fields, 1)
        loc_row = ed.ptr(vector + 4 + 4 * keys[loc_key])
        label = text(ed.fields(loc_row), 1)
        alt_row = named.get(book)
        alt = text(ed.fields(alt_row), 1) if alt_row else None
        rules = []
        fixed_required = Counter()
        for pos, base in enumerate((23, 28, 33, 38), 1):
            if not any(i in fields for i in range(base, base + 5)):
                continue
            expr = text(fields, base)
            fixed = number(fields, base + 1)
            assert bool(expr) != bool(fixed)
            amount = number(fields, base + 3)
            assert amount == 1
            if fixed:
                assert fixed in items
                fixed_required[fixed] += amount
            extra_text = text(fields, base + 2)
            extra_number = number(fields, base + 4)
            rules.append((expr or f'{name(fixed)}({fixed})', amount))
            positions.append([book, product, name(product), pos, expr, fixed, name(fixed), amount, extra_text, extra_number, row, base if expr else base+1, base+3])
        utensil = number(fields, 19)
        linked = number(fields, 56)
        recipes.append([book, name(book), product, name(product), share, name(share), text(fields, 14), label, loc_key, alt, len(rules), '；'.join(f'{s} ×{n}' for s,n in rules), utensil, gear.get(utensil), linked, name(linked), row, loc_row, alt_row, explicit.get(product)])
        if product not in explicit:
            continue
        example_row = explicit[product]
        ef = ed.fields(example_row)
        encoded = text(ef, 1)
        assert re.fullmatch(r'\d+:\d+(;\d+:\d+)*', encoded)
        listed = Counter()
        for order, pair in enumerate(encoded.split(';'), 1):
            material, count = map(int, pair.split(':'))
            assert count > 0
            listed[material] += count
            tags = json.loads(items[material]['其它原始标签（字段号）']).get('15', '') if material in items else ''
            concrete.append([book, product, name(product), order, material, name(material), count, tags, encoded, example_row, ed.ptr(ef[1])+4])
        missing = fixed_required - listed
        compare.append([book, product, name(product), '；'.join(f'{s} ×{n}' for s,n in rules), '；'.join(f'{name(i) or "未收录"}({i}) ×{n}' for i,n in listed.items()), sum(n for s,n in rules), listed.total(), '一致' if sum(n for s,n in rules)==listed.total() else '不同', '；'.join(f'{name(i)}({i}) ×{n}' for i,n in missing.items()), row, example_row])
    assert set(named) <= books and set(explicit) <= products
    tagged = {k for k,a in items.items() if a['字段6原始标签']=='菜谱'}
    unlinked = []
    for key in sorted(tagged - books):
        title = name(key)
        plain = title.removesuffix('【分享装】配方')
        matches = [str(i) for i in items if name(i)==plain] if plain != title else []
        unlinked.append([key, title, '、'.join(matches), items[key]['表327行偏移']])
    assert len(recipes) + duplicates['同号'] == len(ed.rows(125))
    assert len(positions) == sum(row[10] for row in recipes) and len(compare) == len(explicit)
    save('未直接关联的菜谱物品.csv','菜谱物品编号|菜谱物品简中名|去除分享装后缀后同名物品编号（仅文字线索）|槽327行偏移',unlinked)
    save('菜谱与成品.csv','配方配置编号|菜谱物品简中名|成品编号|成品物品简中名|分享装配方编号|分享装配方名|字段14类型原文|槽125本地化菜名|槽125菜名键|槽127原名|有记录的材料位数|材料条件摘要（数量位推定）|字段19器具分类值|槽129同分类器具名（对应推定）|字段56关联编号|字段56关联物品名（用途未定）|槽125行偏移|本地化行偏移|槽127行偏移|槽522行偏移',recipes)
    save('材料条件.csv','配方配置编号|成品编号|成品简中名|材料位|标签条件原文|指定物品编号|指定物品名|数量位原值（用途推定）|本组附加文本（用途未定）|本组附加整数（用途未定）|槽125行偏移|条件字段号|数量字段号',positions)
    save('具体材料数量.csv','配方配置编号|成品编号|成品简中名|清单序号|材料编号|材料简中名|数量|槽327材料字段15原文|槽522清单原文|槽522行偏移|清单文本偏移',concrete)
    save('跨表核对.csv','配方配置编号|成品编号|成品简中名|槽125材料条件|槽522具体清单|槽125数量位合计|槽522数量合计|两表总数比较|槽522中缺少的槽125指定物品（按数量位）|槽125行偏移|槽522行偏移',compare)
    print('成品', len(products), '条件位', len(positions), '具体条目', len(concrete), '总数一致',sum(r[7]=='一致' for r in compare), '缺指定物品',sum(bool(r[8]) for r in compare))


if __name__ == '__main__':
    run()
