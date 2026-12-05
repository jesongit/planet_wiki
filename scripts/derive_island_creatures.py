"""Join island item references to habitats. CLI refreshes the scene-name source from the client."""
import argparse
import gzip
import json
from pathlib import Path
import sys
import tempfile

from client_tools.source.tools.client_layout import ClientLayout


def attach_creatures(islands, habitats):
    path = 'data_src/ecology/habitats.csv'
    habitat_rows = {int(row['物品编号']): number for number, row in enumerate(habitats, 2)}
    for island in islands:
        island['creatures'] = [
            dict(itemId=iid, creatureId=iid, derivedFrom=[f'{path}#row={habitat_rows[iid]}'],
                 field=field, confidence='关联')
            for field, items in island.get('itemIdsByField', {}).items()
            for item in items if (iid := item['itemId']) in habitat_rows
        ]


def export_scene_names(install, data):
    from client_tools.tools import rebuild_local
    import UnityPy

    layout = ClientLayout(install)
    report = json.loads((data / 'client-report.json').read_bytes())
    if rebuild_local.sha(layout.obb('ed.obb')) != report['source_sha256']['ed.obb']:
        raise ValueError('安装包与 data_src 的 ed.obb 不匹配')
    with gzip.open(data / 'raw/ed-667.jsonl.gz', 'rt', encoding='utf8') as rows:
        targets = {json.loads(line)['fields']['16'] for line in rows}
    scenes = {}
    with tempfile.TemporaryDirectory() as directory:
        work = Path(directory)
        rebuild_local.prepare(install, work)
        art = work / rebuild_local.ART
        sys.path[:0] = [str(art / 'icon-reader'), str(art / 'icon-speed')]
        import fast_reader
        import read_record
        read_record.transform = fast_reader.transform
        for block in range(52, 84):
            package = f'AssetBundle/blocks/00/{block:08}.blk'
            for cab, buf in read_record.decode_nodes(layout.resource(package).read_bytes()).items():
                for obj in UnityPy.load(buf).objects:
                    if obj.class_id != 1208:
                        continue
                    raw = obj.get_raw_data()
                    payload = raw[4:4 + int.from_bytes(raw[:4], 'little')]
                    if not payload.startswith(b'{') or b'"realSceneId"' not in payload:
                        continue
                    doc = json.loads(payload)
                    if 'realSceneId' in doc and doc.get('id') in targets:
                        scenes[doc['id']] = dict(id=doc['id'], name=doc['name'],
                            evidence=dict(package=package, cab=cab, pathID=obj.path_id,
                                          offset=obj.byte_start + 4, field='name', confidence='配置'))
            if targets == scenes.keys():
                break
    if missing := targets - scenes.keys():
        raise ValueError(f'缺少场景配置 {sorted(missing)}')
    path = data / 'raw/island-scenes.jsonl'
    path.write_text(''.join(json.dumps(scenes[k], ensure_ascii=False) + '\n' for k in sorted(scenes)),
                    encoding='utf8')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--install', type=Path, required=True)
    parser.add_argument('--data-dir', type=Path, default=Path('data_src'))
    args = parser.parse_args()
    export_scene_names(args.install.resolve(strict=True), args.data_dir)
