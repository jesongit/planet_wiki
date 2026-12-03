"""Rebuild wiki tables and assets from the installed client using bundled parser source."""
from __future__ import annotations
import argparse
import csv
import hashlib
import json
import os
from pathlib import Path, PureWindowsPath
import re
import shutil
import subprocess
import sys
import tempfile

KIT = Path(__file__).resolve().parents[1] / 'rebuild'
SOURCE = KIT.parent / 'source'
OLD = r'D:\Program Files\miHoYo Launcher\games\PetitPlanet Game'
ART = Path('.ai/artifacts')
STAGES = ('items', 'tables', 'library', 'topics', 'video', 'icons')
sys.dont_write_bytecode = True


def sha(path):
    with path.open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()


def prepare(install, work):
    """Create a private parser workspace, adapting only literal installation paths."""
    hashes = {}
    for source in sorted(SOURCE.rglob('*.py')):
        relative = source.relative_to(SOURCE)
        dest = work / relative
        dest.parent.mkdir(parents=True, exist_ok=True)
        text = source.read_text(encoding='utf-8-sig')
        pattern = r"r'" + re.escape(OLD) + r"([^']*)'"
        text = re.sub(pattern, lambda m: repr(str(install.joinpath(*PureWindowsPath(m[1].lstrip('\\')).parts))), text)
        dest.write_text(text, encoding='utf8')
        hashes[relative.as_posix()] = sha(source)
    if not hashes:
        raise FileNotFoundError(f'Bundled parser source missing: {SOURCE}')
    return hashes


def rebuild(args, work):
    install = args.install
    stream = install / 'PetitPlanet_Data/StreamingAssets'
    revision = json.loads((stream / 'res_revision.json').read_text(encoding='utf-8-sig'))
    hashes = prepare(install, work)
    art = work / ART
    sys.path[:0] = [str(p) for p in (work / 'tools', art / 'catalog', art / 'icon-reader', art / 'icon-speed', art / 'icon-atlas', KIT)]
    # Coverage is measured from this installation, never from a frozen release dataset.
    import obb_inventory
    coverage = {}
    obb_inventory.export_tables(coverage)
    obb_inventory.export_cs(coverage)
    (art / 'catalog/obb_coverage.json').write_text(json.dumps(coverage, ensure_ascii=False), encoding='utf8')
    selected = set(args.stage or STAGES)
    report = {'revision': revision['revision'], 'branch': revision.get('branch'), 'stages': sorted(selected),
              'source_sha256': {name: sha(stream / 'GenerateAssets' / name) for name in ('ed.obb', 'ed_login.obb', 'cs.obb')},
              'parser_sha256': hashes}

    def run(script, *arguments):
        rel = Path('tools') / script if '/' not in script else ART / script
        print(f'Running {rel}', flush=True)
        subprocess.run([sys.executable, '-B', '-X', 'utf8', str(work / rel), *map(str, arguments)], cwd=work, check=True)

    def copy_outputs(source, target):
        target.mkdir(parents=True, exist_ok=True)
        for path in source.iterdir():
            if path.suffix in ('.csv', '.json'):
                shutil.copyfile(path, target / path.name)

    (art / 'content').mkdir(exist_ok=True)
    run('export_item_index.py')
    copy_outputs(art / 'content', work / 'data/items')
    if 'tables' in selected:
        run('wiki_tables.py')
    if 'library' in selected:
        run('wiki_library.py')
    if 'items' in selected or 'video' in selected:
        run('index_content.py', install, art / 'content')
        copy_outputs(art / 'content', work / 'data/items')
    if 'topics' in selected:
        for script in ('export_ecology.py', 'recipes/export_recipes.py', 'sources-shop/导出.py', 'join_item_sources.py', 'dataset_relations.py', 'export_gardening.py', 'wiki_topics.py'):
            run(script)
        run('wiki_topics.py', '--story')
        for source, target in [('ecology', 'ecology'), ('recipes', 'cooking'), ('sources-shop', 'sources'), ('relations', 'lookup')]:
            copy_outputs(art / source, work / 'data' / target)
        run('localize_symbolic.py')
        subprocess.run([sys.executable, '-B', '-c', 'import package_data; package_data.build_db()'], cwd=work / 'tools', check=True)
    if 'icons' in selected or 'video' in selected:
        run('media_paths.py')
    if 'video' in selected:
        run('media_video.py', stream / 'GenerateAssets/VideoAssets', work / 'media/video')
        with (work / 'media/video/coverage.csv').open(encoding='utf-8-sig', newline='') as handle:
            failed = [row for row in csv.DictReader(handle) if row['status'] not in {'decoded', 'black_only'}]
        if failed:
            raise ValueError(f'视频解码失败：{len(failed)} 项，见 media/video/coverage.csv')
        run('media_video_refs.py')
        run('media_link_frames.py')
    if 'icons' in selected:
        (work / 'item-icons').mkdir(exist_ok=True)
        import icons
        report['icons'] = icons.render(stream / 'AssetBundle', work, set(), args.xxhash_library)
        if report['icons'].get('unresolved_object'):
            raise ValueError(f'物品图标解码失败：{report["icons"]["unresolved_object"]} 项')
    if 'topics' in selected:
        import quests
        from quest_assets import hybrid_flower_tag
        import shop
        import trackers
        assets = trackers.catalogue(install)
        for folder, datasets in (
            ('gardening', {'hybrid-flower-tag': [hybrid_flower_tag(install)]}),
            ('quests', quests.parse(install)),
            ('shop', shop.parse(install, assets=assets)),
            ('trackers', {'achievement-trackers': trackers.parse(install, assets=assets)}),
        ):
            dest = work / 'data' / folder
            dest.mkdir(exist_ok=True)
            for name, records in datasets.items():
                with (dest / f'{name}.jsonl').open('w', encoding='utf8', newline='\n') as output:
                    for record in records:
                        output.write(json.dumps(record, ensure_ascii=False, separators=(',', ':')) + '\n')
    (work / 'report.json').write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding='utf8')
    return report


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--install', type=Path, required=True)
    parser.add_argument('--output', type=Path, required=True)
    parser.add_argument('--stage', choices=STAGES, action='append')
    parser.add_argument('--xxhash-library', type=Path)
    args = parser.parse_args()
    args.install = args.install.resolve(strict=True)
    output = args.output.resolve()
    if output.exists() or output.is_relative_to(args.install):
        parser.error('输出须为安装目录以外的新目录')
    if sys.flags.optimize:
        parser.error('请移除 -O；结构与完整性检查需要 Python 断言')
    output.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix='.planet-rebuild-', dir=output.parent) as temporary:
        work = Path(temporary) / 'result'
        work.mkdir()
        previous = Path.cwd()
        try:
            os.chdir(work)
            result = rebuild(args, work)
        finally:
            # The decoder worker inherits this workspace as its Windows CWD;
            # close it before renaming or deleting the directory.
            decoder = sys.modules.get('fast_reader')
            if decoder is not None:
                decoder._close()
            os.chdir(previous)
        work.rename(output)
    print(json.dumps(result, ensure_ascii=False, indent=2))


if __name__ == '__main__':
    main()
