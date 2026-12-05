"""导出 PetitPlanet 1661945 的全部普通表，逐行回读核验。仅依赖标准库。"""
import argparse
import csv
import gzip
import hashlib
import json
import sys
from collections import Counter
from functools import lru_cache
from pathlib import Path

PROJECT = Path(__file__).resolve().parents[1]
CATALOG = PROJECT / '.ai/artifacts/catalog'
sys.path.insert(0, str(CATALOG))
from obb_tables import LAYOUT, Tables

# 已有专题导出核实的直接文本字段；仅适用于已核验版本 ed.obb。
TEXT = {127: {1}, 135: {1}, 153: {1}, 195: {1, 3}, 329: {1, 2, 3},
        334: {4, 5, 6}, 477: {1}, 487: {3, 4, 5}, 515: {2, 4},
        723: {1}, 327: {6, 7}}
TITLES = {127: '菜品与饮品', 135: '生物', 153: '作物', 195: '家具染色配置',
          327: '物品名称与标签', 329: '食材分类', 334: '物品图标与描述',
          477: 'NPC服装及通用部位', 487: '服装资源配置', 515: '服装版型及部位', 723: '植物阶段'}
VECTORS = {73: ((16, 'componentIds'),), 141: ((3, 'yieldVector'),),
           147: ((4, 'stageSeedlingIds'), (6, 'nonFirstRoundSeedlingIds'))}


def vtable(p, row):
    distance = p.u32(row)
    return row - (distance if distance < 2**31 else distance - 2**32)


def spans(p, row):
    base = vtable(p, row)
    if base < 0 or base + 4 > len(p.data):
        raise ValueError(f'虚表越界 {row}')
    size, obj = p.u16(base), p.u16(base + 2)
    if size < 4 or size % 2 or base + size > len(p.data) or obj < 4 or row + obj > len(p.data):
        raise ValueError(f'对象边界异常 {row}')
    offsets = sorted((address, slot) for slot, address in p.fields(row).items())
    if not offsets and size != 4 and any(p.u16(pos) for pos in range(base+4, base+size, 2)):
        raise ValueError(f'字段布局异常 {row}')
    end = row + obj
    for index, (address, slot) in enumerate(offsets):
        stop = offsets[index + 1][0] if index + 1 < len(offsets) else end
        if stop <= address:
            raise ValueError(f'字段边界重叠 {row} {slot}')
        yield slot, address, stop, end


def make_reader(p, mapping, values, known):
    @lru_cache(maxsize=65536)
    def translation(key):
        index = mapping[key]
        row = p.ptr(values + 4 + 4 * index)
        fs = p.fields(row)
        texts = [p.text(p.ptr(fs[k])) if k in fs else None for k in (0, 1)]
        return dict(index=index, offset=row, key=key, en=texts[0], zh=texts[1])

    def read_row(slot, i, row):
        fields, raw, text, candidates, loc, positions = {}, {}, {}, {}, {}, {}
        for k, address, stop, end in spans(p, row):
            raw[k] = p.data[address:stop].hex()
            if stop - address != 4:
                fields[k] = raw[k]
                continue
            word = fields[k] = p.u32(address)
            ptr = address + word
            if ptr % 4 == 0 and end <= ptr <= len(p.data) - 4:
                s = p.text(ptr)
                if s:
                    trusted = known and k in TEXT.get(slot, ())
                    if slot == 334 and '/' not in s:
                        trusted = False
                    (text if trusted else candidates)[k] = s
                    positions[k] = ptr + 4
            if word in mapping:
                confirmed = known and (slot, k) in ((327, 1), (334, 27))
                loc[k] = dict(**translation(word), confidence='已核对字段' if confirmed else '仅同包键值相等，候选')
        record = dict(i=i, offset=row, fields=fields, raw=raw)
        if known:
            for number, name in VECTORS.get(slot, ()):
                if number not in fields:
                    continue
                head = p.ptr(p.fields(row)[number])
                if head < 0 or head > len(p.data) - 4:
                    raise ValueError(f'槽 {slot} 向量头越界 {row}/{number}')
                count = p.u32(head)
                if head + 4 + 4 * count > len(p.data):
                    raise ValueError(f'槽 {slot} 向量越界 {row}/{number}')
                record[name] = [p.u32(head + 4 + 4 * j) for j in range(count)]
        for name, content in [('text', text), ('textCandidates', candidates), ('textOffsets', positions), ('localization', loc)]:
            if content:
                record[name] = content
        return record
    return read_row


def export_table(output, p, slot, stem, reader, known):
    key = f'{stem}-{slot}'
    rows = p.rows(slot)
    path = output / f'{key}.jsonl.gz'
    temp = path.with_suffix('.tmp')
    fields, counts, example = set(), Counter(), ''
    with temp.open('wb') as disk, gzip.GzipFile(filename='', fileobj=disk, mode='wb', compresslevel=5, mtime=0) as stream:
        for i, row in enumerate(rows):
            entry = reader(slot, i, row)
            fields.update(entry['fields'])
            for label in ('text', 'textCandidates', 'localization'):
                counts[label] += len(entry.get(label, {}))
            if not example:
                example = next(iter(entry.get('text', {}).values()), '')
            stream.write((json.dumps(entry, ensure_ascii=False, separators=(',', ':')) + '\n').encode('utf8'))
    # Independent comparison of each on-disk field number, source byte span and decoded 32-bit word.
    with gzip.open(temp, 'rt', encoding='utf8') as stream:
        for i, (row, line) in enumerate(zip(rows, stream, strict=True)):
            entry = json.loads(line)
            src = p.fields(row)
            if entry['i'] != i or entry['offset'] != row or set(map(int, entry['raw'])) != src.keys():
                raise ValueError(f'{key} 行定位或字段编号错误 {i}')
            for k, address, stop, _ in spans(p, row):
                name = str(k)
                raw = bytes.fromhex(entry['raw'][name])
                expected = p.u32(address) if stop - address == 4 else raw.hex()
                if raw != p.data[address:stop] or entry['fields'][name] != expected:
                    raise ValueError(f'{key} 字段值不符 {i}/{k}')
    temp.replace(path)
    return [key, stem+'.obb', slot, TITLES.get(slot, '普通表') if known else '普通表', len(rows),
            ' '.join(map(str, sorted(fields))), example[:100], path.name, counts['text'], counts['textCandidates'], counts['localization']]


def run(source, output):
    output.mkdir(parents=True, exist_ok=True)
    reference = json.loads((CATALOG / 'obb_coverage.json').read_bytes())
    catalog = []
    report = {'版本': str(json.loads((source.parent / 'res_revision.json' if source else LAYOUT.revision_path).read_text(encoding='utf-8-sig'))['revision']), '格式': {
        '文件': '每普通表一个 UTF-8 JSONL gzip，每行一个向量元素，i 和所有文件偏移从 0 起。',
        'fields': '键是虚表字段号。字段区间恰为4字节时给出大端异或32位无符号读数，仅作读数；其余区间给出原始十六进制。字段宽度、类型、枚举、单位未经普遍确认。缺席字段不补默认值。',
        'raw': '包内原字节，从该字段起点到下一字段或对象末尾，可能含对齐填充。偏移型字段保留相对偏移原读数。',
        'text': '已有专题表证据的文本字段。textOffsets 对应包内负载起点。',
        'textCandidates': '四字节相对偏移落到对象以外的对齐长度头，可解码为非空可打印 UTF-8；未确认字段类型，可能偶合。',
        'localization': '同一包槽1键匹配，附键、值向量行号、行偏移、英文和简体中文。confidence 区分已有依据的字段与仅数值相等的候选。',
        '证据': ['.ai/artifacts/catalog/obb_evidence.md', '.ai/artifacts/catalog/obb_inventory.py', 'tools/export_item_index.py']},
        '包': {}, '错误': []}
    for stem in ('ed', 'ed_login'):
        name = stem + '.obb'
        ref = reference[name]
        p = Tables((source / name if source else LAYOUT.obb(name)).read_bytes())
        sha = hashlib.sha256(p.data).hexdigest()
        if sha != ref['sha256']:
            raise ValueError(f'版本哈希与证据不符 {name}: {sha}')
        root = p.u32(0)
        fs = p.fields(root)
        nslots = (p.u16(vtable(p, root)) - 4) // 2
        keys, values = p.localization()
        if len(keys) != p.u32(values) or set(keys.values()) != set(range(len(keys))):
            raise ValueError(f'本地化索引缺口 {name}')
        info = report['包'][name] = {'sha256': sha, '根槽总数': nslots, '非空根槽': len(fs),
            '未设置槽号': sorted(set(range(nslots)) - fs.keys()), '特殊槽': {
                '0': {'类型': '标量', '位置': fs[0], 'u32': p.u32(fs[0]), 'raw4': p.data[fs[0]:fs[0]+4].hex()},
                '1': {'类型': '本地化字典', '条数': len(keys), '值向量偏移': values}}, '逐表行数': {}}
        reader = make_reader(p, keys, values, stem == 'ed')
        for slot in sorted(fs.keys() - {0, 1}):
            try:
                result = export_table(output, p, slot, stem, reader, stem == 'ed')
                catalog.append(result)
                info['逐表行数'][str(slot)] = result[4]
            except (ValueError, KeyError, IndexError, OverflowError, OSError) as exc:
                report['错误'].append({'包': name, '槽': slot, '错误': str(exc)})
        counts = info['逐表行数']
        info.update(普通表数=len(counts), 普通行数=sum(counts.values()), 与历史逐表行数一致=counts == ref['checked_table_rows'])
        if counts != ref['checked_table_rows']:
            report['错误'].append({'包': name, '错误': '普通表覆盖不符'})
    with (output / '普通表目录.csv').open('w', newline='', encoding='utf-8-sig') as stream:
        writer = csv.writer(stream)
        writer.writerow(['表键', '来源包', '根槽', '用途', '行数', '实见字段号', '已核对文本示例', '数据文件', '已核对直接文本数', '直接文本候选数', '本地化匹配数（含候选）'])
        writer.writerows(catalog)
    report.update(普通表总数=len(catalog), 普通行总数=sum(r[4] for r in catalog), 核验='逐文件回读 gzip/JSONL，核对行序、源行偏移、字段号、原字节及四字节读数，与历史逐表计数交叉核对。')
    (output / '覆盖.json').write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n', encoding='utf8')
    print(len(catalog), report['普通行总数'], 'errors', len(report['错误']))
    if report['错误']:
        raise SystemExit(1)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--source', type=Path, default=None)
    parser.add_argument('--output', type=Path, default=PROJECT / 'data/raw')
    args = parser.parse_args()
    run(args.source, args.output)
