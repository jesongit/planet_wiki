"""Index readable content evidence in a local PetitPlanet Windows build."""
import argparse
import csv
import hashlib
import json
import re
from pathlib import Path

RULES = {
    '植物': r'crop|plant|flower|tree|seed|fruit|作物|种子|种植|果实|树木|星球树|摇树|砍树|浇水|花朵|收获|枯萎',
    '动物': r'animal|fish|insect|lobster|butterfly|beachcombing|BeachShell|CreatureCatch|昆虫|蝴蝶|螃蟹|蜻蜓|水母|捕虫|鱼种|鱼缸|钓鱼|鱼饵|鱼群|动物|赶海',
    '家具': r'furniture|HomeFurn|BSeatCfg|JiaJu|家具|家居|床|椅子|马桶|秋千|风扇|桌椅',
    '服装与外观': r'cloth|outfit|dress|hairdye|HairDecor|fashion|fuzhuang|XunMengXingChen|XunMengXingHe|服装|时装|染色|穿搭|换装|头饰',
    '烹饪': r'cook|recipe|dish|烹饪|食谱|料理',
    '矿物与采集': r'mining|mineral|采矿|矿石|挖矿|采集',
}


def categories(text):
    return '、'.join(k for k, pattern in RULES.items() if re.search(pattern, text, re.I))


def csvfile(out, name, header, rows):
    with (out / name).open('w', encoding='utf-8-sig', newline='') as handle:
        writer = csv.writer(handle)
        writer.writerow(header)
        writer.writerows(rows)


def metadata_strings(data):
    # Candidate string attributes use 0E and a compressed, doubled byte count.
    for match in re.finditer(b'\x0e', data):
        pos = match.end()
        if pos + 2 >= len(data):
            continue
        n = data[pos]
        if n < 128:
            pos += 1
        elif n < 192:
            n = ((n & 63) << 8) | data[pos + 1]
            pos += 2
        else:
            continue
        if n % 2 or not 4 <= n <= 1024:
            continue
        raw = data[pos:pos + n // 2]
        if len(raw) != n // 2:
            continue
        try:
            text = raw.decode('utf8')
        except UnicodeDecodeError:
            continue
        if text.isprintable() and categories(text):
            yield pos, text


def index(root, out):
    out.mkdir(exist_ok=True, parents=True)
    game = root / 'PetitPlanet_Data'
    streaming = game / 'StreamingAssets'
    inputs = [root / 'GameAssembly.dll', game / 'il2cpp_data/Metadata/global-metadata.dat', streaming / 'res_versions.json', streaming / 'res_revision.json']
    hashes = {}
    for f in inputs:
        with f.open('rb') as handle:
            hashes[f.relative_to(root).as_posix()] = hashlib.file_digest(handle, 'sha256').hexdigest()
    source = inputs[0].read_bytes()
    types = {}
    for match in re.finditer(rb"of type '(B[A-Za-z0-9_]+(?:Cfg|Config))'", source):
        types.setdefault(match[1].decode(), match.start(1))
    csvfile(out, 'config-types.csv', ['候选类别','类型名','GameAssembly文件偏移'], ((categories(name), name, hex(pos)) for name, pos in sorted(types.items())))
    del source
    labels = {}
    for pos, name in metadata_strings(inputs[1].read_bytes()):
        labels.setdefault(name, []).append(pos)
    csvfile(out, 'metadata-labels.csv', ['候选类别','原始标签','首次文本偏移','命中位置数'], ((categories(name),name,hex(pos[0]),len(pos)) for name,pos in sorted(labels.items())))
    with inputs[2].open(encoding='utf-8-sig', newline='') as handle:
        rows = [r for r in csv.DictReader(handle) if '/videoassets/' in r['FilePath'].lower()]
    media = []
    for row in rows:
        f = streaming / row['FilePath']
        with f.open('rb') as handle:
            digest = hashlib.file_digest(handle, 'md5').hexdigest()
        if digest.lower() != row['md5'].lower() or f.stat().st_size != int(row['FileSize']):
            raise ValueError(f'资源核验失败 {f.name}')
        media.append((categories(row['FilePath']),row['FilePath'],row['FileSize'],digest))
    csvfile(out, 'video-index.csv', ['候选类别','StreamingAssets相对路径','字节','MD5'], media)
    record = dict(revision=json.loads(inputs[3].read_bytes())['revision'],sha256=hashes,config_types=len(types),metadata_labels=len(labels),verified_videos=len(media))
    (out/'scope.json').write_text(json.dumps(record, indent=2)+'\n',encoding='utf8')
    print(json.dumps(record))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('installation', type=Path)
    parser.add_argument('output', type=Path)
    args = parser.parse_args()
    index(args.installation, args.output)
