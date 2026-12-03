"""Connect confirmed set and guide references to installed video resources."""
import csv
import sys
from pathlib import Path

P=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(P/'.ai/artifacts/catalog'))
from obb_tables import ROOT, Tables


def key(text):
    return text.casefold().removesuffix('.usm').removesuffix('_enc')


def main():
    with (P/'data/items/video-index.csv').open(encoding='utf-8-sig',newline='') as h:
        videos={key(r['StreamingAssets相对路径'].split('VideoAssets/')[1]):r['StreamingAssets相对路径'] for r in csv.DictReader(h)}
    with (P/'data/items/item-index.csv').open(encoding='utf-8-sig',newline='') as h:
        items={int(r['配置编号']):r['简体中文名'] for r in csv.DictReader(h)}
    t=Tables((ROOT/'GenerateAssets/ed.obb').read_bytes());loc,v=t.localization()
    def zh(field):
        k=t.u32(field);return t.text(t.ptr(t.fields(t.ptr(v+4+4*loc[k]))[1])) if k in loc else ''
    with (P/'media/视频配置引用.csv').open('w',encoding='utf-8-sig',newline='') as h:
        w=csv.writer(h);w.writerow(['编号空间','条目编号','条目名','页序','配置原名','配置引用物品列表原文','源表槽','行偏移','字段','配置路径','实际视频路径'])
        for slot,column in ((683,4),(725,14)):
            for r in t.rows(slot):
                f=t.fields(r)
                if column not in f:continue
                path=t.text(t.ptr(f[column]));video=videos.get(key(path)) if path else None
                if not video:continue
                if slot==683:
                    i=t.u32(f[0]);d=['服装套组',i,items.get(i,''),'',zh(f[1]),t.text(t.ptr(f[6])) if 6 in f else '']
                else:
                    d=['生活指南',t.u32(f[1]),zh(f[7]),t.u32(f[10]) if 10 in f else '',zh(f[2]),'']
                w.writerow(d+[slot,r,column,path,video])

if __name__=='__main__':main()
