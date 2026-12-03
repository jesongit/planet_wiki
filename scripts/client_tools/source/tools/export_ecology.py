"""Export revision 1661945 habitat records and seed to plant transitions."""
import csv
import sys
from pathlib import Path

PROJECT = Path(__file__).resolve().parents[1]
BASE = PROJECT / '.ai/artifacts'
sys.path.insert(0, str(BASE / 'catalog'))
from obb_tables import ROOT, Tables

HABITATS = dict(InlandRiver='内陆河流', Sea='海域', IntertidalZone='潮间带', Air='空中', Trees='树木', Meadow='草地', Bushland='灌木丛', Lowlake='平原湖泊', Highlake='高山湖泊', Falldown='瀑布区域（按键名释义）', Cliff='崖壁', Ore='矿石附近', Crop='作物附近', Flowers='花丛')
REGIONS = dict(All='全星系', Hexia='禾夏', Tafa='塔法', Starsea_Tafa='星海·塔法', Starsea_Hexia='星海·禾夏', Starsea='星海', Starsea_S1='星海·S1')
TIMES = dict(All='全天', Day='白天', Night='夜间')
WEATHER = dict(All='任意天气', Rain='雨天', Snow='雪天')
SEASONS = dict(AllSeason='全年', Spring='春季', Summer='夏季', Autumn='秋季', Winter='冬季')


def run():
    t = Tables((ROOT / 'GenerateAssets/ed.obb').read_bytes())
    with (BASE / 'content/item-index.csv').open(encoding='utf-8-sig') as handle:
        items = {int(r['配置编号']): r['简体中文名'] for r in csv.DictReader(handle)}
    loc, vector = t.localization()

    def label(key):
        if key in loc:
            f = t.fields(t.ptr(vector + 4 + 4*loc[key]))
            return t.text(t.ptr(f[1])) if 1 in f else None

    source = {t.u32(f[0]): label(t.u32(f[1])) for r in t.rows(631) if 1 in (f := t.fields(r))}
    tips = {t.u32(f[0]): t.text(t.ptr(f[21])) for r in t.rows(96) if 21 in (f := t.fields(r))}
    out = BASE / 'ecology'
    out.mkdir(exist_ok=True)
    with (out / 'habitats.csv').open('w', encoding='utf-8-sig', newline='') as handle:
        w = csv.writer(handle)
        w.writerow(['物品编号','名称','获取方式原文','栖息地释义','区域释义','时段','天气','季节','关联标签原文（独立来源）','原始图鉴键30至34','关联标签号','334行偏移'])
        for r in t.rows(334):
            f = t.fields(r)
            if 30 not in f:
                continue
            id_ = t.u32(f[0]); keys = [t.text(t.ptr(f[k])) if k in f else '' for k in range(30,35)]
            h, area, time, weather, season = keys
            ways = []
            if 2 in f:
                vec = t.ptr(f[2]); ways = [source.get(t.u32(vec+4+j*4)) for j in range(t.u32(vec))]
            tag = t.u32(f[35]) if 35 in f else None
            w.writerow([id_, items.get(id_, ''), '；'.join(filter(None, ways)), HABITATS[h.removeprefix('CHabitat_Habitat_')], REGIONS[area.removeprefix('Codex_Galaxy_')], TIMES[time.removeprefix('Codex_Time_')], WEATHER[weather.removeprefix('WeatherMode_')], '、'.join(SEASONS[x] for x in season.split(';') if x), tips.get(tag), '|'.join(keys), tag, r])
    follow = {}
    for r in t.rows(723):
        f = t.fields(r)
        if 2 in f:
            follow[t.u32(f[0])] = (t.u32(f[2]), r)
    flowers = {}
    for r in t.rows(245):
        f = t.fields(r)
        if 1 in f and 2 in f and t.u32(f[1]) == t.u32(f[2]) and t.u32(f[1]) in items:
            flowers[t.u32(f[0])] = (t.u32(f[1]), r)
    with (out / 'seed-growth.csv').open('w', encoding='utf-8-sig', newline='') as handle:
        w = csv.writer(handle)
        w.writerow(['种子编号','种子名','效果枚举','第一阶段编号','完整编号链','名称链（含种子）','343行偏移','723行偏移链','关联花材编号','关联花材名称','245行偏移'])
        for r in t.rows(343):
            f = t.fields(r); effect = t.text(t.ptr(f[1])); id_ = t.u32(f[0])
            if not effect.startswith('ITEM_USE_EFFECT_PLANT_'):
                continue
            for first in t.text(t.ptr(f[2])).split(','):
                chain = [int(first)]; offsets = []
                while chain[-1] in follow:
                    nxt, offset = follow[chain[-1]]
                    if nxt in chain:
                        raise ValueError(f'cyclic growth path {chain}')
                    offsets.append(offset); chain.append(nxt)
                product, flower_offset = flowers.get(chain[-1], (None, None))
                w.writerow([id_, items[id_], effect, first, ' → '.join(map(str,[id_,*chain])), ' → '.join(items[i] for i in [id_,*chain]), r, '|'.join(map(str,offsets)), product, items.get(product), flower_offset])


if __name__ == '__main__':
    run()
