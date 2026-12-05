"""客户端安装包和热更清单的回归测试。"""
import csv
import hashlib
import json
from pathlib import Path
import tempfile
import unittest

from client_tools.source.tools.client_layout import ClientLayout
from update_from_client import preflight


class ClientLayoutTests(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.game = Path(temporary.name)
        data = self.game / 'PetitPlanet_Data'
        self.base = data / 'StreamingAssets'
        self.hot = data / 'Persistent'
        self.version = self.hot / 'versions/6985709'
        self.base.mkdir(parents=True)
        self.write_revision(self.base, 10)

    def write_revision(self, directory, number, branch='live'):
        directory.mkdir(parents=True, exist_ok=True)
        (directory / 'res_revision.json').write_text(json.dumps(dict(branch=branch, revision=number)))

    def write_manifest(self, directory, entries, name='res_versions.json'):
        with (directory / name).open('w', newline='') as stream:
            writer = csv.writer(stream)
            writer.writerow(['FilePath', 'md5', 'FileSize'])
            for path, raw in entries.items():
                writer.writerow([path, hashlib.md5(raw).hexdigest(), len(raw)])

    def test_base_only(self):
        layout = ClientLayout(self.game)
        self.assertEqual(layout.revision, 10)
        self.assertIsNone(layout.version_dir)
        self.assertEqual(layout.obb('ed.obb'), self.base / 'GenerateAssets/ed.obb')

    def test_older_equal_and_other_branch(self):
        for number, branch in [(9, 'live'), (10, 'live'), (11, 'test')]:
            with self.subTest(number=number, branch=branch):
                self.write_revision(self.version, number, branch)
                self.assertIsNone(ClientLayout(self.game).version_dir)

    def test_newer_and_block_priority(self):
        self.write_revision(self.version, 11)
        paths = ['AssetBundle/blocks/00/' + name + '.blk' for name in ('changed', 'same', 'removed')]
        self.write_manifest(self.base, dict.fromkeys(paths, b'old'))
        self.write_manifest(self.version, {paths[1]: b'old', paths[0]: b'res'})
        self.write_manifest(self.version, {paths[0]: b'data'}, 'data_versions.json')
        for root, path, value in [(self.base, k, b'old') for k in paths] + [(self.hot, paths[0], b'data')]:
            (root / path).parent.mkdir(exist_ok=True, parents=True)
            (root / path).write_bytes(value)
        layout = ClientLayout(self.game)
        self.assertEqual(layout.revision, 11)
        self.assertEqual(layout.revision_path.parent, self.version)
        self.assertEqual(set(layout.files('AssetBundle/blocks', '.blk')), {self.hot / paths[0], self.base / paths[1]})
        self.assertEqual(layout.block('changed.blk'), self.hot / paths[0])
        with self.assertRaises(FileNotFoundError):
            layout.resource(paths[2])

    def test_preflight_missing_changed_obb(self):
        self.write_revision(self.version, 11)
        key = 'GenerateAssets/ed.obb'
        self.write_manifest(self.base, {key: b'old'})
        self.write_manifest(self.version, {key: b'new'})
        (self.base / key).parent.mkdir()
        (self.base / key).write_bytes(b'old')
        with self.assertRaisesRegex(FileNotFoundError, 'ed.obb'):
            preflight(self.game, None)

    def test_preflight_rejects_wrong_bytes_of_same_size(self):
        self.write_revision(self.version, 11)
        entries = {name: b'abc' for name in ('AssetBundle/0.blk', 'GenerateAssets/ed.obb',
                                              'GenerateAssets/ed_login.obb', 'GenerateAssets/cs.obb')}
        self.write_manifest(self.base, {})
        self.write_manifest(self.version, entries)
        for name in entries:
            path = self.hot / name
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(b'bad' if name.endswith('/ed.obb') else b'abc')
        with self.assertRaisesRegex(ValueError, '摘要.*ed.obb'):
            preflight(self.game, None)
