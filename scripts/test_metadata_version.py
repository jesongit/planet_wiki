import hashlib
import json
from datetime import datetime, timezone
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from metadata_version import build_data_version, compute_metadata_hash, write_manifest


class MetadataVersionTests(unittest.TestCase):
    def test_canonical_hash_is_independent_of_insertion_order(self):
        expected = hashlib.sha256(b'a.json\n123\nb.json\n456\n').hexdigest()
        files = {'b.json': '456', 'a.json': '123'}
        self.assertEqual(compute_metadata_hash(files), expected)
        self.assertEqual(compute_metadata_hash(dict(reversed(files.items()))), expected)

    def test_version_hashes_exact_bytes_and_excludes_events_meta_and_time(self):
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            payload = b'{"id":1}\r\n'
            (root / 'items.json').write_bytes(payload)
            game = dict(version=None, revision='42', branch=None, platform=None)
            now = datetime(2026, 12, 1, tzinfo=timezone.utc)
            first = build_data_version(root, game, {}, now=now)
            for name in ('meta.json', 'events.json'):
                (root / name).write_bytes(b'{}')
            second = build_data_version(root, game, {}, now=now.replace(day=2))
            self.assertEqual(first['files'], {'items.json': hashlib.sha256(payload).hexdigest()})
            self.assertEqual(first['metadataHash'], compute_metadata_hash(first['files']))
            self.assertEqual(first['id'], '42-' + first['metadataHash'][:12])
            self.assertEqual(second, dict(first, generatedAt='2026-12-02T00:00:00Z'))
            (root / 'items.json').write_bytes(payload.replace(b'\r\n', b'\n'))
            self.assertNotEqual(build_data_version(root, game, {}, now=now)['id'], first['id'])

    def test_manifest_copies_version_and_hashes_relative_inputs(self):
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / 'icons').mkdir()
            name = 'icons/物品图片对照.csv'
            (root / name).write_bytes(b'input')
            version = {'id': '42-test'}
            write_manifest(root, [Path(name)], version)
            self.assertEqual(json.loads((root / 'metadata-manifest.json').read_bytes()),
                             dict(dataVersion=version, inputs={name: hashlib.sha256(b'input').hexdigest()}))
