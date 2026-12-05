"""Associate config paths with the installation index and render its Unity objects."""
import csv
import ctypes
import hashlib
import json
from collections import defaultdict
from pathlib import Path


def path_hasher(library):
    if library:
        lib = ctypes.CDLL(str(library.resolve()))
        fn = lib.XXH3_64bits
        fn.argtypes = [ctypes.c_char_p, ctypes.c_size_t]
        fn.restype = ctypes.c_uint64
        return lambda b: fn(b, len(b))
    from xxhash import xxh3_64_intdigest
    return xxh3_64_intdigest


def locate(assets):
    from obb_tables import Tables
    raw = assets.block('0.blk').read_bytes()
    table = Tables(raw, True)
    def key(addr):
        return int.from_bytes(raw[addr:addr+8], 'big') ^ 0x9e8516000016859e
    root = table.fields(table.u32(0))
    vector = table.ptr(root[2])
    by_key, grouped, ranges = {}, defaultdict(list), {}
    for index in range(table.u32(vector)):
        fields = table.fields(table.ptr(vector + 4 + 4*index))
        by_key[key(fields[0])] = index
        block = table.u32(fields[1]) if 1 in fields else 0
        offset = table.u32(fields[2]) if 2 in fields else 0
        grouped[block].append((offset, index))
    aux = table.fields(table.ptr(root[1]))
    buckets = table.ptr(aux[3])
    for j in range(table.u32(buckets)//2):
        addr = buckets + 4 + 16*j
        word = key(addr)
        if word & 0xffffffff != 0xffffffff:
            by_key[key(addr+8)] = word >> 32
    for path in assets.files('AssetBundle/blocks', '.blk'):
        entries = sorted(grouped[int(path.stem)])
        stop = path.stat().st_size
        for offset, index in reversed(entries):
            if not 0 <= offset < stop:
                raise ValueError(f'资源区间重叠 {path} {offset}')
            ranges[index] = path, offset, stop-offset
            stop = offset
    return by_key, ranges


def render(assets, work, ids, library):
    import UnityPy
    import export_item_pixels
    import read_record
    import fast_reader
    import export_atlas
    read_record.transform = fast_reader.transform
    hasher = path_hasher(library)
    by_key, ranges = locate(assets)
    groups = defaultdict(lambda: defaultdict(set))
    references = []
    with (work/'media/条目图片路径.csv').open(encoding='utf-8-sig', newline='') as src:
        for row in csv.DictReader(src):
            if row['编号空间'] != '物品' or not row['物品名（仅限物品或图鉴同号）']:
                continue
            name = row['逻辑路径']
            path = 'Assets/MoleRes/Rel/SRes/' + name + ('' if name.lower().endswith('.png') else '.png')
            idx = by_key.get(hasher(path.encode()))
            groups[idx][path].add(row['编号'])
            if not ids or row['编号'] in ids:
                references.append((row,path))
    out = work/'icons'
    out.mkdir()
    export_atlas.OUT = out
    totals = defaultdict(int)
    seen = set()
    results = {}
    with (out/'icons.jsonl').open('w',encoding='utf8') as log:
        for idx, paths in groups.items():
            wanted = {p for p, owners in paths.items() if not ids or ids.intersection(owners)}
            if not wanted:
                continue
            nodes, textures, names = None, {}, defaultdict(list)
            base = {'record': idx}
            if idx in ranges:
                file, offset, length = ranges[idx]
                with file.open('rb') as handle:
                    handle.seek(offset)
                    raw = handle.read(length)
                base.update(block=assets.relative(file, 'AssetBundle'),offset=offset,length=length,record_sha256=hashlib.sha256(raw).hexdigest())
                nodes = read_record.decode_nodes(raw)
                if len(paths) > 1:
                    env = UnityPy.Environment()
                    for key, payload in nodes.items():
                        env.load_file(payload,name=key)
                    bundle, = [obj.read() for obj in env.objects if obj.type.name == 'AssetBundle']
                    for name, info in bundle.m_Container:
                        names[name].append((name,info.asset))
            for path in sorted(wanted):
                seen.update(paths[path])
                row = dict(base, path=path, item_ids=sorted(paths[path],key=int))
                if nodes is None:
                    row['status'] = 'missing_record'
                else:
                    try:
                        if len(paths) > 1:
                            result = export_atlas.export(str(idx), [{'规范路径':path}], names, textures, bundle, {})
                            row.update(png=result['PNG'],sha256=result['PNG_SHA256'],rgba_sha256=result['RGBA_SHA256'],width=result['PNG宽'],height=result['PNG高'],path_id=result['Sprite_PathID'])
                        else:
                            dest = out/'standalone'/f'{idx}.png'
                            dest.parent.mkdir(exist_ok=True)
                            result = export_item_pixels.export(nodes,Path(path).stem,dest)
                            row.update(result,png=dest.relative_to(out).as_posix())
                        row['status'] = 'rendered'
                    except (ValueError, KeyError) as exc:
                        row.update(status='unresolved_object',reason=str(exc))
                results[path] = row
                totals[row['status']] += 1
                log.write(json.dumps(row,ensure_ascii=False)+'\n')
    if ids and ids-seen:
        raise ValueError(f'所选物品没有具名图标引用 {sorted(ids-seen)}')
    with (out/'物品图片对照.csv').open('w',encoding='utf-8-sig',newline='') as dst:
        writer = csv.writer(dst)
        writer.writerow(['物品ID','物品名','配置字段号','配置行偏移','逻辑路径','规范路径','原资源索引','PNG文件','宽','高','PNG_SHA256','状态'])
        for source,path in references:
            r = results[path]
            writer.writerow([source['编号'],source['物品名（仅限物品或图鉴同号）'],source['字段号'],source['配置行偏移'],source['逻辑路径'],path,r['record'],r.get('png'),r.get('width'),r.get('height'),r.get('sha256'),r['status']])
    return dict(totals)
