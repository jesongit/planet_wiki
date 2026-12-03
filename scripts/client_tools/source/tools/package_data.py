"""Build the website's queryable SQLite tables from this client's extracted CSVs."""
import csv
import re
import sqlite3
from pathlib import Path

PROJECT = Path(__file__).resolve().parents[1]
DATA = PROJECT / 'data'
DB = DATA / '专题查询.sqlite'
SEMANTIC = {'items', 'cooking', 'sources', 'lookup', 'topics', 'ecology', 'relations', 'gardening', 'story'}


def quoted(value):
    return '"' + value.replace('"', '""') + '"'


def build_db():
    with sqlite3.connect(DB) as db:
        for path in sorted(DATA.glob('*/*.csv')):
            if path.parent.name not in SEMANTIC:
                continue
            table = quoted(path.parent.name + '_' + path.stem)
            with path.open(encoding='utf-8-sig', newline='') as handle:
                reader = csv.reader(handle)
                columns = next(reader)
                rows = list(reader)
            assert len(set(columns)) == len(columns) and all(len(row) == len(columns) for row in rows), path
            types = []
            for i in range(len(columns)):
                values = [row[i] for row in rows if row[i]]
                ints = bool(values) and all(re.fullmatch(r'-?(0|[1-9]\d*)', v, flags=re.ASCII) and len(v) < 18 for v in values)
                types.append('INTEGER' if ints else 'TEXT')
            db.execute(f'DROP TABLE IF EXISTS {table}')
            db.execute(f'CREATE TABLE {table} (' + ', '.join(quoted(c) + ' ' + k for c, k in zip(columns, types)) + ')')
            db.executemany(f'INSERT INTO {table} VALUES (' + ','.join('?' for c in columns) + ')',
                           ([v if v else None for v in row] for row in rows))
            for i, c in enumerate(columns):
                if i == 0 or ('ID' in c or '编号' in c) and types[i] == 'INTEGER':
                    db.execute(f'CREATE INDEX {quoted(path.parent.name + "_" + path.stem + "_" + str(i))} ON {table} ({quoted(c)})')
            assert db.execute(f'SELECT COUNT(*) FROM {table}').fetchone()[0] == len(rows)
        assert db.execute('PRAGMA integrity_check').fetchone() == ('ok',)
        assert db.execute('SELECT count(DISTINCT 配置编号) FROM "items_item-index"').fetchone()[0] > 0
        missing = db.execute('SELECT count(*) FROM relations_创想卡制作材料 m LEFT JOIN "items_item-index" i ON m.材料ID=i.配置编号 WHERE i.配置编号 IS NULL').fetchone()[0]
        assert missing == 0, f'Unresolved crafting ingredient IDs: {missing}'


if __name__ == '__main__':
    build_db()
