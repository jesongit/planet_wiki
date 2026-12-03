"""Export build 1661945 non-item image references directly from the installed client.
Run from the project: python -B tools/explore_media.py
"""

import gc
import hashlib
import json
import sys
from collections import Counter, defaultdict
from pathlib import Path

import UnityPy
from PIL import Image

import argparse
import tempfile
from rebuild_local import prepare, KIT

PROJECT = Path(__file__).resolve().parents[1]
OUTPUT = PROJECT / "expansion/media"
SCOPES = {
    189: ("生物图鉴", 0, (11,)),
    725: ("生活指南", 1, (3, 8, 13)),
    681: ("友邻故事", 0, (5,)),
    433: ("友邻家装", 0, (1,)),
    700: ("奇季章节", 0, (6, 7)),
}


def config_entries(stream):
    from obb_tables import Tables

    table = Tables((stream / "GenerateAssets/ed.obb").read_bytes())
    for slot, (category, id_field, columns) in SCOPES.items():
        for index, offset in enumerate(table.rows(slot)):
            fields = table.fields(offset)
            base = dict(
                category=category,
                id=table.u32(fields[id_field]),
                slot=slot,
                row=index,
                row_offset=offset,
                file=None,
                width=None,
                height=None,
            )
            if slot == 681:
                base["story_key"] = [
                    table.u32(fields[k]) if k in fields else None for k in (0, 1, 3)
                ]
            found = False
            for column in columns:
                text = (
                    table.text(table.ptr(fields[column])) if column in fields else None
                )
                if text and text.startswith("UISprite/"):
                    path = "Assets/MoleRes/Rel/SRes/" + text
                    if not path.lower().endswith(".png"):
                        path += ".png"
                    found = True
                    yield dict(base, field=column, logical_path=text, path=path)
            if not found:
                yield dict(
                    base,
                    field=None,
                    checked_fields=columns,
                    path=None,
                    reason="配置行的已核验图片字段没有 UISprite 路径",
                )


def sprite_canvas(sprite):
    crop = sprite.image.convert("RGBA")
    canvas_size = (round(sprite.m_Rect.width), round(sprite.m_Rect.height))
    if crop.size == canvas_size:
        return crop
    render_data = sprite.m_RD
    if sprite.m_SpriteAtlas:
        atlas = sprite.m_SpriteAtlas.deref_parse_as_object()
        (render_data,) = [
            value
            for key, value in atlas.m_RenderDataMap
            if key == sprite.m_RenderDataKey
        ]
    offset = render_data.textureRectOffset
    left, top = round(offset.x), canvas_size[1] - round(offset.y) - crop.height
    if not (
        0 <= left <= canvas_size[0] - crop.width
        and 0 <= top <= canvas_size[1] - crop.height
    ):
        raise ValueError("Sprite 裁切超出原画布")
    canvas = Image.new("RGBA", canvas_size)
    canvas.paste(crop, (left, top))
    return canvas


def resolve_images(raw, requested, record, unmatched):
    import read_record

    env = UnityPy.Environment()
    for name, blob in read_record.decode_nodes(raw).items():
        env.load_file(blob, name=name)
    containers = defaultdict(list)
    names = defaultdict(list)
    for obj in env.objects:
        if obj.type.name == "AssetBundle":
            for full, info in obj.read().m_Container:
                if info.asset.type.name in ("Texture2D", "Sprite"):
                    containers[full.casefold()].append((full, info.asset.deref()))
        elif obj.type.name in ("Texture2D", "Sprite"):
            names[obj.peek_name().casefold()].append(obj)
    results = {}
    extra = {unmatched[key] for key in containers.keys() & unmatched.keys()}
    for path in requested | extra:
        try:
            exact = containers.get(path.casefold(), [])
            objects = [o for _, o in exact] or names.get(Path(path).stem.casefold(), [])
            # Texture2D preserves the standalone texture's transparent canvas.
            textures = [o for o in objects if o.type.name == "Texture2D"]
            (obj,) = {o.path_id: o for o in (textures or objects)}.values()
            data = obj.read()
            pixels = (
                sprite_canvas(data)
                if obj.type.name == "Sprite"
                else data.image.convert("RGBA")
            )
            if not pixels.getchannel("A").getbbox():
                raise ValueError("全透明对象")
            rel = f"png/{record}_{obj.path_id}.png"
            dest = OUTPUT / rel
            pixels.save(dest, format="PNG", compress_level=4)
            with Image.open(dest) as check:
                if (
                    check.format != "PNG"
                    or check.size != pixels.size
                    or check.tobytes() != pixels.tobytes()
                ):
                    raise ValueError("PNG 回读不一致")
            results[path] = dict(
                file=rel,
                width=pixels.width,
                height=pixels.height,
                object_name=data.m_Name,
                object_type=obj.type.name,
                path_id=obj.path_id,
                container=exact[0][0] if exact else None,
                sha256=hashlib.sha256(dest.read_bytes()).hexdigest(),
            )
        except Exception as exc:
            results[path] = {
                "reason": f"对象解析或匹配失败 {type(exc).__name__}: {exc}"
            }
    return results


def extract(install, library):
    from icons import locate, path_hasher
    import read_record
    from fast_reader import transform

    read_record.transform = transform
    stream = install / "PetitPlanet_Data/StreamingAssets"
    assets = stream / "AssetBundle"
    lookup, ranges = locate(assets)
    digest = path_hasher(library)
    entries = list(config_entries(stream))
    groups = defaultdict(set)
    for row in entries:
        if row["path"] is None:
            continue
        binary = row["path"].encode()
        key = digest(binary)
        record = lookup.get(key)
        row.update(xxh3=f"{key:016x}", record=record)
        if record in ranges:
            groups[record].add(row["path"])
        else:
            row["reason"] = "XXH3 主、辅助索引未命中可读取区间"
    (OUTPUT / "png").mkdir(parents=True, exist_ok=True)
    unmatched = {
        r["path"].casefold(): r["path"]
        for r in entries
        if r["path"] and r.get("reason")
    }
    resolved = {}
    print("records", len(groups), flush=True)
    for i, (record, paths) in enumerate(groups.items(), 1):
        block_file, offset, size = ranges[record]
        block = block_file.relative_to(assets).as_posix()
        try:
            with block_file.open("rb") as stream:
                stream.seek(offset)
                raw = stream.read(size)
            result = resolve_images(raw, paths, record, unmatched)
        except Exception as exc:
            result = {
                p: dict(reason=f"资源记录解码失败 {type(exc).__name__}: {exc}")
                for p in paths
            }
        for path, outcome in result.items():
            resolved[path] = dict(
                record=record, block=block, offset=offset, size=size, **outcome
            )
        if i % 25 == 0:
            gc.collect()
            print(
                "decoded",
                i,
                "png",
                sum(bool(r.get("file")) for r in resolved.values()),
                flush=True,
            )
    for row in entries:
        row.update(resolved.get(row["path"], {}))
        if row["file"]:
            row.pop("reason", None)
        elif row["path"] and row["path"].casefold() in unmatched:
            row["reason"] = (
                "XXH3 主、辅助索引未命中；本次解码的容器中也没有完整路径匹配"
            )
    with (OUTPUT / "index.jsonl").open("w", encoding="utf8") as out:
        for row in entries:
            print(json.dumps(row, ensure_ascii=False), file=out)
    counts = {}
    for category, _, _ in SCOPES.values():
        subset = [r for r in entries if r["category"] == category]
        ok = [r for r in subset if r["file"]]
        counts[category] = dict(
            config_rows=len({r["row"] for r in subset}),
            references=sum(bool(r["path"]) for r in subset),
            exported_references=len(ok),
            png=len({r["file"] for r in ok}),
            no_path=sum(r["path"] is None for r in subset),
            unresolved_paths=len(
                {r["path"] for r in subset if r["path"] and not r["file"]}
            ),
        )
    summary = dict(
        revision=json.loads((install / 'PetitPlanet_Data/StreamingAssets/res_revision.json').read_text(encoding='utf-8-sig'))['revision'],
        reproduce="python -B tools/explore_media.py",
        categories=counts,
        png=len({r["file"] for r in entries if r["file"]}),
        rows=len(entries),
        reasons=Counter(r["reason"] for r in entries if "reason" in r),
    )
    (OUTPUT / "summary.json").write_text(
        json.dumps(summary, ensure_ascii=False, indent=2) + "\n", encoding="utf8"
    )
    print(summary, flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--install", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--xxhash-library", type=Path)
    args = parser.parse_args()
    dest = args.output.resolve()
    install = args.install.resolve(strict=True)
    if dest.exists() or dest.is_relative_to(install):
        parser.error("请选择安装目录外的新输出目录")
    dest.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=dest.parent) as temp:
        work = Path(temp)
        prepare(install, work)
        art = work / ".ai/artifacts"
        sys.path[:0] = [
            str(KIT),
            str(art / "catalog"),
            str(art / "icon-reader"),
            str(art / "icon-speed"),
        ]
        OUTPUT = work / "result"
        extract(install, args.xxhash_library)
        OUTPUT.rename(dest)
