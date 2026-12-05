#!/usr/bin/env python3
"""Extract installed client images referenced by freshly rebuilt raw configuration.

No previous export or audit archive is read. Optional --icons-dir explicitly
reuses verified PNGs from this same rebuild's item icon stage. --raw-dir
accepts the current rebuild root or its data/raw directory. --output is the
client media root (published as public/assets/wiki/client); index file values
are relative to that root. The tools directory contains tools/ and rebuild/.
"""
from __future__ import annotations

import argparse
import gc
import gzip
import hashlib
import importlib
import json
import re
import sys
import tempfile
from collections import Counter, defaultdict
from pathlib import Path

PREFIX = "Assets/MoleRes/Rel/SRes/"
ROOTS = {"uisprite", "uiprefab", "entity", "avatar", "data", "level", "scene",
         "audioassets", "generateassets", "vfx", "anim", "art", "effect",
         "sound", "video", "moleres", "ui"}
PATH_PATTERN = re.compile(r"^(?:[A-Za-z][\w@ .-]*/)+[\w@{},. -]+$", re.UNICODE)
TABLE_PATTERN = re.compile(r"^(ed(?:_login)?)-(\d+)\.jsonl(?:\.gz)?$")


def normalize_path(value):
    """Return (logical, canonical, image candidate), rejecting unsafe paths."""
    if not isinstance(value, str):
        return None
    value = value.replace("\\", "/")
    if not PATH_PATTERN.fullmatch(value) or ".." in value.split("/"):
        return None
    logical = value[len(PREFIX):] if value.casefold().startswith(PREFIX.casefold()) else value
    root = logical.removeprefix("Assets/").split("/")[0].casefold()
    if root not in ROOTS:
        return None
    image = root == "uisprite" or logical.lower().endswith((".png", ".jpg", ".jpeg", ".tga", ".dds"))
    canonical = value if value.startswith("Assets/") else PREFIX + logical
    if image and not Path(canonical).suffix:
        canonical += ".png"
    return logical, canonical, image


def string_values(value, trail=()):
    if isinstance(value, str):
        yield trail, value
    elif isinstance(value, dict):
        for key, child in value.items():
            yield from string_values(child, (*trail, str(key)))
    elif isinstance(value, list):
        for index, child in enumerate(value):
            yield from string_values(child, (*trail, str(index)))


def raw_directory(root):
    for candidate in (root / "data/raw", root / "raw", root):
        if candidate.is_dir() and any(TABLE_PATTERN.fullmatch(p.name) for p in candidate.iterdir()):
            return candidate
    raise FileNotFoundError(f"No freshly rebuilt ed/ed_login raw JSONL tables under {root}")


def scan_references(root):
    """One index row per distinct source occurrence, including non-image refs."""
    directory = raw_directory(Path(root))
    archives = sorted(p for p in directory.iterdir() if TABLE_PATTERN.fullmatch(p.name))
    # Prefer gzip if a caller retained both representations of a table.
    compressed = {p.name.removesuffix(".gz") for p in archives if p.suffix == ".gz"}
    for archive in archives:
        if archive.suffix != ".gz" and archive.name in compressed:
            continue
        match = TABLE_PATTERN.fullmatch(archive.name)
        package, slot = match[1], int(match[2])
        opener = gzip.open if archive.suffix == ".gz" else open
        with opener(archive, "rt", encoding="utf-8-sig") as source:
            for line_number, line in enumerate(source, 1):
                if not line.strip():
                    continue
                row = json.loads(line)
                texts = dict(row.get("textCandidates") or {})
                texts.update(row.get("text") or {})
                # Some rebuild readers emit string/nested values directly in fields.
                values = dict(row.get("fields") or {})
                values.update(texts)
                seen = set()
                for field, value in values.items():
                    for nested, text in string_values(value):
                        normalized = normalize_path(text)
                        if not normalized or (str(field), nested, normalized[0]) in seen:
                            continue
                        seen.add((str(field), nested, normalized[0]))
                        logical, canonical, image = normalized
                        offset = row.get("offset", row.get("row_offset"))
                        id_field = "1" if package == "ed" and slot == 725 else "0"
                        entry_id = (row.get("fields") or {}).get(id_field)
                        yield dict(logical_path=logical, path=canonical, file=None,
                                   id=entry_id, entry_id=entry_id, id_field=int(id_field),
                                   package=package, slot=slot, source_table=f"{package}-{slot}",
                                   source_file=archive.name, source_line=line_number,
                                   row=row.get("i", row.get("row")), row_offset=offset,
                                   source_offset=offset, offset=offset,
                                   field=int(field) if str(field).isdigit() else field,
                                   nested=list(nested), image_candidate=image)


def aggregate_references(references):
    """One logical path per index row; retain every referring configuration row."""
    grouped = {}
    common = {"logical_path", "path", "file", "image_candidate"}
    for reference in references:
        logical = reference["logical_path"]
        if logical not in grouped:
            # Top-level provenance aliases remain for simple index consumers.
            grouped[logical] = dict(reference, sources=[])
        grouped[logical]["sources"].append({k: v for k, v in reference.items() if k not in common})
    return list(grouped.values())


def texture_pixels(texture):
    """Keep Unity R16 samples intact; Unity/Pillow RGBA conversion loses precision."""
    from PIL import Image
    if int(texture.m_TextureFormat) == 9:
        size = texture.m_Width, texture.m_Height
        pixels = texture.get_image_data()
        if len(pixels) != size[0] * size[1] * 2:
            raise ValueError("R16 texture byte length does not match dimensions")
        return (Image.frombytes("I;16", size, pixels).transpose(Image.Transpose.FLIP_TOP_BOTTOM),
                {"pixel_format": "R16", "representation": "grayscale16"})
    return texture.image.convert("RGBA"), {"representation": "rgba8"}


def save_verified_png(image, destination):
    from PIL import Image
    destination.parent.mkdir(parents=True, exist_ok=True)
    image.save(destination, format="PNG", compress_level=4)
    with Image.open(destination) as check:
        if check.format != "PNG" or check.size != image.size or check.tobytes() != image.tobytes():
            raise ValueError(f"PNG lossless round-trip failed: {destination}")
        if image.mode == "I;16" and check.mode != "I;16":
            raise ValueError("R16 PNG no longer has 16-bit samples")
    return hashlib.sha256(destination.read_bytes()).hexdigest()


def png_filename(path, record, path_id):
    suffix = hashlib.sha256(path.encode()).hexdigest()[:16]
    return f"png/{record}_{path_id}_{suffix}.png"


def load_item_icon_index(icons_dir):
    """Only the explicitly supplied current-run index is eligible for reuse."""
    candidates = defaultdict(list)
    if icons_dir is None:
        return candidates
    index = Path(icons_dir) / "icons.jsonl"
    if not index.is_file():
        return candidates
    with index.open(encoding="utf-8-sig") as source:
        for line in source:
            if not line.strip():
                continue
            row = json.loads(line)
            if row.get("status") == "rendered" and isinstance(row.get("path"), str):
                candidates[row["path"].casefold()].append(row)
    return candidates


def reuse_item_icon(row, path, record, resource_sha, icons_dir, output):
    """Validate source record and PNG bytes before copying under the normal URL."""
    from PIL import Image
    import io
    try:
        if row.get("status") != "rendered" or row.get("path", "").casefold() != path.casefold():
            return None
        if int(row["record"]) != record or row.get("record_sha256") != resource_sha:
            return None
        path_id = str(int(row["path_id"]))
        relative_source = Path(row["png"].replace("\\", "/"))
        root = Path(icons_dir).resolve()
        source = (root / relative_source).resolve()
        if relative_source.is_absolute() or not source.is_relative_to(root):
            return None
        blob = source.read_bytes()
        digest = hashlib.sha256(blob).hexdigest()
        if digest != row.get("sha256"):
            return None
        with Image.open(io.BytesIO(blob)) as image:
            image.load()
            if image.format != "PNG" or image.size != (row.get("width"), row.get("height")):
                return None
            representation = "grayscale16" if image.mode == "I;16" else "rgba8"
            width, height = image.size
        relative = png_filename(path, record, path_id)
        destination = output / relative
        destination.parent.mkdir(parents=True, exist_ok=True)
        destination.write_bytes(blob)
        return dict(file=relative, width=width, height=height, sha256=digest,
                    path_id=path_id, object_name=row.get("object_name"),
                    object_type=row.get("class"), container=None,
                    representation=representation, resolution="current_run_item_icon")
    except (KeyError, TypeError, ValueError, OSError):
        # An ineligible or corrupt optimization input falls back to normal decoding.
        return None


def possible_container_bypasses(nodes, unmatched):
    """Conservative UTF-8 full-path prefilter; Unity still proves each match."""
    candidates = {}
    ascii_patterns = {key: key.encode("utf-8") for key in unmatched if key.isascii()}
    unicode_keys = set(unmatched) - ascii_patterns.keys()
    for blob in nodes.values():
        lowered = blob.lower()
        for key, pattern in ascii_patterns.items():
            if pattern in lowered:
                candidates[key] = unmatched[key]
        if unicode_keys:
            text = blob.decode("utf-8", errors="ignore").casefold()
            for key in unicode_keys:
                if key in text:
                    candidates[key] = unmatched[key]
    return candidates


def resolve_record(raw, requested, record, output, read_record, explore_media, unmatched=None, decoded_nodes=None):
    """Match exact Unity container paths, retaining transparent canvases and R16."""
    import UnityPy
    env = UnityPy.Environment()
    nodes = read_record.decode_nodes(raw) if decoded_nodes is None else decoded_nodes
    for name, blob in nodes.items():
        env.load_file(blob, name=name)
    containers = defaultdict(dict)
    for obj in env.objects:
        if obj.type.name == "AssetBundle":
            for name, info in obj.read().m_Container:
                if info.asset.type.name in ("Texture2D", "Sprite"):
                    asset = info.asset.deref()
                    # Path IDs are scoped to a serialized file.
                    key = (id(getattr(asset, "assets_file", None)), asset.path_id)
                    containers[name.casefold()][key] = (name, asset)
    results = {}
    # Auxiliary/container references can expose images missing from the hash index.
    extra = {(unmatched or {})[key] for key in containers.keys() & (unmatched or {}).keys()}
    for path in sorted(set(requested) | extra):
        try:
            candidates = list(containers.get(path.casefold(), {}).values())
            textures = [pair for pair in candidates if pair[1].type.name == "Texture2D"]
            candidates = textures or candidates
            if len(candidates) != 1:
                raise ValueError(f"expected one exact container image, found {len(candidates)}")
            container, obj = candidates[0]
            data = obj.read()
            if obj.type.name == "Texture2D":
                image, metadata = texture_pixels(data)
            else:
                image, metadata = explore_media.sprite_canvas(data), {"representation": "rgba8"}
            # Include path digest to avoid cross-file path_id filename collisions.
            relative = png_filename(path, record, obj.path_id)
            sha = save_verified_png(image, output / relative)
            results[path] = dict(file=relative, width=image.width, height=image.height,
                                 sha256=sha, container=container, object_name=data.m_Name,
                                 object_type=obj.type.name, path_id=str(obj.path_id), **metadata)
        except Exception as error:
            results[path] = dict(file=None, status="unresolved_object", reason=f"{type(error).__name__}: {error}")
    return results


def extract(install, raw_dir, tools_dir, output, library=None, limit_records=None, icons_dir=None):
    entries = aggregate_references(scan_references(raw_dir))
    item_icons = load_item_icon_index(icons_dir)
    reuse_counts = Counter()
    bypass_decode_errors = []
    output.mkdir(parents=True, exist_ok=True)
    (output / "png").mkdir(exist_ok=True)
    sys.dont_write_bytecode = True
    sys.path[:0] = [str(tools_dir / "tools"), str(tools_dir / "rebuild")]
    rebuild_local = importlib.import_module("rebuild_local")
    with tempfile.TemporaryDirectory(prefix="planet-client-media-") as temporary:
        work = Path(temporary)
        rebuild_local.prepare(install, work)
        art = work / ".ai/artifacts"
        sys.path[:0] = [str(art / name) for name in ("catalog", "icon-reader", "icon-speed")]
        read_record = importlib.import_module("read_record")
        read_record.transform = importlib.import_module("fast_reader").transform
        explore_media = importlib.import_module("explore_media")
        icons = importlib.import_module("icons")
        from client_tools.source.tools.client_layout import ClientLayout
        assets = ClientLayout(install)
        lookup, ranges = icons.locate(assets)
        digest = icons.path_hasher(library)
        groups = defaultdict(set)
        for entry in entries:
            if not entry["image_candidate"]:
                entry["reason"] = "non_image_reference"
                continue
            key = digest(entry["path"].encode("utf-8"))
            record = lookup.get(key)
            entry.update(xxh3=f"{key:016x}", record=record)
            if record in ranges:
                groups[record].add(entry["path"])
            else:
                entry["reason"] = "missing_record"
        unmatched = {entry["path"].casefold(): entry["path"] for entry in entries
                     if entry.get("reason") == "missing_record"}
        resolved = {}
        for count, (record, paths) in enumerate(sorted(groups.items()), 1):
            if limit_records is not None and count > limit_records:
                for path in paths:
                    resolved[path] = dict(file=None, reason="not_extracted_sample_limit")
                continue
            block, offset, size = ranges[record]
            evidence = dict(record=record, block=assets.relative(block, 'AssetBundle'),
                            resource_offset=offset, resource_size=size)
            with block.open("rb") as source:
                source.seek(offset)
                raw = source.read(size)
            if len(raw) != size:
                raise IOError(f"Truncated resource record {record}")
            evidence["resource_sha256"] = hashlib.sha256(raw).hexdigest()
            pending = set(paths)
            for path in paths:
                for candidate in item_icons.get(path.casefold(), []):
                    reused = reuse_item_icon(candidate, path, record, evidence["resource_sha256"], icons_dir, output)
                    if reused:
                        resolved[path] = dict(evidence, **reused)
                        pending.remove(path)
                        reuse_counts["paths"] += 1
                        break
            try:
                if pending:
                    result = resolve_record(raw, pending, record, output, read_record, explore_media, unmatched)
                elif unmatched:
                    # Keep the full missing-index bypass coverage while avoiding Unity
                    # object loading and pixel rendering in most reused records.
                    nodes = read_record.decode_nodes(raw)
                    possible = possible_container_bypasses(nodes, unmatched)
                    reuse_counts["records_prefiltered"] += 1
                    if possible:
                        reuse_counts["records_loaded_for_bypass"] += 1
                        result = resolve_record(raw, set(), record, output, read_record, explore_media,
                                                possible, decoded_nodes=nodes)
                    else:
                        result = {}
                else:
                    reuse_counts["records_skipped"] += 1
                    result = {}
            except Exception as error:
                reason = f"{type(error).__name__}: {error}"
                result = {path: dict(file=None, status="record_decode_failed", reason=reason) for path in pending}
                if not pending:
                    bypass_decode_errors.append(dict(evidence, status="record_decode_failed", reason=reason,
                                                     phase="reused_record_container_bypass"))
            for path, outcome in result.items():
                if outcome.get("file"):
                    if path.casefold() in unmatched:
                        outcome["resolution"] = "exact_container_bypass"
                    unmatched.pop(path.casefold(), None)
                if not resolved.get(path, {}).get("file"):
                    resolved[path] = dict(evidence, **outcome)
            if count % 25 == 0:
                gc.collect()
                print(f"Decoded records {count}/{len(groups)}", flush=True)
        for entry in entries:
            entry.update(resolved.get(entry["path"], {}))
            entry["status"] = "exported" if entry["file"] else entry.get("status", entry.get("reason", "unresolved"))
            if entry["file"]:
                entry.pop("reason", None)
    index = output / "client-media.jsonl"
    with index.open("w", encoding="utf-8", newline="\n") as target:
        for entry in entries:
            target.write(json.dumps(entry, ensure_ascii=False) + "\n")
    statuses = Counter(r["status"] for r in entries)
    summary = dict(references=sum(len(r["sources"]) for r in entries), logical_paths=len(entries),
                   image_paths=len({r["path"] for r in entries if r["image_candidate"]}),
                   files=len({r["file"] for r in entries if r["file"]}), statuses=dict(statuses),
                   failures=statuses["record_decode_failed"] + statuses["unresolved_object"] + len(bypass_decode_errors),
                   item_icon_reuse=dict(reuse_counts),
                   container_bypass_paths=sum(r.get("resolution") == "exact_container_bypass" for r in entries),
                   errors=[{k: r.get(k) for k in ("logical_path", "record", "block", "resource_offset", "status", "reason")}
                           for r in entries if r["status"] in ("record_decode_failed", "unresolved_object")] + bypass_decode_errors,
                   sample_limit=limit_records)
    (output / "client-media-summary.json").write_text(json.dumps(summary, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return summary


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--install", type=Path, required=True)
    parser.add_argument("--raw-dir", type=Path, required=True)
    parser.add_argument("--tools-dir", type=Path, default=Path(__file__).resolve().parent / "client_tools")
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--xxhash-library", type=Path)
    parser.add_argument("--icons-dir", type=Path, help="Explicit current rebuild icons directory; verify record and PNG SHA-256 before reuse")
    parser.add_argument("--limit-records", type=int, help="Explicit small-sample cap; omitted for full extraction")
    parser.add_argument("--allow-unresolved-objects", action="store_true",
                        help="Explicitly permit decode/object failures; all errors remain in index and summary")
    args = parser.parse_args()
    args.install = args.install.resolve(strict=True)
    args.output = args.output.resolve()
    if args.output.is_relative_to(args.install):
        parser.error("Output must be outside the game installation")
    if args.limit_records is not None and args.limit_records < 1:
        parser.error("--limit-records must be positive")
    result = extract(args.install, args.raw_dir.resolve(strict=True), args.tools_dir.resolve(strict=True),
                     args.output, args.xxhash_library, args.limit_records,
                     args.icons_dir.resolve() if args.icons_dir is not None else None)
    print(json.dumps(result, ensure_ascii=False, indent=2))
    if result["failures"] and not args.allow_unresolved_objects:
        print("Client media extraction has decode/object failures; inspect client-media-summary.json.", file=sys.stderr)
        raise SystemExit(1)


if __name__ == "__main__":
    main()
