#!/usr/bin/env python3
"""从本地《星布谷地》客户端完整更新网站数据和素材。

python scripts/update_from_client.py --client-dir "D:\\Program Files\\miHoYo Launcher\\games\\PetitPlanet Game"

仅以客户端为导入来源。解析源码随项目提供，不读取成品数据集、补充包或旧缓存。
先在临时目录提取和生成，校验通过后发布；不会把提取失败当作成功更新。
Python 3.11+；依赖见 scripts/requirements-client.txt，另需 PATH 中的 GCC 和 FFmpeg。
"""
from __future__ import annotations

import argparse
from contextlib import closing
import csv
from datetime import datetime
import hashlib
import importlib.util
import json
import os
from pathlib import Path, PurePosixPath
import shutil
import sqlite3
import subprocess
import sys
import tempfile
from typing import Iterable

from client_tools.source.tools.client_layout import ClientLayout

PROJECT_ROOT = Path(__file__).resolve().parent.parent
DATA_SRC_DIR = PROJECT_ROOT / 'data_src'
SITE_DIR = PROJECT_ROOT / 'public'
SITE_DATA_DIR = SITE_DIR / 'data'
SITE_ASSETS_DIR = SITE_DIR / 'assets'
SITE_WIKI_MEDIA_DIR = SITE_ASSETS_DIR / 'wiki'
MEDIA_ARCHIVE_DIR = PROJECT_ROOT / 'media_archive'
TOOLS_DIR = PROJECT_ROOT / 'scripts/client_tools'
BUILD_SCRIPT = PROJECT_ROOT / 'scripts/build_data.py'
MEDIA_SCRIPT = PROJECT_ROOT / 'scripts/extract_client_media.py'


def log(message):
    print(f'[{datetime.now():%H:%M:%S}] {message}', flush=True)


def run_cmd(command, cwd=None, dry_run=False):
    log('EXEC: ' + subprocess.list2cmdline([str(p) for p in command]))
    if not dry_run:
        env = os.environ.copy()
        env['PYTHONUTF8'] = '1'
        subprocess.run([str(p) for p in command], cwd=cwd, env=env, check=True)


def file_sha256(path):
    with Path(path).open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()


def copy_if_changed(source, target, dry_run=False):
    source, target = Path(source), Path(target)
    if not source.is_file():
        raise FileNotFoundError(source)
    if target.is_file() and source.stat().st_size == target.stat().st_size and file_sha256(source) == file_sha256(target):
        return False
    if not dry_run:
        target.parent.mkdir(parents=True, exist_ok=True)
        temporary = target.with_name(target.name + '.client-tmp')
        shutil.copyfile(source, temporary)
        os.replace(temporary, target)
    return True


def safe_relative_path(name):
    name = str(name).replace('\\', '/')
    path = PurePosixPath(name)
    if not name or path.is_absolute() or '..' in path.parts or ':' in name:
        raise ValueError(f'不安全的资源路径：{name}')
    return Path(*path.parts)


def detect_client_revision(client_dir):
    return str(ClientLayout(client_dir).revision)


def find_xxhash_library(requested=None):
    if requested:
        return Path(requested).resolve(strict=True)
    if importlib.util.find_spec('xxhash'):
        return None
    roots = {Path(os.environ.get('SCOOP', str(Path.home() / 'scoop'))), Path('D:/Scoop')}
    for root in roots:
        candidates = sorted((root / 'apps/wireshark').glob('*/xxhash.dll'), reverse=True)
        for path in candidates:
            if path.is_file():
                return path.resolve()
    raise RuntimeError('缺少 xxhash：请安装 scripts/requirements-client.txt，或传入 --xxhash-library <xxhash.dll>')


def preflight(client_dir, library):
    client_dir = Path(client_dir).resolve(strict=True)
    layout = ClientLayout(client_dir)
    layout.verify()
    log(f'生效资源目录：{layout.version_dir or layout.base}')
    if not (client_dir / 'UnityPlayer.dll').is_file():
        raise FileNotFoundError('客户端缺少 UnityPlayer.dll，无法解码资源块')
    missing = [name for name in ('UnityPy', 'PIL', 'numpy', 'lz4', 'capstone', 'pefile') if not importlib.util.find_spec(name)]
    if missing:
        raise RuntimeError(f'当前 Python 缺少依赖：{", ".join(missing)}；请安装 scripts/requirements-client.txt')
    for executable in ('gcc', 'ffmpeg'):
        if not shutil.which(executable):
            raise RuntimeError(f'PATH 中找不到 {executable}')
    return client_dir, str(layout.revision), find_xxhash_library(library)


def build_wiki_sqlite_from_rebuild(output, revision, provenance=None):
    """Build gallery and preference indices from this run's client records only."""
    data = output / 'data'
    index = output / 'client-media/client-media.jsonl'
    scopes = {189: ('生物图鉴', 0, {11}), 725: ('生活指南', 1, {3, 8, 13}),
              681: ('友邻故事', 0, {5}), 433: ('友邻家装', 0, {1}), 700: ('奇季章节', 0, {6, 7})}
    gallery = []
    for line in index.read_text(encoding='utf8').splitlines():
        entry = json.loads(line)
        if not entry.get('file'):
            continue
        for source in entry.get('sources', [entry]):
            if source.get('package', 'ed') != 'ed':
                continue
            slot = int(source['slot'])
            field = int(source['field'])
            if slot not in scopes or field not in scopes[slot][2]:
                continue
            # id is read directly from the matching config row by the scanner.
            eid = source.get('entry_id', source.get('id'))
            if eid is None:
                raise ValueError(f'媒体引用缺少条目编号：{source}')
            gallery.append((scopes[slot][0], eid, field, entry['logical_path'],
                            'client/' + entry['file'], entry.get('width'), entry.get('height')))
    frames = []
    with (output / 'media/条目与展示图片.csv').open(encoding='utf-8-sig', newline='') as stream:
        for number, row in enumerate(csv.DictReader(stream)):
            rel = row.get('图片文件', '').replace('\\', '/')
            if rel:
                rel = rel if rel.startswith('media/') else 'media/' + rel
                if not (output / safe_relative_path(rel)).is_file():
                    raise FileNotFoundError(f'展示帧未输出：{rel}')
                domain = row.get('编号空间') or row.get('类别')
                if not domain:
                    raise ValueError('展示帧索引缺少编号空间')
                frames.append((domain, int(row['条目ID']), row.get('条目名') or row.get('名称', ''), int(row['页序']) if row.get('页序') else None, rel, number))
    # Preferences are nested NPC + items records; flatten every explicit item relation.
    prefs = []
    for line in (output / 'npc-preferences.jsonl').read_text(encoding='utf8').splitlines():
        row = json.loads(line)
        for item in row['items']:
            prefs.append((row['npc']['id'], row['npc']['name_zh'], row['level_code'], row['level_label_zh'], item['id']))
    db_path = data / 'wiki.sqlite'
    with closing(sqlite3.connect(db_path)) as db:
        db.executescript('''
            CREATE TABLE gallery_images(domain TEXT, entry_id INTEGER, field INTEGER, logical_path TEXT, file TEXT, width INTEGER, height INTEGER);
            CREATE TABLE display_frames(domain TEXT, entry_id INTEGER, name_zh TEXT, page INTEGER, file TEXT, frame_index INTEGER);
            CREATE TABLE npc_item_preferences(npc_id INTEGER, npc_name TEXT, level_code INTEGER, level TEXT, item_id INTEGER);
        ''')
        db.executemany('INSERT INTO gallery_images VALUES(?,?,?,?,?,?,?)', sorted(set(gallery)))
        db.executemany('INSERT INTO display_frames VALUES(?,?,?,?,?,?)', frames)
        db.executemany('INSERT INTO npc_item_preferences VALUES(?,?,?,?,?)', prefs)
        if db.execute('PRAGMA integrity_check').fetchone() != ('ok',):
            raise ValueError('客户端扩展数据库完整性检查失败')
        db.commit()
    counts = dict(gallery_images=len(set(gallery)), display_frames=len(frames), npc_item_preferences=len(prefs))
    (data / 'catalog.json').write_text(json.dumps({'revision': revision, 'source': 'client', 'counts': counts, **(provenance or {})}, ensure_ascii=False, indent=2), encoding='utf8')
    return counts


def extract_from_client(client_dir, output, library=None, dry_run=False):
    commands = [
        [sys.executable, '-B', '-X', 'utf8', TOOLS_DIR / 'tools/rebuild_local.py', '--install', client_dir, '--output', output],
        [sys.executable, '-B', '-X', 'utf8', MEDIA_SCRIPT, '--install', client_dir, '--raw-dir', output / 'data/raw', '--output', output / 'client-media', '--tools-dir', TOOLS_DIR, '--icons-dir', output / 'icons'],
        [sys.executable, '-B', '-X', 'utf8', TOOLS_DIR / 'tools/explore_records.py', '--dataset', output, '--output', output / 'npc-preferences.jsonl'],
    ]
    if library:
        for command in commands[:2]:
            command.extend(['--xxhash-library', library])
    for number, command in enumerate(commands, 1):
        log(f'客户端提取 {number}/{len(commands)}')
        run_cmd(command, cwd=PROJECT_ROOT, dry_run=dry_run)
    if not dry_run:
        report = json.loads((output / 'report.json').read_bytes())
        build_wiki_sqlite_from_rebuild(output, str(report['revision']),
                                      {key: report[key] for key in ('client_source', 'source_sha256')})


def stage_client_outputs(output, stage, client):
    """Construct a fresh site without consulting old imported data or image indices."""
    stage_data = stage / 'data_src'
    stage_public = stage / 'public'
    shutil.copytree(output / 'data', stage_data)
    (stage_data / 'icons').mkdir()
    for path in (output / 'icons').iterdir():
        if path.is_file() and path.suffix in ('.csv', '.json', '.jsonl'):
            shutil.copyfile(path, stage_data / 'icons' / path.name)
    shutil.copyfile(output / 'client-media/client-media.jsonl', stage_data / 'client-media.jsonl')
    shutil.copyfile(output / 'report.json', stage_data / 'client-report.json')
    run_cmd([sys.executable, '-B', '-X', 'utf8', PROJECT_ROOT / 'scripts/derive_island_creatures.py',
             '--install', client, '--data-dir', stage_data], cwd=PROJECT_ROOT)
    # Only the icon index belongs under data_src; PNGs are public assets.
    for path in (output / 'icons').rglob('*.png'):
        copy_if_changed(path, stage_public / 'assets' / path.relative_to(output / 'icons'))
    shutil.copytree(output / 'client-media', stage_public / 'assets/wiki/client')
    for path in (output / 'media').rglob('*'):
        if path.is_file() and path.suffix.lower() in ('.jpg', '.jpeg', '.png', '.webp'):
            copy_if_changed(path, stage_public / 'assets/wiki/media' / path.relative_to(output / 'media'))
    run_cmd([sys.executable, '-B', '-X', 'utf8', BUILD_SCRIPT, '--data-dir', stage_data, '--public-dir', stage_public], cwd=PROJECT_ROOT)
    meta, _ = verify_client_coverage(stage_data, stage_public)
    manifest = json.loads((stage_data / 'metadata-manifest.json').read_bytes())
    if manifest['dataVersion'] != meta['dataVersion']:
        raise ValueError('暂存清单与网站元数据版本不一致')
    # Publication overlays public/ and moves every data_src entry, including the manifest.
    extra = {p.name for p in SITE_DATA_DIR.glob('*.json')} - {'events.json', 'meta.json'} - manifest['dataVersion']['files'].keys()
    if extra:
        raise ValueError(f'发布目标含本次元数据版本未收录的数据文件：{sorted(extra)}')
    references, missing = verify_site_outputs(stage_public)
    if missing:
        raise RuntimeError(f'网站素材校验失败（{len(missing)} 项）：' + '; '.join(missing[:10]))
    log(f'新生成数据校验通过：{references:,} 个唯一素材引用，缺失 0 项')
    return stage_data, stage_public


def verify_client_coverage(data_dir, public_dir):
    """Reject structurally empty or partial exports while recording absent client assets."""
    data_dir, public_dir = Path(data_dir), Path(public_dir)
    meta = json.loads((public_dir / 'data/meta.json').read_text(encoding='utf8'))
    catalog = json.loads((data_dir / 'catalog.json').read_text(encoding='utf8'))
    report = json.loads((data_dir / 'client-report.json').read_text(encoding='utf8'))
    media = json.loads((public_dir / 'assets/wiki/client/client-media-summary.json').read_text(encoding='utf8'))
    revision = str(catalog['revision'])
    if str(meta.get('revision')) != revision or str(report.get('revision')) != revision:
        raise ValueError('生成数据版本与本次客户端提取版本不一致')
    if meta.get('clientData', {}).get('source') != 'data_src/raw':
        raise ValueError('网站数据缺少本次客户端原始表来源标记')
    for name in ('appearance', 'furniture', 'creatures', 'recipes', 'neighbors', 'guides', 'codex'):
        if not meta.get('counts', {}).get(name, 0):
            raise ValueError(f'客户端提取结构异常：{name} 没有生成条目')
    if (media.get('failures') or media.get('sample_limit') is not None
            or not media.get('files') or not media.get('logical_paths')
            or report.get('icons', {}).get('rendered', 0) < 1):
        raise ValueError('本次客户端资源未完整解码或误用了限量抽样')
    missing = media.get('statuses', {}).get('missing_record', 0) + report.get('icons', {}).get('missing_record', 0)
    if missing:
        log(f'客户端未收录的配置资源引用：界面图 {media["statuses"].get("missing_record", 0)}、物品图 {report["icons"].get("missing_record", 0)}；保留在本次索引，不编造图片。')
    return meta, media


def iter_asset_paths(obj) -> Iterable[str]:
    if isinstance(obj, str):
        if obj.startswith('assets/') and not obj.lower().startswith('assets/moleres/'):
            yield obj
    elif isinstance(obj, list):
        for child in obj:
            yield from iter_asset_paths(child)
    elif isinstance(obj, dict):
        for child in obj.values():
            yield from iter_asset_paths(child)


def verify_site_outputs(public_dir=None):
    public = Path(public_dir) if public_dir else SITE_DIR
    seen, missing = set(), []
    for path in sorted((public / 'data').glob('*.json')):
        for rel in iter_asset_paths(json.loads(path.read_text(encoding='utf8'))):
            if rel not in seen:
                seen.add(rel)
                if not (public / safe_relative_path(rel)).is_file():
                    missing.append(f'{path.name}: {rel}')
    return len(seen), missing


def publish_client_outputs(stage_data, stage_public):
    """Publish a validated run and restore the previous site on an I/O failure."""
    stage_data, stage_public = Path(stage_data), Path(stage_public)
    if not stage_data.is_dir() or not stage_public.is_dir():
        raise FileNotFoundError('客户端发布缺少已验证的暂存数据或网站目录')
    site_files = sorted(path for path in stage_public.rglob('*') if path.is_file())
    data_entries = sorted(stage_data.iterdir())
    if not site_files or not data_entries:
        raise ValueError('客户端发布目录为空')
    if SITE_DIR.parent.resolve() != DATA_SRC_DIR.parent.resolve():
        raise ValueError('网站与数据目录必须位于同一发布卷')
    backup = Path(tempfile.mkdtemp(prefix='.planet-publish-backup-', dir=SITE_DIR.parent)).resolve()
    actions = []
    copied = 0
    temporary = None
    try:
        for path in site_files:
            relative = path.relative_to(stage_public)
            target = SITE_DIR / relative
            if target.is_file() and path.stat().st_size == target.stat().st_size and file_sha256(path) == file_sha256(target):
                continue
            target.parent.mkdir(parents=True, exist_ok=True)
            temporary = target.with_name(target.name + '.client-tmp')
            shutil.copyfile(path, temporary)
            old = backup / 'public' / relative if target.exists() else None
            if old:
                old.parent.mkdir(parents=True, exist_ok=True)
                os.replace(target, old)
            actions.append((target, old))
            os.replace(temporary, target)
            temporary = None
            copied += 1
        DATA_SRC_DIR.mkdir(parents=True, exist_ok=True)
        for path in data_entries:
            target = DATA_SRC_DIR / path.name
            old = backup / 'data_src' / path.name if target.exists() else None
            if old:
                old.parent.mkdir(parents=True, exist_ok=True)
                os.replace(target, old)
            actions.append((target, old))
            shutil.move(str(path), str(target))
    except BaseException as error:
        if temporary and temporary.exists():
            temporary.unlink()
        failures = []
        for target, old in reversed(actions):
            try:
                if target.is_dir():
                    shutil.rmtree(target)
                elif target.exists():
                    target.unlink()
                if old and old.exists():
                    target.parent.mkdir(parents=True, exist_ok=True)
                    os.replace(old, target)
            except OSError as rollback_error:
                failures.append(f'{target}: {rollback_error}')
        if failures:
            raise RuntimeError(f'发布失败且回滚未完成，旧文件保留于 {backup}：{failures[:5]}') from error
        shutil.rmtree(backup)
        raise
    else:
        try:
            shutil.rmtree(backup)
        except OSError as error:
            log(f'发布成功；旧文件备份清理失败，保留在 {backup}：{error}')
    log(f'发布完成：更新 {copied:,} 个网站文件')


def archive_unused_media(path):
    """Move an unreferenced file to media_archive, keeping its public/ path.

    The archive stays out of git (see .gitignore) so future client updates or
    data revisions can still reach the image locally without bloating deploys.
    """
    relative = path.relative_to(SITE_DIR)
    target = MEDIA_ARCHIVE_DIR / relative
    if target.is_file():
        if file_sha256(path) == file_sha256(target):
            path.unlink()
            return
        target.unlink()
    target.parent.mkdir(parents=True, exist_ok=True)
    try:
        os.replace(path, target)
    except OSError:
        shutil.move(str(path), str(target))


def clean_unused_wiki_media():
    referenced = set()
    for path in SITE_DATA_DIR.glob('*.json'):
        referenced.update(iter_asset_paths(json.loads(path.read_text(encoding='utf8'))))
    expected = {(SITE_DIR / safe_relative_path(rel)).resolve() for rel in referenced}
    # Cleanup is restricted to namespaces owned by this importer. Other wiki
    # assets may be referenced directly by pages or maintained by the user.
    wiki = SITE_WIKI_MEDIA_DIR.resolve()
    archived = 0
    for namespace in ('client', 'media'):
        root = (wiki / namespace).resolve()
        if not root.is_relative_to(wiki):
            raise ValueError(f'清理目标越界：{root}')
        if not root.is_dir():
            continue
        for path in root.rglob('*'):
            resolved = path.resolve()
            if not resolved.is_relative_to(root):
                raise ValueError(f'清理目标越界：{path}')
            if path.is_file() and path.suffix.lower() in {'.png', '.jpg', '.jpeg', '.webp'} and resolved not in expected:
                archive_unused_media(path)
                archived += 1
    log(f'归档未引用旧素材：{archived} 项 -> {MEDIA_ARCHIVE_DIR}')
    return archived


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('--client-dir', type=Path, required=True, help='客户端安装目录，包含 PetitPlanet_Data')
    parser.add_argument('--xxhash-library', type=Path, help='可选 XXH3 动态库；默认 Python xxhash 或本机 Wireshark DLL')
    parser.add_argument('--clean-unused-media', action='store_true', help='成功发布后将不再被引用的旧扩展素材归档到 media_archive（不删除）')
    parser.add_argument('--dry-run', action='store_true', help='检查客户端、版本和依赖并显示完整提取计划，不写入项目文件')
    args = parser.parse_args()
    client, revision, library = preflight(args.client_dir, args.xxhash_library)
    log(f'客户端版本：{revision}；唯一数据来源：{client}')
    if args.dry_run:
        extract_from_client(client, Path('<temporary-client-run>'), library, dry_run=True)
        log('随后生成新数据、校验图片引用，通过后发布并更新本地原始表。')
        return 0
    root = Path(tempfile.mkdtemp(prefix='planet-client-update-')).resolve()
    try:
        output = root / 'client'
        extract_from_client(client, output, library)
        stage_data, stage_public = stage_client_outputs(output, root / 'site', client)
        publish_client_outputs(stage_data, stage_public)
    except BaseException:
        log(f'失败现场与提取报告已保留：{root}；下次仍从客户端重新提取，不自动复用。')
        raise
    else:
        if root.parent != Path(tempfile.gettempdir()).resolve() or not root.name.startswith('planet-client-update-'):
            raise ValueError(f'临时清理目录不符合预期：{root}')
        shutil.rmtree(root)
    references, missing = verify_site_outputs()
    if missing:
        raise RuntimeError(f'发布后素材校验失败：{missing[:10]}')
    if args.clean_unused_media:
        clean_unused_wiki_media()
    log(f'客户端更新完成：{references:,} 个唯一素材引用；HTML 请运行 pnpm build 生成。')
    return 0


if __name__ == '__main__':
    try:
        sys.exit(main())
    except Exception as error:
        log(f'更新失败：{error}')
        sys.exit(1)
