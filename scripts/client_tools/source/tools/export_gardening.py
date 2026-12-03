"""整理种植主题，按编号交叉核对两张独立配置表。"""
import csv
import hashlib
import json
import sys
from pathlib import Path

PROJECT = Path(__file__).resolve().parents[1]
CAT = PROJECT / '.ai/artifacts/catalog'
sys.path.insert(0, str(CAT))
from obb_tables import ROOT, Tables


def save(path, header, rows):
    with path.open('w', encoding='utf-8-sig', newline='') as handle:
        writer = csv.writer(handle)
        writer.writerow(header)
        writer.writerows(rows)
    with path.open(encoding='utf-8-sig', newline='') as handle:
        assert list(csv.reader(handle)) == [header, *[[str(v) for v in row] for row in rows]]


def main():
    out = PROJECT / 'data/gardening'
    out.mkdir(exist_ok=True, parents=True)
    p = Tables((ROOT/'GenerateAssets/ed.obb').read_bytes())
    assert hashlib.sha256(p.data).hexdigest() == json.loads((CAT/'obb_coverage.json').read_bytes())['ed.obb']['sha256']
    with (PROJECT/'.ai/artifacts/content/item-index.csv').open(encoding='utf-8-sig') as h:
        names = {int(r['配置编号']): r['简体中文名'] for r in csv.DictReader(h)}

    def table(slot):
        return [(row, p.fields(row)) for row in p.rows(slot)]

    def vector(a):
        start = p.ptr(a)
        n = p.u32(start)
        assert start + 4 + 4*n <= len(p.data)
        return [p.u32(start + 4 + 4*i) for i in range(n)]

    loc, value = p.localization()
    notes = []
    # Localization keys identify the intended prose; vector row positions change
    # between releases and must never be used as stable text identifiers.
    note_keys = [('花色培育', [589824630,4137534489,2330080026,371976445]),
                 ('成熟与收获', [3998360024,1772988986,3711142162,4107030535,2997738013,1190283550,3677796383]),
                 ('同种和混种', [1524536307,4012049140,1870341920])]
    for topic, keys in note_keys:
        for key in keys:
            if key not in loc:
                continue
            i = loc[key]
            row = p.ptr(value + 4 + 4*i)
            zh = p.text(p.ptr(p.fields(row)[1]))
            notes.append([topic, i, key, row, zh])
    save(out/'种植与花色培育原文.csv', ['主题','槽1字典行','键','行偏移','简中原文'], notes)
    duration_keys = {'小麦种子':(1,3711142162), '水稻种子':(1,3711142162), '番茄种子':(2,3711142162), '甜瓜种子':(3,2997738013), '玉米种子':(3,3677796383)}
    durations = {name: (days, loc[key]) for name, (days, key) in duration_keys.items() if key in loc}
    fruit = {p.u32(f[0]):(r,f) for r,f in table(140)}
    mutations = {p.u32(f[0]):(r,f) for r,f in table(144)}
    crops, harvest, used = [], [], set()
    for row, f in table(147):
        seed = p.u32(f[0])
        plants, products = vector(f[8]), vector(f[10])
        assert len(plants) == len(products) and len(set(plants)) == len(plants)
        days, evidence = durations.get(names[seed], ('',''))
        stages = vector(f[4])
        crops.append([seed,names[seed],p.text(p.ptr(f[3])),days,evidence,','.join(map(str,stages)),'、'.join(names[k] for k in stages),len(plants),row])
        for j, (plant, product) in enumerate(zip(plants, products, strict=True)):
            rf, ff = fruit[plant]
            assert p.u32(ff[1]) == product and plant not in used
            used.add(plant)
            rm, color = '', ''
            if plant in mutations:
                rm, fm = mutations[plant]
                assert p.u32(fm[1]) == seed
                color = p.text(p.ptr(fm[3]))
                assert color.startswith('变异')
            tag, rank = [p.text(p.ptr(ff[k])) for k in (2,3)]
            assert tag.startswith('CROP_TAG_') and rank.startswith('CROP_RANK_')
            harvest.append([seed,names[seed],j,plant,names[plant],product,names[product],tag,rank,color,row,rf,rm])
    assert mutations.keys() <= used, 'Mutation references an unlinked crop plant'
    save(out/'作物种植周期.csv', ['种子编号','种子名称','周期枚举原文','种下至结果天数（仅明文）','天数依据槽1字典行','槽147字段4苗编号（原序）','苗名称','配置果株数','147行偏移'], crops)
    save(out/'果株收获与变异.csv', ['种子编号','种子名','槽147向量下标','果株编号','果株名称','果实编号','果实名','形态枚举','品质枚举','槽144变异色原文','147行偏移','140行偏移','144行偏移'],harvest)
    flowers=[]
    for row, f in table(245):
        if 1 not in f or p.u32(f[1]) != p.u32(f[2]):
            continue
        plant, bloom = p.u32(f[0]),p.u32(f[1])
        bud = p.u32(f[3]) if 3 in f else ''
        flowers.append([plant,names[plant],bloom,names[bloom],bud,names.get(bud,''),row])
    save(out/'花株与花材.csv',['花株编号','花株名称','花材编号','花材名称','对应花苞编号','花苞名称','245行偏移'],flowers)
    print(len(crops), len(harvest), len(mutations), len(flowers), len(notes), sorted(fruit.keys()-used))


if __name__ == '__main__':
    main()
