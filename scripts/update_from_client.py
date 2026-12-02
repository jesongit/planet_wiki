#!/usr/bin/env python3
"""
星布谷地 Wiki 一键更新脚本（数据、素材与网站内容）

支持三种来源模式：
1. 从最新游戏客户端目录重建并更新网站：
   python scripts/update_from_client.py --client-dir "D:\\Program Files\\miHoYo Launcher\\games\\PetitPlanet Game"

2. 从已导出的 wiki-export 目录同步并更新网站（默认模式）：
   python scripts/update_from_client.py
   python scripts/update_from_client.py --wiki-export "D:\\code\\rea\\projects\\petitplanet\\wiki-export"

3. 从打包好的成品数据集 ZIP 同步并更新网站：
   python scripts/update_from_client.py --wiki-zip "D:\\code\\rea\\projects\\petitplanet\\PetitPlanet-1661945-wiki.zip"

常用附加参数：
  --petitplanet-dir <目录>   提取工具项目路径（默认 D:\\code\\rea\\projects\\petitplanet）
  --xxhash-library <DLL>     客户端重建时可选传入 xxhash.dll 路径
  --skip-icons               跳过物品图标 PNG 同步/重建（仅更新数据与文本时提速）
  --skip-media               跳过扩展媒体素材（图鉴/友邻/奇季/指南/展示帧）同步
  --clean-unused-media       清理 site/assets/wiki 中已不再被引用的旧素材
  --dry-run                  演练模式，仅检查与打印计划，不写入文件
"""

from __future__ import annotations

import argparse
import csv
import json
import os
import re
import shutil
import sqlite3
import subprocess
import sys
import tempfile
import zipfile
from datetime import datetime
from pathlib import Path
from typing import Iterable

PROJECT_ROOT = Path(__file__).resolve().parent.parent
DATA_SRC_DIR = PROJECT_ROOT / 'data_src'
SITE_DIR = PROJECT_ROOT / 'site'
SITE_ASSETS_DIR = SITE_DIR / 'assets'
SITE_WIKI_MEDIA_DIR = SITE_ASSETS_DIR / 'wiki'
SITE_DATA_DIR = SITE_DIR / 'data'
BUILD_SCRIPT = PROJECT_ROOT / 'scripts' / 'build_data.py'

DEFAULT_PETITPLANET_DIR = Path(r'D:\code\rea\projects\petitplanet')


def log(msg: str) -> None:
    now = datetime.now().strftime('%H:%M:%S')
    print(f'[{now}] {msg}', flush=True)


def run_cmd(cmd: list[str], cwd: Path | None = None, dry_run: bool = False) -> None:
    printable = ' '.join(f'"{c}"' if ' ' in c else c for c in cmd)
    log(f'EXEC: {printable}')
    if dry_run:
        return
    env = os.environ.copy()
    env['PYTHONUTF8'] = '1'
    result = subprocess.run(cmd, cwd=str(cwd) if cwd else None, env=env)
    if result.returncode != 0:
        raise RuntimeError(f'命令执行失败（退出码 {result.returncode}）：{printable}')


def copy_if_changed(src: Path, dst: Path, dry_run: bool = False) -> bool:
    """Copy src -> dst only when dst is missing or size/mtime differs. Returns True if copied."""
    if not src.is_file():
        return False
    if dst.is_file():
        s_stat = src.stat()
        d_stat = dst.stat()
        if s_stat.st_size == d_stat.st_size and int(s_stat.st_mtime) == int(d_stat.st_mtime):
            return False
    if not dry_run:
        dst.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(src, dst)
    return True


def detect_client_revision(client_dir: Path) -> str:
    """Best-effort detection of game client revision/version string."""
    candidates = [
        client_dir / 'PetitPlanet_Data' / 'StreamingAssets' / 'version.txt',
        client_dir / 'config.ini',
        client_dir / 'version.txt',
    ]
    for p in candidates:
        if p.is_file():
            txt = p.read_text(encoding='utf-8', errors='ignore')
            m = re.search(r'(\d{6,8})', txt)
            if m:
                return m.group(1)
    return datetime.now().strftime('%Y%m%d')


def locate_or_extract_rebuild_workspace(petitplanet_dir: Path, tmp_root: Path) -> Path:
    """
    Find a directory containing both tools/rebuild_local.py and rebuild/.
    If rebuild_local.py is packed inside PetitPlanet-*-tools.zip or rebuild-source.zip,
    extract it cleanly into tmp_root.
    """
    direct = petitplanet_dir / 'tools' / 'rebuild_local.py'
    if direct.is_file():
        return petitplanet_dir

    zip_candidates = sorted(
        list(petitplanet_dir.glob('PetitPlanet-*-tools.zip'))
        + list((petitplanet_dir / 'rebuild').glob('PetitPlanet-*-rebuild-source.zip'))
    )
    for zp in zip_candidates:
        with zipfile.ZipFile(zp, 'r') as zf:
            names = zf.namelist()
            if any(n.endswith('tools/rebuild_local.py') for n in names):
                extract_dir = tmp_root / 'rebuild_tools'
                log(f'从工具包解压重建脚本：{zp.name} -> {extract_dir}')
                zf.extractall(extract_dir)
                # Handle optional single top-level wrapper folder
                if (extract_dir / 'tools' / 'rebuild_local.py').is_file():
                    return extract_dir
                for child in extract_dir.iterdir():
                    if child.is_dir() and (child / 'tools' / 'rebuild_local.py').is_file():
                        return child

    raise FileNotFoundError(
        f'未在 {petitplanet_dir} 找到 tools/rebuild_local.py 或包含该脚本的 tools/rebuild-source ZIP。'
    )


def build_wiki_sqlite_from_rebuild(
    rebuild_out: Path,
    revision: str,
    dst_wiki_db: Path,
    dry_run: bool = False,
) -> tuple[int, int, int]:
    """
    Create/update a lightweight wiki.sqlite containing gallery_images, display_frames,
    and npc_item_preferences from a fresh client rebuild output directory.
    """
    gallery_rows = []
    media_index = rebuild_out / 'expansion' / 'media' / 'index.jsonl'
    if media_index.is_file():
        with open(media_index, encoding='utf-8') as f:
            for line in f:
                line = line.strip()
                if not line:
                    continue
                rec = json.loads(line)
                rel = (rec.get('file') or '').replace('\\', '/')
                if rel and not rel.startswith('expansion/media/'):
                    rel = f'expansion/media/{rel}'
                gallery_rows.append((
                    rec.get('domain') or '',
                    rec.get('entry_id'),
                    rec.get('field'),
                    rec.get('path') or rec.get('logical_path') or '',
                    rel or None,
                    rec.get('width'),
                    rec.get('height'),
                ))

    frame_rows = []
    frame_csv = rebuild_out / 'media' / '条目与展示图片.csv'
    if frame_csv.is_file():
        with open(frame_csv, encoding='utf-8-sig', newline='') as f:
            for idx, row in enumerate(csv.DictReader(f)):
                dom = row.get('类别') or row.get('domain') or ''
                eid = row.get('条目ID') or row.get('entry_id')
                name = row.get('名称') or row.get('name_zh') or ''
                page = row.get('页序') or row.get('page')
                rel = (row.get('图片文件') or row.get('file') or '').replace('\\', '/')
                if rel and not rel.startswith('media/'):
                    rel = f'media/{rel}'
                try:
                    eid_val = int(eid) if eid not in (None, '') else None
                except ValueError:
                    eid_val = None
                try:
                    page_val = int(page) if page not in (None, '') else None
                except ValueError:
                    page_val = None
                frame_rows.append((dom, eid_val, name, page_val, rel or None, idx))

    pref_rows = []
    pref_jsonl = rebuild_out / 'expansion' / 'records' / 'npc_preferences.jsonl'
    if pref_jsonl.is_file():
        with open(pref_jsonl, encoding='utf-8') as f:
            for line in f:
                line = line.strip()
                if not line:
                    continue
                rec = json.loads(line)
                pref_rows.append((
                    rec.get('npc_id'),
                    rec.get('npc_name') or '',
                    rec.get('level_code'),
                    rec.get('level') or '',
                    rec.get('item_id'),
                ))

    if dry_run:
        return len(gallery_rows), len(frame_rows), len(pref_rows)

    dst_wiki_db.parent.mkdir(parents=True, exist_ok=True)
    if dst_wiki_db.exists():
        dst_wiki_db.unlink()

    conn = sqlite3.connect(str(dst_wiki_db))
    cur = conn.cursor()
    cur.executescript('''
        CREATE TABLE gallery_images (
            domain TEXT,
            entry_id INTEGER,
            field INTEGER,
            logical_path TEXT,
            file TEXT,
            width INTEGER,
            height INTEGER
        );
        CREATE TABLE display_frames (
            domain TEXT,
            entry_id INTEGER,
            name_zh TEXT,
            page INTEGER,
            file TEXT,
            frame_index INTEGER
        );
        CREATE TABLE npc_item_preferences (
            npc_id INTEGER,
            npc_name TEXT,
            level_code INTEGER,
            level TEXT,
            item_id INTEGER
        );
    ''')
    cur.executemany(
        'INSERT INTO gallery_images VALUES (?, ?, ?, ?, ?, ?, ?)',
        gallery_rows,
    )
    cur.executemany(
        'INSERT INTO display_frames VALUES (?, ?, ?, ?, ?, ?)',
        frame_rows,
    )
    cur.executemany(
        'INSERT INTO npc_item_preferences VALUES (?, ?, ?, ?, ?)',
        pref_rows,
    )
    conn.commit()
    conn.close()

    cat_path = DATA_SRC_DIR / 'catalog.json'
    cat_path.write_text(
        json.dumps(
            {
                'revision': revision,
                'source': 'client_rebuild',
                'generated_at': datetime.now().isoformat(timespec='seconds'),
                'counts': {
                    'gallery_images': len(gallery_rows),
                    'display_frames': len(frame_rows),
                    'npc_item_preferences': len(pref_rows),
                },
            },
            ensure_ascii=False,
            indent=2,
        ),
        encoding='utf-8',
    )
    return len(gallery_rows), len(frame_rows), len(pref_rows)


def extract_from_client(
    client_dir: Path,
    petitplanet_dir: Path,
    work_out: Path,
    xxhash_library: Path | None,
    skip_icons: bool,
    skip_media: bool,
    dry_run: bool,
) -> Path:
    """Run petitplanet extraction pipeline against a game client installation directory."""
    if not (client_dir / 'PetitPlanet_Data').is_dir():
        raise FileNotFoundError(
            f'目录中未发现 PetitPlanet_Data：{client_dir}，请指向包含 PetitPlanet_Data 的客户端根目录。'
        )

    revision = detect_client_revision(client_dir)
    log(f'检测到客户端目录：{client_dir}（推测版本号：{revision}）')

    with tempfile.TemporaryDirectory(prefix='pp_tools_') as tmp_str:
        tools_ws = locate_or_extract_rebuild_workspace(petitplanet_dir, Path(tmp_str))
        rebuild_py = tools_ws / 'tools' / 'rebuild_local.py'

        stages = ['items', 'tables', 'library', 'topics']
        if not skip_media:
            stages.append('video')
        if not skip_icons:
            stages.append('icons')

        cmd = [sys.executable, '-B', str(rebuild_py), '--install', str(client_dir), '--output', str(work_out)]
        for st in stages:
            cmd.extend(['--stage', st])
        if xxhash_library:
            cmd.extend(['--xxhash-library', str(xxhash_library)])

        log(f'步骤 1/3：从游戏客户端重建核心数据表与素材（stages={",".join(stages)}）...')
        run_cmd(cmd, cwd=tools_ws, dry_run=dry_run)

        explore_media_py = petitplanet_dir / 'tools' / 'explore_media.py'
        if not skip_media and explore_media_py.is_file():
            media_out = work_out / 'expansion' / 'media'
            cmd_m = [
                sys.executable, '-B', str(explore_media_py),
                '--install', str(client_dir),
                '--output', str(media_out),
            ]
            if xxhash_library:
                cmd_m.extend(['--xxhash-library', str(xxhash_library)])
            log('步骤 2/3：提取非物品扩展配图（生物图鉴画廊、友邻故事/家装、奇季章节、生活指南）...')
            run_cmd(cmd_m, cwd=petitplanet_dir, dry_run=dry_run)

        explore_records_py = petitplanet_dir / 'tools' / 'explore_records.py'
        if explore_records_py.is_file():
            pref_out = work_out / 'expansion' / 'records' / 'npc_preferences.jsonl'
            if not dry_run:
                pref_out.parent.mkdir(parents=True, exist_ok=True)
            cmd_r = [
                sys.executable, '-B', str(explore_records_py),
                '--dataset', str(work_out),
                '--output', str(pref_out),
            ]
            log('步骤 3/3：提取友邻送礼喜好（npc_preferences.jsonl）...')
            run_cmd(cmd_r, cwd=petitplanet_dir, dry_run=dry_run)

    # Assemble local wiki.sqlite inside work_out/api/wiki.sqlite so sync_from_export can consume it uniformly
    api_wiki_db = work_out / 'api' / 'wiki.sqlite'
    g_cnt, f_cnt, p_cnt = build_wiki_sqlite_from_rebuild(work_out, revision, api_wiki_db, dry_run=dry_run)
    log(f'已生成扩展索引 wiki.sqlite：gallery_images={g_cnt}, display_frames={f_cnt}, npc_prefs={p_cnt}')
    return work_out


def sync_from_dataset_root(
    dataset_root: Path,
    skip_icons: bool = False,
    skip_media: bool = False,
    clean_unused_media: bool = False,
    dry_run: bool = False,
) -> dict:
    """Sync SQLite databases, item icons, and wiki media from dataset_root into this repo."""
    stats = {
        'db_copied': [],
        'icons_copied': 0,
        'icons_skipped': 0,
        'icons_missing': 0,
        'media_copied': 0,
        'media_skipped': 0,
        'media_missing': 0,
        'media_cleaned': 0,
    }

    # 1. Core databases & catalog
    file_pairs = [
        (dataset_root / 'data' / '专题查询.sqlite', DATA_SRC_DIR / '专题查询.sqlite'),
        (dataset_root / 'api' / 'wiki.sqlite', DATA_SRC_DIR / 'wiki.sqlite'),
        (dataset_root / 'catalog.json', DATA_SRC_DIR / 'catalog.json'),
        (dataset_root / 'icons' / '物品图片对照.csv', DATA_SRC_DIR / 'icons' / '物品图片对照.csv'),
    ]
    for src, dst in file_pairs:
        if src.is_file():
            changed = copy_if_changed(src, dst, dry_run=dry_run)
            if changed:
                stats['db_copied'].append(dst.name)
            log(f'同步核心文件 {dst.name}（{"已更新" if changed else "无变化"}）')
        else:
            log(f'提示：源目录未包含 {src.relative_to(dataset_root)}，保留本地现有版本')

    # 2. Item icons (referenced in 物品图片对照.csv)
    if not skip_icons:
        icon_csv = dataset_root / 'icons' / '物品图片对照.csv'
        if not icon_csv.is_file():
            icon_csv = DATA_SRC_DIR / 'icons' / '物品图片对照.csv'
        icons_src_root = dataset_root / 'icons'
        if icon_csv.is_file() and icons_src_root.is_dir():
            rel_pngs: set[str] = set()
            with open(icon_csv, encoding='utf-8-sig', newline='') as f:
                for row in csv.DictReader(f):
                    png = (row.get('PNG文件') or '').strip().replace('\\', '/')
                    if png:
                        rel_pngs.add(png)
            for rel in sorted(rel_pngs):
                src = icons_src_root / rel
                if not src.is_file():
                    stats['icons_missing'] += 1
                    continue
                dst = SITE_ASSETS_DIR / rel
                if copy_if_changed(src, dst, dry_run=dry_run):
                    stats['icons_copied'] += 1
                else:
                    stats['icons_skipped'] += 1
            log(
                f'物品图标同步完成：共 {len(rel_pngs)} 项'
                f'（更新 {stats["icons_copied"]}，跳过 {stats["icons_skipped"]}，缺失 {stats["icons_missing"]}）'
            )
    else:
        log('已跳过物品图标同步（--skip-icons）')

    # 3. Wiki-export gallery_images & display_frames
    if not skip_media:
        wiki_db = dataset_root / 'api' / 'wiki.sqlite'
        if not wiki_db.is_file():
            wiki_db = DATA_SRC_DIR / 'wiki.sqlite'
        if wiki_db.is_file():
            conn = sqlite3.connect(str(wiki_db))
            referenced: set[str] = set()
            for tbl in ('gallery_images', 'display_frames'):
                try:
                    for (rel,) in conn.execute(f'SELECT DISTINCT file FROM "{tbl}" WHERE file IS NOT NULL'):
                        if rel:
                            referenced.add(rel.strip().replace('\\', '/'))
                except sqlite3.OperationalError:
                    pass
            conn.close()

            for rel in sorted(referenced):
                src = dataset_root / rel
                if not src.is_file():
                    stats['media_missing'] += 1
                    continue
                dst = SITE_WIKI_MEDIA_DIR / rel
                if copy_if_changed(src, dst, dry_run=dry_run):
                    stats['media_copied'] += 1
                else:
                    stats['media_skipped'] += 1

            if clean_unused_media and SITE_WIKI_MEDIA_DIR.is_dir():
                expected_abs = {(SITE_WIKI_MEDIA_DIR / r).resolve() for r in referenced}
                for existing in list(SITE_WIKI_MEDIA_DIR.rglob('*')):
                    if existing.is_file() and existing.resolve() not in expected_abs:
                        if not dry_run:
                            existing.unlink()
                        stats['media_cleaned'] += 1

            log(
                f'扩展素材同步完成：共引用 {len(referenced)} 项'
                f'（更新 {stats["media_copied"]}，跳过 {stats["media_skipped"]}，'
                f'缺失 {stats["media_missing"]}，清理 {stats["media_cleaned"]}）'
            )
        else:
            log('未找到 wiki.sqlite，跳过扩展素材同步')
    else:
        log('已跳过扩展素材同步（--skip-media）')

    return stats


def iter_asset_paths(obj) -> Iterable[str]:
    """Recursively yield all asset relative paths (starting with 'assets/') inside JSON data."""
    if isinstance(obj, str):
        if obj.startswith('assets/'):
            yield obj
    elif isinstance(obj, list):
        for item in obj:
            yield from iter_asset_paths(item)
    elif isinstance(obj, dict):
        for val in obj.values():
            yield from iter_asset_paths(val)


def verify_site_outputs() -> tuple[int, list[str]]:
    """Parse every site/data/*.json and verify all referenced asset files exist on disk."""
    json_files = sorted(SITE_DATA_DIR.glob('*.json'))
    total_refs = 0
    missing: list[str] = []
    seen_refs: set[str] = set()
    for jf in json_files:
        data = json.loads(jf.read_text(encoding='utf-8'))
        for rel in iter_asset_paths(data):
            total_refs += 1
            if rel in seen_refs:
                continue
            seen_refs.add(rel)
            if not (SITE_DIR / rel).is_file():
                missing.append(f'{jf.name}: {rel}')
    return len(seen_refs), missing


def load_meta_counts() -> dict:
    meta_path = SITE_DATA_DIR / 'meta.json'
    if not meta_path.is_file():
        return {}
    try:
        return json.loads(meta_path.read_text(encoding='utf-8')).get('counts', {})
    except Exception:
        return {}


def main() -> int:
    parser = argparse.ArgumentParser(
        description='根据最新《星布谷地》游戏客户端或 wiki-export 数据集一键更新数据、素材与网站内容'
    )
    src_group = parser.add_mutually_exclusive_group()
    src_group.add_argument(
        '--client-dir',
        type=Path,
        help='游戏客户端安装根目录（包含 PetitPlanet_Data），将自动运行提取脚本再同步并构建网站',
    )
    src_group.add_argument(
        '--wiki-export',
        type=Path,
        help=f'已导出的 wiki-export 数据集目录（默认：{DEFAULT_PETITPLANET_DIR / "wiki-export"}）',
    )
    src_group.add_argument(
        '--wiki-zip',
        type=Path,
        help='成品数据集 ZIP 路径（如 PetitPlanet-1661945-wiki.zip）',
    )

    parser.add_argument(
        '--petitplanet-dir',
        type=Path,
        default=DEFAULT_PETITPLANET_DIR,
        help=f'PetitPlanet 提取脚本项目目录（默认：{DEFAULT_PETITPLANET_DIR}）',
    )
    parser.add_argument(
        '--rebuild-output',
        type=Path,
        help='使用 --client-dir 时保存中间提取结果的目录（默认使用临时目录）',
    )
    parser.add_argument(
        '--xxhash-library',
        type=Path,
        help='客户端重建阶段可选传入的 xxhash.dll 路径',
    )
    parser.add_argument('--skip-icons', action='store_true', help='跳过物品图标同步/提取')
    parser.add_argument('--skip-media', action='store_true', help='跳过扩展配图与视频帧同步/提取')
    parser.add_argument('--clean-unused-media', action='store_true', help='删除 site/assets/wiki 中不再被引用的旧文件')
    parser.add_argument('--dry-run', action='store_true', help='演练模式，不实际修改磁盘文件')
    args = parser.parse_args()

    before_counts = load_meta_counts()

    log('=== 星布谷地 Wiki 更新流程启动 ===')
    if args.dry_run:
        log('注意：当前为 --dry-run 演练模式，不会实际写入文件')

    if args.client_dir:
        client_dir = args.client_dir.resolve()
        if args.rebuild_output:
            work_out = args.rebuild_output.resolve()
            dataset_root = extract_from_client(
                client_dir=client_dir,
                petitplanet_dir=args.petitplanet_dir.resolve(),
                work_out=work_out,
                xxhash_library=args.xxhash_library,
                skip_icons=args.skip_icons,
                skip_media=args.skip_media,
                dry_run=args.dry_run,
            )
            sync_from_dataset_root(
                dataset_root=dataset_root,
                skip_icons=args.skip_icons,
                skip_media=args.skip_media,
                clean_unused_media=args.clean_unused_media,
                dry_run=args.dry_run,
            )
        else:
            with tempfile.TemporaryDirectory(prefix='pp_client_rebuild_') as tmp_dir:
                dataset_root = extract_from_client(
                    client_dir=client_dir,
                    petitplanet_dir=args.petitplanet_dir.resolve(),
                    work_out=Path(tmp_dir) / 'export',
                    xxhash_library=args.xxhash_library,
                    skip_icons=args.skip_icons,
                    skip_media=args.skip_media,
                    dry_run=args.dry_run,
                )
                sync_from_dataset_root(
                    dataset_root=dataset_root,
                    skip_icons=args.skip_icons,
                    skip_media=args.skip_media,
                    clean_unused_media=args.clean_unused_media,
                    dry_run=args.dry_run,
                )
    elif args.wiki_zip:
        zp = args.wiki_zip.resolve()
        if not zp.is_file():
            raise FileNotFoundError(f'找不到指定的 ZIP：{zp}')
        with tempfile.TemporaryDirectory(prefix='pp_wiki_zip_') as tmp_dir:
            tmp_path = Path(tmp_dir)
            log(f'正在解压成品数据包：{zp.name} ...')
            if not args.dry_run:
                with zipfile.ZipFile(zp, 'r') as zf:
                    zf.extractall(tmp_path)
            dataset_root = tmp_path
            if not (dataset_root / 'catalog.json').is_file():
                for child in tmp_path.iterdir():
                    if child.is_dir() and (child / 'catalog.json').is_file():
                        dataset_root = child
                        break
            sync_from_dataset_root(
                dataset_root=dataset_root,
                skip_icons=args.skip_icons,
                skip_media=args.skip_media,
                clean_unused_media=args.clean_unused_media,
                dry_run=args.dry_run,
            )
    else:
        export_dir = (args.wiki_export or (args.petitplanet_dir / 'wiki-export')).resolve()
        if not export_dir.is_dir():
            raise FileNotFoundError(f'找不到 wiki-export 目录：{export_dir}')
        log(f'从数据集目录同步：{export_dir}')
        sync_from_dataset_root(
            dataset_root=export_dir,
            skip_icons=args.skip_icons,
            skip_media=args.skip_media,
            clean_unused_media=args.clean_unused_media,
            dry_run=args.dry_run,
        )

    # Rebuild site/data/*.json
    log('正在重建网站数据（scripts/build_data.py）...')
    run_cmd([sys.executable, str(BUILD_SCRIPT)], cwd=PROJECT_ROOT, dry_run=args.dry_run)

    if not args.dry_run:
        unique_assets, missing = verify_site_outputs()
        after_counts = load_meta_counts()
        log(f'数据校验通过：共校验 {unique_assets:,} 个唯一素材引用，缺失 {len(missing)} 项')
        if missing:
            for m in missing[:10]:
                log(f'  [缺失素材] {m}')
            if len(missing) > 10:
                log(f'  ... 另有 {len(missing) - 10} 项未列出')

        diffs = []
        for k in sorted(set(before_counts) | set(after_counts)):
            b = before_counts.get(k)
            a = after_counts.get(k)
            if b != a:
                diffs.append(f'{k}: {b} -> {a}')
        if diffs:
            log('本次数据计数变更：')
            for d in diffs:
                log(f'  - {d}')
        else:
            log('本次数据计数与上次一致（无增减）。')

    log('=== 更新完成 ===')
    return 0


if __name__ == '__main__':
    try:
        sys.exit(main())
    except Exception as exc:
        log(f'错误：{exc}')
        sys.exit(1)
