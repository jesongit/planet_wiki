"""Load the site's versioned, evidence-backed guide notes."""
import csv
from pathlib import Path


NOTES_DIR = Path(__file__).resolve().parents[1] / 'data_src' / 'guide-notes'
MAIN = '主包 槽1 键@行/中文负载'
LOGIN = '登录包 槽1 键@行/中文负载'


def rows(path):
    with path.open(encoding='utf-8-sig', newline='') as stream:
        yield from csv.DictReader(stream, delimiter='\t')


def pointer(value):
    key, offsets = value.split('@')
    row, payload = offsets.split('/')
    return dict(key=int(key), rowOffset=int(row), payloadOffset=int(payload))


def guide_notes():
    notes = {}
    for row in rows(NOTES_DIR / 'source.tsv'):
        sources = [dict(package=package, **pointer(ref))
                   for column, package in ((MAIN, 'ed.obb'), (LOGIN, 'ed_login.obb'))
                   for ref in row[column].split()]
        guides = [int(ref.split('/')[1]) for ref in row['主包 槽725 正文键@行/站点指南ID'].split()]
        note = dict(id=row['编号'], topic=row['专题'], statement=row['可写内容'],
                    pending=[], relatedGuideIds=list(dict.fromkeys(guides)), confidence='关联',
                    conflicts=[], quotes=[], sources=sources, version=row['版本'], **sources[0])
        notes[note['id']] = note
    for row in rows(NOTES_DIR / 'annotations.tsv'):
        note = notes[row['编号']]
        role = row['类型']
        if role == '待实测':
            note['pending'].append(row['摘录'])
        else:
            target = {'冲突': 'conflicts', '原文': 'quotes'}[role]
            note[target].append(dict(statement=row['摘录'], **pointer(row[MAIN])))
            if role == '冲突':
                note['confidence'] = role
    return list(notes.values())
