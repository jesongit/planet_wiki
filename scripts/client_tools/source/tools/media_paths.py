"""Preserve logical image references, with explicit domain, record and field."""
import csv
import sys
from pathlib import Path

PROJECT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(PROJECT/'.ai/artifacts/catalog'))
from obb_tables import ROOT, Tables


def run():
    t=Tables((ROOT/'GenerateAssets/ed.obb').read_bytes());out=PROJECT/'media';out.mkdir(exist_ok=True)
    with (PROJECT/'data/items/item-index.csv').open(encoding='utf-8-sig',newline='') as h:
        names={int(r['配置编号']):r['简体中文名'] for r in csv.DictReader(h)}
    fields={334:('物品',(4,5,6)),189:('生物图鉴',(11,)),681:('友邻故事',(5,)),700:('奇季章节',(6,7)),433:('友邻家装',(1,)),725:('生活指南',(13,))}
    with (out/'条目图片路径.csv').open('w',encoding='utf-8-sig',newline='') as h:
        w=csv.writer(h);w.writerow(['编号空间','编号','物品名（仅限物品或图鉴同号）','源表槽','配置行序','配置行偏移','字段号','逻辑路径'])
        for slot,(scope,columns) in fields.items():
            for i,r in enumerate(t.rows(slot)):
                f=t.fields(r);id_field=1 if slot==725 else 0
                for col in columns:
                    if col not in f or id_field not in f:continue
                    path=t.text(t.ptr(f[col]));key=t.u32(f[id_field]);
                    if path and '/' in path:w.writerow([scope,key,names.get(key,'') if slot in (334,189) else '',slot,i,r,col,path])


if __name__=='__main__':run()
