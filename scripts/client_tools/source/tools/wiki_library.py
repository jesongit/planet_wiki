"""Export the local revision 1661945 text maps and recovered asset paths as offline data."""
import csv
import gzip
import hashlib
import io
import json
import sys
from collections import Counter
from contextlib import contextmanager
from pathlib import Path

PROJECT = Path(__file__).resolve().parents[1]
CATALOG = PROJECT / '.ai/artifacts/catalog'
sys.path.insert(0, str(CATALOG))
from obb_tables import ROOT, Tables

OUT = PROJECT / 'data/library'
LANG = 'en zh-Hans zh-Hant fr de es pt ru ja ko th vi id tr it'.split()


@contextmanager
def compressed_text(path):
    with path.open('wb') as raw, gzip.GzipFile(filename='', fileobj=raw, mode='wb', mtime=0, compresslevel=3) as gz:
        with io.TextIOWrapper(gz, encoding='utf-8', newline='') as text:
            yield text


def decode(t, address):
    if address + 4 > len(t.data):
        raise ValueError('invalid string header offset')
    n = t.u32(address)
    if address + 4 + n > len(t.data):
        raise ValueError('string exceeds source')
    # Both ends use the same repeating mask. An odd middle byte uses mask[0].
    half = n // 2
    key = bytes([(n & 255) ^ 0x57, ((n >> 8) & 255) ^ 2, 0x35, 1])
    arm = (key * ((half + 3) // 4))[:half]
    mask = arm + (key[:1] if n % 2 else b'') + arm[::-1]
    payload = t.data[address + 4:address + 4 + n]
    plain = int.from_bytes(payload, 'big') ^ int.from_bytes(mask, 'big')
    return plain.to_bytes(n, 'little').decode('utf-8')


def sha(path):
    with path.open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()


def export_text(name, coverage):
    src = ROOT / f'GenerateAssets/{name}.obb'
    t = Tables(src.read_bytes())
    digest = hashlib.sha256(t.data).hexdigest()
    if digest != coverage['sha256']:
        raise ValueError(f'{src.name}: unexpected source revision')
    mapping, vector = t.localization()
    count = t.u32(vector)
    if count != len(mapping) or count != coverage['localization_count']:
        raise ValueError(f'{name}: incomplete localization map')
    missing, failed, empty = Counter(), Counter(), Counter()
    path = OUT / f'{name}.jsonl.gz'
    with compressed_text(path) as target:
        for key, idx in sorted(mapping.items(), key=lambda pair: pair[1]):
            offset = t.ptr(vector + 4 + 4 * idx)
            fields = t.fields(offset)
            if set(fields) - set(range(len(LANG))):
                raise ValueError('unexpected language slot')
            row = dict(key=key, index=idx, row_offset=offset)
            for slot, lang in enumerate(LANG):
                row[lang] = None
                if slot not in fields:
                    missing[lang] += 1
                    continue
                header = t.ptr(fields[slot])
                try:
                    row[lang] = decode(t, header)
                except (ValueError, UnicodeDecodeError) as exc:
                    row.setdefault('errors', {})[lang] = dict(header_offset=header, reason=str(exc))
                    failed[lang] += 1
                else:
                    if row[lang] == '':
                        empty[lang] += 1
            target.write(json.dumps(row, ensure_ascii=False, separators=(',', ':')) + '\n')
    return dict(file=path.name, rows=count, sha256=sha(path), source=src.name, source_sha256=digest,
                missing=dict(missing), failed=dict(failed), empty=dict(empty))


def export_paths(coverage):
    source = CATALOG / 'obb_cs_paths.csv'
    path = OUT / 'cs_paths.csv.gz'
    with source.open(encoding='utf-8-sig', newline='') as src, compressed_text(path) as dst:
        reader = csv.DictReader(src)
        writer = csv.DictWriter(dst, reader.fieldnames)
        writer.writeheader()
        count = 0
        for row in reader:
            if int(row['file_index']) != count or not row['path']:
                raise ValueError('missing file index or path')
            writer.writerow(row)
            count += 1
    if count != coverage['vector_lengths'][0]:
        raise ValueError('incomplete path vector')
    return dict(file=path.name, rows=count, sha256=sha(path), source=source.name, source_sha256=sha(source),
                container='cs.obb', container_sha256=coverage['sha256'])


def main():
    coverage = json.loads((CATALOG / 'obb_coverage.json').read_text(encoding='utf-8'))
    OUT.mkdir(parents=True, exist_ok=True)
    files = [export_text(name, coverage[name + '.obb']) for name in ('ed', 'ed_login')]
    files.append(export_paths(coverage['cs.obb']))
    meta = dict(revision=json.loads((ROOT / 'res_revision.json').read_text(encoding='utf-8-sig'))['revision'], encoding='UTF-8', files=files, language_slots=LANG,
                localization_fields={'key': '无符号十进制本地化键；跨容器时连同源文件名使用',
                                     'index': '容器内从零开始的本地化值向量序号', 'row_offset': '源容器内行偏移（字节）',
                                     'language_slots': '每种语言对应一个同名字段，保留换行、标记和原文空格。null 表示源字段缺席或读取失败，空字符串为已读空值。',
                                     'errors': '仅在读取失败时出现，按语言给出字符串头偏移和原因。'},
                path_fields={'file_index': '文件向量序号（从零开始）', 'directory_index': '目录序号',
                             'file_string_payload_offset': '文件名字符串在 cs.obb 内的载荷偏移（字节）', 'path': '还原的相对资源路径'},
                counts='missing、failed、empty 分别按语言统计源字段缺席、解码失败、成功读取的空串。未列出的语言计数为零。')
    (OUT / 'manifest.json').write_text(json.dumps(meta, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')


if __name__ == '__main__':
    main()
