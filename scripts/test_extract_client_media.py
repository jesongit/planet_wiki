"""Independent synthetic tests; no game install, previous export, or audit data needed."""
import gzip
import importlib.util
import json
import struct
import sys
import tempfile
import types
import unittest
from pathlib import Path
from unittest.mock import patch

SPEC = importlib.util.spec_from_file_location("extract_client_media", Path(__file__).with_name("extract_client_media.py"))
media = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(media)


class ReferenceTests(unittest.TestCase):
    def test_normalize_all_scopes_without_revision_or_id_lists(self):
        for path in ("UISprite/Load/SeasonCodexS1/art", "UISprite/UI/button.png",
                     "UISprite/World/map", "UISprite/Npc/Head/face"):
            logical, canonical, image = media.normalize_path(path)
            self.assertEqual(logical, path)
            self.assertTrue(canonical.startswith(media.PREFIX))
            self.assertTrue(canonical.endswith(".png"))
            self.assertTrue(image)
        self.assertIsNone(media.normalize_path("UISprite/../outside"))
        self.assertIsNone(media.normalize_path("ordinary prose and text"))
        self.assertFalse(media.normalize_path("UIPrefab/Menu/Panel")[2])

    def test_scan_gzip_plain_and_nested_sources(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            raw = root / "data/raw"
            raw.mkdir(parents=True)
            row = dict(i=3, offset=12345, fields={"0": 42},
                       textCandidates={"17": "UISprite/Codex/old"},
                       text={"17": "UISprite/Codex/current", "8": ["UISprite/Head/a", {"image": "UISprite/World/b"}]})
            with gzip.open(raw / "ed-96.jsonl.gz", "wt", encoding="utf-8") as target:
                target.write(json.dumps(row) + "\n")
            # gzip wins over a duplicate plain table.
            (raw / "ed-96.jsonl").write_text(json.dumps(dict(row, text={"17": "UISprite/obsolete"})), encoding="utf-8")
            (raw / "ed_login-7.jsonl").write_text(json.dumps(dict(i=0, offset=8, fields={"4": "Assets/MoleRes/Rel/SRes/UISprite/Login/a.png"})), encoding="utf-8")
            rows = list(media.scan_references(root))
            self.assertEqual(len(rows), 4)
            selected = next(r for r in rows if r["field"] == 17)
            self.assertEqual(selected["logical_path"], "UISprite/Codex/current")
            self.assertEqual((selected["slot"], selected["row"], selected["offset"]), (96, 3, 12345))
            self.assertEqual(selected["source_offset"], 12345)
            nested = next(r for r in rows if r["logical_path"] == "UISprite/World/b")
            self.assertEqual(nested["nested"], ["1", "image"])
            login = next(r for r in rows if r["package"] == "ed_login")
            self.assertEqual(login["logical_path"], "UISprite/Login/a.png")
            self.assertEqual(login["path"], media.PREFIX + "UISprite/Login/a.png")

    def test_aggregate_keeps_all_ids_and_guide_id_field(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            rows = [dict(i=i, offset=100+i, fields={"0": i, "1": 901+i},
                         text={"3": "UISprite/Guide/shared"}) for i in (1, 2)]
            (root / "ed-725.jsonl").write_text("\n".join(map(json.dumps, rows)), encoding="utf-8")
            result = media.aggregate_references(media.scan_references(root))
            self.assertEqual(len(result), 1)
            self.assertEqual([r["id"] for r in result[0]["sources"]], [902, 903])
            self.assertEqual([r["offset"] for r in result[0]["sources"]], [101, 102])
            self.assertTrue(all(r["id_field"] == 1 for r in result[0]["sources"]))

    def test_no_raw_tables_fails_instead_of_reading_old_index(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            (root / "client-media.jsonl").write_text('{}\n', encoding="utf-8")
            with self.assertRaises(FileNotFoundError):
                list(media.scan_references(root))


class PixelTests(unittest.TestCase):
    def test_r16_preserves_all_bits_and_unity_vertical_orientation(self):
        texture = types.SimpleNamespace(m_TextureFormat=9, m_Width=2, m_Height=2,
                                        get_image_data=lambda: struct.pack("<4H", 1, 257, 32769, 65535))
        image, metadata = media.texture_pixels(texture)
        self.assertEqual(image.mode, "I;16")
        self.assertEqual(struct.unpack("<4H", image.tobytes()), (32769, 65535, 1, 257))
        self.assertEqual(metadata["representation"], "grayscale16")
        with tempfile.TemporaryDirectory() as temporary:
            path = Path(temporary) / "png/test.png"
            digest = media.save_verified_png(image, path)
            self.assertEqual(len(digest), 64)
            from PIL import Image
            with Image.open(path) as decoded:
                self.assertEqual(decoded.mode, "I;16")
                self.assertEqual(decoded.tobytes(), image.tobytes())

    def test_r16_corrupt_dimensions_fail(self):
        texture = types.SimpleNamespace(m_TextureFormat=9, m_Width=2, m_Height=2,
                                        get_image_data=lambda: b"\x00\x01")
        with self.assertRaises(ValueError):
            media.texture_pixels(texture)

    def test_transparent_rgba_canvas_is_preserved(self):
        from PIL import Image
        texture = types.SimpleNamespace(m_TextureFormat=4, image=Image.new("RGBA", (4, 3)))
        image, metadata = media.texture_pixels(texture)
        self.assertEqual(image.size, (4, 3))
        self.assertEqual(metadata["representation"], "rgba8")
        with tempfile.TemporaryDirectory() as temporary:
            media.save_verified_png(image, Path(temporary) / "transparent.png")

    def test_exact_container_required_even_when_names_match(self):
        from PIL import Image
        path = media.PREFIX + "UISprite/World/test.png"
        texture = types.SimpleNamespace(m_TextureFormat=4, m_Name="test", image=Image.new("RGBA", (3, 2)))
        asset = types.SimpleNamespace(path_id=77, type=types.SimpleNamespace(name="Texture2D"), read=lambda: texture)
        info = types.SimpleNamespace(asset=types.SimpleNamespace(type=asset.type, deref=lambda: asset))
        bundle = types.SimpleNamespace(type=types.SimpleNamespace(name="AssetBundle"), read=lambda: types.SimpleNamespace(m_Container=[(path, info)]))
        env = types.SimpleNamespace(objects=[bundle, asset], load_file=lambda *a, **k: None)
        reader = types.SimpleNamespace(decode_nodes=lambda _: {"payload": b"fake"})
        with patch.dict(sys.modules, UnityPy=types.SimpleNamespace(Environment=lambda: env)):
            with tempfile.TemporaryDirectory() as temporary:
                out = Path(temporary)
                other_path = media.PREFIX + "UISprite/Other/test.png"
                result = media.resolve_record(b"raw", {path, other_path}, 18, out, reader, None)
                self.assertTrue((out / result[path]["file"]).is_file())
                self.assertEqual(result[path]["path_id"], "77")
                self.assertIsNone(result[other_path]["file"])
                self.assertIn("exact container", result[other_path]["reason"])
                self.assertEqual(result[other_path]["status"], "unresolved_object")
                bypass = media.resolve_record(b"raw", {other_path}, 18, out, reader, None,
                                              {path.casefold(): path})
                self.assertTrue(bypass[path]["file"])
                self.assertIsNone(bypass[other_path]["file"])


class IconReuseTests(unittest.TestCase):
    def setUp(self):
        from PIL import Image
        self.temporary = tempfile.TemporaryDirectory()
        self.addCleanup(self.temporary.cleanup)
        self.root = Path(self.temporary.name)
        self.icons = self.root / "current-icons"
        self.icons.mkdir()
        source = self.icons / "standalone/5.png"
        source.parent.mkdir()
        Image.new("RGBA", (3, 2), (17, 25, 33, 255)).save(source)
        self.path = media.PREFIX + "UISprite/Item/test.png"
        self.resource_sha = "a" * 64
        self.row = dict(status="rendered", record=5, path=self.path, path_id="-77",
                        png="standalone/5.png", width=3, height=2, object_name="test", **{"class": "Texture2D"},
                        sha256=media.hashlib.sha256(source.read_bytes()).hexdigest(),
                        record_sha256=self.resource_sha)
        self.output = self.root / "out"

    def test_verified_current_icon_reuses_normal_filename(self):
        (self.icons / "icons.jsonl").write_text(json.dumps(self.row) + "\n", encoding="utf-8")
        candidates = media.load_item_icon_index(self.icons)
        self.assertEqual(len(candidates[self.path.casefold()]), 1)
        result = media.reuse_item_icon(self.row, self.path, 5, self.resource_sha, self.icons, self.output)
        self.assertEqual(result["file"], media.png_filename(self.path, 5, -77))
        self.assertEqual(result["resolution"], "current_run_item_icon")
        self.assertIsNone(result["container"])
        self.assertEqual((self.output / result["file"]).read_bytes(), (self.icons / self.row["png"]).read_bytes())
        self.assertEqual(result["path_id"], "-77")

    def test_corrupt_png_or_mismatched_source_record_cannot_reuse(self):
        for row, current_hash in ((dict(self.row, sha256="0" * 64), self.resource_sha),
                                  (self.row, "b" * 64),
                                  (dict(self.row, status="unresolved_object"), self.resource_sha),
                                  (dict(self.row, record=6), self.resource_sha)):
            with self.subTest(row=row, current_hash=current_hash):
                self.assertIsNone(media.reuse_item_icon(row, self.path, 5, current_hash, self.icons, self.output))
        self.assertFalse(self.output.exists())

    def test_missing_explicit_index_never_reads_an_old_index(self):
        old = self.root / "public/assets/wiki/icons"
        old.mkdir(parents=True)
        (old / "icons.jsonl").write_text(json.dumps(self.row), encoding="utf-8")
        self.assertEqual(dict(media.load_item_icon_index(self.icons)), {})
        self.assertEqual(dict(media.load_item_icon_index(None)), {})

    def test_reused_record_still_resolves_missing_index_container(self):
        from unittest.mock import Mock
        raw_dir = self.root / "raw"
        raw_dir.mkdir()
        missing = media.PREFIX + "UISprite/Other/missing.png"
        (raw_dir / "ed-96.jsonl").write_text(json.dumps(dict(i=0, offset=9, fields={"0": 1},
            text={"17": self.path, "18": missing})), encoding="utf-8")
        install = self.root / "install"
        assets = install / "PetitPlanet_Data/StreamingAssets/AssetBundle"
        block = assets / "blocks/1.blk"
        block.parent.mkdir(parents=True)
        (assets.parent / "res_revision.json").write_text('{"revision":1}')
        raw = b"current source record"
        block.write_bytes(raw)
        self.row["record_sha256"] = media.hashlib.sha256(raw).hexdigest()
        (self.icons / "icons.jsonl").write_text(json.dumps(self.row), encoding="utf-8")
        nodes = {"serialized": missing.upper().encode()}
        decoder = Mock(return_value=nodes)
        modules = {"rebuild_local": types.SimpleNamespace(prepare=lambda *args: None),
                   "read_record": types.SimpleNamespace(decode_nodes=decoder),
                   "fast_reader": types.SimpleNamespace(transform=lambda x: x),
                   "explore_media": types.SimpleNamespace(),
                   "icons": types.SimpleNamespace(locate=lambda _: ({0: 5}, {5: (block, 0, len(raw))}),
                       path_hasher=lambda _: lambda path: 0 if path.decode() == self.path else 1)}
        resolver = Mock(return_value={missing: {"file": "png/bypass.png", "path_id": "88"}})
        with patch.dict(sys.modules, modules), patch.object(sys, "path", list(sys.path)), patch.object(media, "resolve_record", resolver):
            summary = media.extract(install, raw_dir, self.root / "tools", self.output, icons_dir=self.icons)
        decoder.assert_called_once_with(raw)
        resolver.assert_called_once()
        self.assertEqual(resolver.call_args.args[1], set())
        self.assertEqual(resolver.call_args.kwargs["decoded_nodes"], nodes)
        self.assertEqual(summary["failures"], 0)
        self.assertEqual(summary["item_icon_reuse"]["paths"], 1)
        self.assertEqual(summary["item_icon_reuse"]["records_loaded_for_bypass"], 1)
        self.assertEqual(summary["container_bypass_paths"], 1)
        rows = [json.loads(line) for line in (self.output / "client-media.jsonl").read_text().splitlines()]
        self.assertEqual(next(r for r in rows if r["path"] == self.path)["resolution"], "current_run_item_icon")
        self.assertEqual(next(r for r in rows if r["path"] == missing)["resolution"], "exact_container_bypass")

    def test_bypass_prefilter_retains_case_insensitive_full_paths(self):
        path = self.path
        other = media.PREFIX + "UISprite/Other/test.png"
        unicode_path = media.PREFIX + "UISprite/Item/Äpfel.png"
        unmatched = {p.casefold(): p for p in (path, other, unicode_path)}
        nodes = {"file": b"\x00" + path.upper().encode() + b"\x00" + unicode_path.upper().encode()}
        possible = media.possible_container_bypasses(nodes, unmatched)
        self.assertEqual(set(possible.values()), {path, unicode_path})


class FailureTests(unittest.TestCase):
    def test_cli_fails_on_decode_errors_unless_explicitly_overridden(self):
        import io
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            install, raw, tools = root / "install", root / "raw", root / "tools"
            for directory in (install, raw, tools):
                directory.mkdir()
            arguments = ["extract_client_media.py", "--install", str(install), "--raw-dir", str(raw),
                         "--tools-dir", str(tools), "--output", str(root / "output")]
            with patch.object(media, "extract", return_value={"failures": 1}), patch("sys.stdout", new_callable=io.StringIO), patch("sys.stderr", new_callable=io.StringIO):
                with patch.object(sys, "argv", arguments):
                    with self.assertRaises(SystemExit) as failure:
                        media.main()
                    self.assertEqual(failure.exception.code, 1)
                with patch.object(sys, "argv", arguments + ["--allow-unresolved-objects"]):
                    media.main()


if __name__ == "__main__":
    unittest.main()
