"""Generate site WebP files and the private URL map (Pillow 12.2.0 / libwebp 1.6.0)."""

import argparse
from hashlib import sha256
from io import BytesIO
import json
from pathlib import Path, PurePosixPath
import subprocess

from PIL import Image, ImageChops, ImageOps

ROOT = Path(__file__).resolve().parents[1]
PUBLIC = ROOT / "public"
MANIFEST = ROOT / "src/lib/optimized-assets.json"
OUTPUT = "assets/wiki/optimized"
MIN_BYTES = 500_000
# The guide pages are offline, and /world/ has its own page-specific derivatives.
EXCLUDED_DATA = {"data/guides.json", "data/guide-notes.json", "data/world.json"}


def tracked_public_files():
    files = subprocess.check_output(["git", "ls-files", "-z", "--", "public"], cwd=ROOT)
    return {
        path.removeprefix("public/")
        for path in files.decode("utf-8").split("\0")
        if path.startswith("public/") and (ROOT / path).is_file()
    }


def asset_path(value):
    if not isinstance(value, str):
        return None
    path = value.removeprefix("/")
    if path.startswith("assets/") and PurePosixPath(path).suffix.lower() in {".png", ".jpg", ".jpeg"}:
        return path
    return None


def image_paths(value):
    if isinstance(value, dict):
        for child in value.values():
            yield from image_paths(child)
    elif isinstance(value, list):
        for child in value:
            yield from image_paths(child)
    elif path := asset_path(value):
        yield path


def load_data(path):
    return json.loads((PUBLIC / path).read_bytes())


def encode(source, width=None):
    with Image.open(source) as original:
        if getattr(original, "n_frames", 1) != 1 or max(original.size) > 16383:
            return None
        profile = original.info.get("icc_profile")
        image = ImageOps.exif_transpose(original).convert("RGBA")
    if width is not None:
        height = round(image.height * width / image.width)
        image = image.resize((width, height), Image.Resampling.LANCZOS)
    alpha = image.getchannel("A")
    if alpha.getextrema() == (255, 255):
        image = image.convert("RGB")
    options = {"icc_profile": profile} if profile else {}
    payload = BytesIO()
    image.save(payload, "WEBP", quality=85, alpha_quality=100, method=6, **options)
    payload.seek(0)
    with Image.open(payload) as decoded:
        if decoded.format != "WEBP" or decoded.size != image.size:
            raise ValueError(f"WebP format or dimensions changed for {source}")
        if ImageChops.difference(alpha, decoded.convert("RGBA").getchannel("A")).getbbox():
            raise ValueError(f"WebP alpha changed for {source}")
    return payload.getvalue()


def write_generated(path, data, check):
    if path.is_file() and path.read_bytes() == data:
        return
    if check:
        raise SystemExit(f"Missing or outdated generated file: {path.relative_to(ROOT)}")
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(data)


def store_webp(data, check):
    target = f"{OUTPUT}/{sha256(data).hexdigest()[:24]}.webp"
    write_generated(PUBLIC / target, data, check)
    return "/" + target


def site_images(tracked, check):
    data_files = sorted(path for path in tracked if path.startswith("data/") and path.endswith(".json"))
    refs = {ref for path in data_files if path not in EXCLUDED_DATA for ref in image_paths(load_data(path))}
    images, by_content = {}, {}
    source_bytes = mapped_bytes = 0
    for ref in sorted(refs & tracked):
        source = PUBLIC / ref
        size = source.stat().st_size
        if size < MIN_BYTES:
            continue
        digest = sha256(source.read_bytes()).digest()
        if digest not in by_content:
            data = encode(source)
            by_content[digest] = (store_webp(data, check), len(data)) if data and len(data) < size else None
        if result := by_content[digest]:
            target, target_bytes = result
            images["/" + ref] = target
            source_bytes += size
            mapped_bytes += target_bytes
    targets = set(images.values())
    generated_bytes = sum((PUBLIC / url[1:]).stat().st_size for url in targets)
    print(f"Site image URLs: {len(images)}, {source_bytes:,} -> {mapped_bytes:,} bytes; "
          f"{len(targets)} unique WebP files, {generated_bytes:,} bytes")
    return images


def existing_covers(tracked):
    result = {}
    for full in sorted(tracked):
        if not full.startswith("assets/home/season/") or not full.endswith(".webp") or full.endswith("-720.webp"):
            continue
        prefix = full.removesuffix(".webp")
        small = prefix + "-720.webp"
        old_source = "assets/wiki/client/png/" + PurePosixPath(prefix).name + ".png"
        if {small, old_source} <= tracked:
            with Image.open(PUBLIC / full) as main_image, Image.open(PUBLIC / small) as small_image:
                if main_image.format != "WEBP" or small_image.format != "WEBP":
                    continue
                with Image.open(PUBLIC / old_source) as original:
                    if main_image.size != original.size or main_image.width != 1100:
                        continue
                    if small_image.size != (720, round(original.height * 720 / original.width)):
                        continue
            # Client export sequence numbers can change while source bytes stay identical.
            digest = sha256((PUBLIC / old_source).read_bytes()).digest()
            result[digest] = {"full": "/" + full, "small": "/" + small}
    return result


def cover_images(tracked, check):
    reusable = existing_covers(tracked)
    covers = {}
    for chapter in load_data("data/world.json")["season"]["chapters"]:
        ref = asset_path(chapter.get("photoImage") or chapter.get("cardImage"))
        if ref not in tracked:
            continue
        source = PUBLIC / ref
        size = source.stat().st_size
        reused = reusable.get(sha256(source.read_bytes()).digest())
        if reused:
            covers["/" + ref] = reused
        elif size >= MIN_BYTES:
            with Image.open(source) as image:
                # Srcset in the home page uses the existing 720w and 1100w sizes.
                if image.width < 1100:
                    continue
            full = encode(source, width=1100)
            small = encode(source, width=720)
            if small and full and len(small) < len(full) < size:
                covers["/" + ref] = {"full": store_webp(full, check), "small": store_webp(small, check)}
        if cover := covers.get("/" + ref):
            full_size = (PUBLIC / cover["full"][1:]).stat().st_size
            small_size = (PUBLIC / cover["small"][1:]).stat().st_size
            print(f"Home {chapter['id']}: {size:,} -> {full_size:,} / {small_size:,} bytes (1100w / 720w)")
    return covers


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="Re-encode and check that generated files are current without writing them")
    args = parser.parse_args()
    tracked = tracked_public_files()
    manifest = {"images": site_images(tracked, args.check), "covers": cover_images(tracked, args.check)}
    write_generated(MANIFEST, (json.dumps(manifest, indent=2, sort_keys=True) + "\n").encode(), args.check)


if __name__ == "__main__":
    main()
