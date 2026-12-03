"""Resolve explicit symbolic text keys using the build's observed 31-based hash."""
import csv
import gzip
import json
import re
from pathlib import Path

DATA=Path(__file__).resolve().parents[1]/'data'
KEY=re.compile(r'[A-Za-z][A-Za-z0-9_]{2,200}\Z')


def run():
    with (DATA/'raw/普通表目录.csv').open(encoding='utf-8-sig',newline='') as h:
        catalog=list(csv.DictReader(h))
    with (DATA/'relations/符号文本键匹配.csv').open('w',encoding='utf-8-sig',newline='') as h:
        w=csv.writer(h);w.writerow(['包','表槽','行序','行偏移','字段','键名原文','31倍哈希','简体中文','英文','文本字段依据','本地化行偏移'])
        for pkg in ('ed','ed_login'):
            with gzip.open(DATA/'library'/(pkg+'.jsonl.gz'),'rt',encoding='utf-8') as lines:
                loc={r['key']:r for r in (json.loads(line) for line in lines)}
            for table in catalog:
                if table['来源包']!=pkg+'.obb':
                    continue
                with gzip.open(DATA/'raw'/table['数据文件'],'rt',encoding='utf-8') as lines:
                    for line in lines:
                        r=json.loads(line)
                        for kind in ('text','textCandidates'):
                            for field,text in r.get(kind,{}).items():
                                if not KEY.fullmatch(text) or '_' not in text:
                                    continue
                                hashed=0
                                for char in text:
                                    hashed=(31*hashed+ord(char)) & 0xffffffff
                                if hashed in loc:
                                    entry=loc[hashed]
                                    w.writerow([pkg,table['根槽'],r['i'],r['offset'],field,text,hashed,entry['zh-Hans'],entry['en'],kind,entry['row_offset']])


def enrich():
    with (DATA/'relations/符号文本键匹配.csv').open(encoding='utf-8-sig',newline='') as h:
        names={r['键名原文']:r['简体中文'] for r in csv.DictReader(h) if r['包']=='ed'}
    for source, output, fields, new in [
        ('ecology/habitats.csv','生物图鉴正式地区','原始图鉴键30至34',['图鉴地区本地化','图鉴时段本地化','图鉴天气本地化']),
        ('topics/成就成长档位.csv','成就本地化名称',['成就名称键','描述键'],['成就正式名称','成就描述']),
        ('relations/成就分类索引.csv','成就分类本地化',['大类键','小类键'],['大类名称','小类名称'])]:
        with (DATA/source).open(encoding='utf-8-sig',newline='') as h:
            reader=csv.DictReader(h); columns=reader.fieldnames; rows=list(reader)
        with (DATA/'relations'/(output+'.csv')).open('w',encoding='utf-8-sig',newline='') as h:
            writer=csv.DictWriter(h,fieldnames=columns+new); writer.writeheader()
            for r in rows:
                keys=r[fields].split('|')[1:4] if isinstance(fields,str) else [r[k] for k in fields]
                r.update(zip(new,(names.get(k) for k in keys)));writer.writerow(r)


if __name__=='__main__':
    run()
    enrich()
