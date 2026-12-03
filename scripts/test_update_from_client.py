"""Regression checks for the client-only update pipeline."""
import contextlib
import csv
import io
import json
import os
from pathlib import Path
import sqlite3
import tempfile
import unittest
from unittest.mock import patch

import update_from_client as updater


class UpdateTests(unittest.TestCase):
    def test_equal_size_and_timestamp_still_compares_content(self):
        with tempfile.TemporaryDirectory() as temp:
            src, dst = Path(temp) / 'src', Path(temp) / 'dst'
            src.write_bytes(b'new')
            dst.write_bytes(b'old')
            os.utime(dst, ns=(src.stat().st_atime_ns, src.stat().st_mtime_ns))
            self.assertTrue(updater.copy_if_changed(src, dst))
            self.assertEqual(dst.read_bytes(), b'new')
            self.assertFalse(updater.copy_if_changed(src, dst))

    def test_actual_revision_file_has_priority(self):
        with tempfile.TemporaryDirectory() as temp:
            client = Path(temp)
            revision = client / 'PetitPlanet_Data/StreamingAssets/res_revision.json'
            revision.parent.mkdir(parents=True)
            revision.write_text(json.dumps({'revision': 1234567}), encoding='utf8')
            self.assertEqual(updater.detect_client_revision(client), '1234567')
            revision.write_text('{}', encoding='utf8')
            with self.assertRaises(ValueError):
                updater.detect_client_revision(client)

    def test_only_client_source_is_accepted(self):
        for option in ('--wiki-export', '--wiki-zip', '--audit-zip', '--petitplanet-dir'):
            with patch('sys.argv', ['update', '--client-dir', 'game', option, 'other']), contextlib.redirect_stderr(io.StringIO()):
                with self.assertRaises(SystemExit) as error:
                    updater.main()
                self.assertEqual(error.exception.code, 2)

    def test_unsafe_resource_paths_are_rejected(self):
        for path in ('../escape.png', '/absolute.png', 'C:/absolute.png', 'assets/../escape.png'):
            with self.assertRaises(ValueError):
                updater.safe_relative_path(path)

    def test_unity_evidence_is_not_a_public_asset_url(self):
        self.assertEqual(list(updater.iter_asset_paths({
            'url': 'assets/wiki/client/png/example.png',
            'container': 'assets/moleres/rel/sres/uisprite/example.png',
        })), ['assets/wiki/client/png/example.png'])

    def test_fresh_stage_does_not_fall_back_to_old_public_assets(self):
        with tempfile.TemporaryDirectory() as temp:
            public = Path(temp)
            (public / 'data').mkdir()
            (public / 'data/creatures.json').write_text(json.dumps({'icon': 'assets/missing.png'}), encoding='utf8')
            count, missing = updater.verify_site_outputs(public)
            self.assertEqual(count, 1)
            self.assertEqual(missing, ['creatures.json: assets/missing.png'])

    def test_nested_preferences_and_gallery_source_fields(self):
        with tempfile.TemporaryDirectory() as temp:
            output = Path(temp)
            for directory in ('data', 'client-media', 'media'):
                (output / directory).mkdir()
            entry = {'logical_path': 'UISprite/example', 'file': 'png/image.png', 'width': 128, 'height': 256,
                     'sources': [{'slot': 681, 'field': 5, 'id': 1010}, {'slot': 725, 'field': 13, 'id': 71}]}
            (output / 'client-media/client-media.jsonl').write_text(json.dumps(entry), encoding='utf8')
            (output / 'npc-preferences.jsonl').write_text(json.dumps({
                'npc': {'id': 1010, 'name_zh': '友邻'}, 'items': [{'id': 1001}, {'id': 1002}],
                'level_code': 1, 'level_label_zh': '喜爱'}), encoding='utf8')
            frame = output / 'media/video/frames/example.jpg'
            frame.parent.mkdir(parents=True)
            frame.write_bytes(b'frame')
            with (output / 'media/条目与展示图片.csv').open('w', encoding='utf-8-sig', newline='') as stream:
                writer = csv.writer(stream)
                writer.writerow(['编号空间', '条目ID', '条目名', '页序', '图片文件', '帧号', '视频源路径', '配置行偏移'])
                writer.writerow(['生活指南', 71, '装修指南', 1, 'video/frames/example.jpg', 10, 'GenerateAssets/VideoAssets/example.usm', 100])
            counts = updater.build_wiki_sqlite_from_rebuild(output, '1234567')
            self.assertEqual(counts['npc_item_preferences'], 2)
            with contextlib.closing(sqlite3.connect(output / 'data/wiki.sqlite')) as db:
                self.assertEqual(db.execute('SELECT domain,entry_id,field,file FROM gallery_images ORDER BY entry_id').fetchall(),
                                 [('生活指南', 71, 13, 'client/png/image.png'), ('友邻故事', 1010, 5, 'client/png/image.png')])
                self.assertEqual(db.execute('SELECT item_id FROM npc_item_preferences ORDER BY item_id').fetchall(), [(1001,), (1002,)])
                self.assertEqual(db.execute('SELECT domain,entry_id,name_zh,page,file FROM display_frames').fetchall(), [('生活指南', 71, '装修指南', 1, 'media/video/frames/example.jpg')])

    def test_coverage_rejects_empty_client_export_and_sample(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            data, public = root / 'data_src', root / 'public'
            data.mkdir()
            (public / 'data').mkdir(parents=True)
            (public / 'assets/wiki/client').mkdir(parents=True)
            counts = {name: 1 for name in ('appearance', 'furniture', 'creatures', 'recipes', 'neighbors', 'guides', 'codex')}
            (data / 'catalog.json').write_text(json.dumps({'revision': '123'}), encoding='utf8')
            (data / 'client-report.json').write_text(json.dumps({'revision': 123, 'icons': {'rendered': 1}}), encoding='utf8')
            meta = {'revision': '123', 'counts': counts, 'clientData': {'source': 'data_src/raw'}}
            (public / 'data/meta.json').write_text(json.dumps(meta), encoding='utf8')
            summary = {'files': 1, 'logical_paths': 2, 'failures': 0, 'sample_limit': None, 'statuses': {'missing_record': 1}}
            path = public / 'assets/wiki/client/client-media-summary.json'
            path.write_text(json.dumps(summary), encoding='utf8')
            with contextlib.redirect_stdout(io.StringIO()):
                updater.verify_client_coverage(data, public)
            meta['counts']['codex'] = 0
            (public / 'data/meta.json').write_text(json.dumps(meta), encoding='utf8')
            with self.assertRaisesRegex(ValueError, 'codex'):
                updater.verify_client_coverage(data, public)
            meta['counts']['codex'] = 1
            (public / 'data/meta.json').write_text(json.dumps(meta), encoding='utf8')
            summary['sample_limit'] = 10
            path.write_text(json.dumps(summary), encoding='utf8')
            with self.assertRaisesRegex(ValueError, '抽样'):
                updater.verify_client_coverage(data, public)

    def test_publish_restores_site_and_data_after_midway_failure(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            site, data = root / 'public', root / 'data_src'
            stage_site, stage_data = root / 'stage-public', root / 'stage-data'
            for directory in (site, data, stage_site, stage_data):
                directory.mkdir()
            (site / 'old.json').write_bytes(b'old')
            (stage_site / 'old.json').write_bytes(b'new')
            (stage_site / 'fresh.png').write_bytes(b'new image')
            (data / 'one').mkdir()
            (data / 'one/old').write_bytes(b'old data')
            (stage_data / 'one').mkdir()
            (stage_data / 'one/new').write_bytes(b'new data')
            (stage_data / 'two').mkdir()
            original_move = updater.shutil.move
            def fail_second_move(src, dst, *args, **kwargs):
                if str(src).endswith('two'):
                    raise OSError('simulated locked file')
                return original_move(src, dst, *args, **kwargs)
            with patch.object(updater, 'SITE_DIR', site), patch.object(updater, 'DATA_SRC_DIR', data), patch.object(updater.shutil, 'move', side_effect=fail_second_move):
                with self.assertRaisesRegex(OSError, 'simulated locked file'):
                    updater.publish_client_outputs(stage_data, stage_site)
            self.assertEqual((site / 'old.json').read_bytes(), b'old')
            self.assertFalse((site / 'fresh.png').exists())
            self.assertEqual((data / 'one/old').read_bytes(), b'old data')
            self.assertFalse((data / 'one/new').exists())
            self.assertFalse((data / 'two').exists())

    def test_extraction_failure_preserves_diagnostics_and_does_not_publish(self):
        with tempfile.TemporaryDirectory() as temp:
            run = Path(temp) / 'planet-client-update-test'
            run.mkdir()
            with patch('sys.argv', ['update', '--client-dir', 'game']), patch.object(updater, 'preflight', return_value=(Path('game'), '1234567', None)), patch.object(updater.tempfile, 'mkdtemp', return_value=str(run)), patch.object(updater, 'extract_from_client', side_effect=RuntimeError('decode failed')), patch.object(updater, 'publish_client_outputs') as publish, contextlib.redirect_stdout(io.StringIO()):
                with self.assertRaisesRegex(RuntimeError, 'decode failed'):
                    updater.main()
                publish.assert_not_called()
            self.assertTrue(run.exists())

    def test_cleanup_archives_unused_media_without_touching_referenced(self):
        with tempfile.TemporaryDirectory() as temp:
            public = Path(temp)
            archive = Path(temp) / 'archive'
            media = public / 'assets/wiki'
            data = public / 'data'
            data.mkdir()
            for rel in ('client/used.png', 'client/obsolete.png', 'expansion/obsolete.png', 'client/summary.json'):
                target = media / rel
                target.parent.mkdir(parents=True, exist_ok=True)
                target.write_bytes(b'png-' + rel.encode())
            (data / 'extra.json').write_text(json.dumps({'image': 'assets/wiki/client/used.png'}), encoding='utf8')
            with patch.object(updater, 'SITE_DIR', public), patch.object(updater, 'SITE_DATA_DIR', data), patch.object(updater, 'SITE_WIKI_MEDIA_DIR', media), patch.object(updater, 'MEDIA_ARCHIVE_DIR', archive), contextlib.redirect_stdout(io.StringIO()):
                self.assertEqual(updater.clean_unused_wiki_media(), 1)
            self.assertTrue((media / 'client/used.png').exists())
            self.assertTrue((media / 'client/summary.json').exists())
            self.assertFalse((media / 'client/obsolete.png').exists())
            self.assertTrue((media / 'expansion/obsolete.png').exists())
            self.assertEqual((archive / 'assets/wiki/client/obsolete.png').read_bytes(), b'png-client/obsolete.png')

    def test_cleanup_archive_dedupes_identical_and_overwrites_changed(self):
        with tempfile.TemporaryDirectory() as temp:
            public = Path(temp)
            archive = Path(temp) / 'archive'
            media = public / 'assets/wiki/client'
            media.mkdir(parents=True)
            (media / 'same.png').write_bytes(b'identical')
            (media / 'changed.png').write_bytes(b'new-version')
            archive.mkdir()
            (archive / 'assets/wiki/client').mkdir(parents=True)
            (archive / 'assets/wiki/client/same.png').write_bytes(b'identical')
            (archive / 'assets/wiki/client/changed.png').write_bytes(b'old-version')
            with patch.object(updater, 'SITE_DIR', public), patch.object(updater, 'SITE_DATA_DIR', public / 'data'), patch.object(updater, 'SITE_WIKI_MEDIA_DIR', public / 'assets/wiki'), patch.object(updater, 'MEDIA_ARCHIVE_DIR', archive), contextlib.redirect_stdout(io.StringIO()):
                self.assertEqual(updater.clean_unused_wiki_media(), 2)
            self.assertFalse((media / 'same.png').exists())
            self.assertEqual((archive / 'assets/wiki/client/same.png').read_bytes(), b'identical')
            self.assertEqual((archive / 'assets/wiki/client/changed.png').read_bytes(), b'new-version')


if __name__ == '__main__':
    unittest.main()
