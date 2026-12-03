"""Join acquisition evidence by item key without inferring unlocks from item names."""
import csv
from collections import defaultdict
from pathlib import Path

BASE = Path(__file__).resolve().parents[1] / '.ai/artifacts'


def read(name):
    with (BASE / name).open(encoding='utf-8-sig', newline='') as handle:
        return list(csv.DictReader(handle))


def collect(name, key, format_row):
    index = defaultdict(list)
    for r in read(name):
        text = format_row(r)
        if text and text not in index[r[key]]:
            index[r[key]].append(text)
    return index


def join():
    ways = collect('sources-shop/物品来源.csv', '物品ID', lambda r:r['来源原文'])
    shops = collect('sources-shop/电视购物页面商品.csv','物品ID',lambda r:' → '.join(dict.fromkeys(x for x in (r['频道名'],r['页面名'],r['页签名']) if x)))
    pools = collect('sources-shop/奖励组明细.csv','物品ID',lambda r:'组'+r['奖励组编号'] + ('（'+r['配置备注原文']+'）' if r['配置备注原文'] else ''))
    habitats = collect('ecology/habitats.csv','物品编号',lambda r:' / '.join(r[k] or '未标注' for k in ('区域释义','栖息地释义','时段','天气','季节')))
    items = read('content/item-index.csv')
    output = BASE/'relations'
    output.mkdir(exist_ok=True)
    with (output/'物品获取查询.csv').open('w',encoding='utf-8-sig',newline='') as handle:
        w=csv.writer(handle)
        w.writerow(['物品编号','简体中文名','类别标签','获取途径原文','电视购物具体页面','图鉴区域 / 栖息地 / 时段 / 天气 / 季节','奖励组与备注（仅表明入组）'])
        for r in items:
            number=r['配置编号']
            w.writerow([number,r['简体中文名'],r['字段6原始标签'],*('；'.join(data[number]) for data in (ways,shops,habitats,pools))])

    concrete = collect('recipes/具体材料数量.csv', '成品编号', lambda r:(r['材料简中名'] or r['材料编号'])+' ×'+r['数量'])
    ingredient_sources = collect('recipes/具体材料数量.csv','成品编号',lambda r:(r['材料简中名'] or r['材料编号'])+'：'+'；'.join(ways[r['材料编号']]) if ways[r['材料编号']] else '')
    comparison = {r['成品编号']:r for r in read('recipes/跨表核对.csv')}
    with (output/'菜谱获取与做法.csv').open('w',encoding='utf-8-sig',newline='') as handle:
        w=csv.writer(handle)
        w.writerow(['配方配置编号','菜谱道具名','成品编号','成品名','菜谱获取提示','菜谱所在奖励组','材料条件（槽125）','配置列举的材料组合（槽522）','该组合的原料来源提示','两表数量合计比较','槽522未列的指定材料','槽125行偏移','槽522行偏移'])
        for r in read('recipes/菜谱与成品.csv'):
            book, dish = r['配方配置编号'],r['成品编号']
            check=comparison.get(dish,{})
            w.writerow([book,r['菜谱物品简中名'],dish,r['成品物品简中名'],'；'.join(ways[book]),'；'.join(pools[book]),r['材料条件摘要（数量位推定）'],'；'.join(concrete[dish]),' / '.join(ingredient_sources[dish]),check.get('两表总数比较',''),check.get('槽522中缺少的槽125指定物品（按数量位）',''),r['槽125行偏移'],r['槽522行偏移']])


if __name__=='__main__':
    join()
