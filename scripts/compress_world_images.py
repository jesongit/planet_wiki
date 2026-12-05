"""Generate the /world/ WebP assets from public/data/world.json (Pillow 12)."""

from io import BytesIO
import json
from pathlib import Path
import re

from PIL import Image, ImageChops, ImageOps

PUBLIC = Path(__file__).resolve().parents[1] / "public"
OUTPUT = PUBLIC / "assets/wiki/world"
CLIENT_PNG = re.compile(r"/?assets/wiki/client/png/([a-zA-Z0-9_-]+)\.png")


def world_images(world):
    chapters = world["season"]["chapters"]
    return {
        "nav": (chapter.get("photoImage") or chapter.get("cardImage") for chapter in chapters),
        "chapter": (chapter.get(field) for chapter in chapters for field in ("cardImage", "photoImage")),
        "activity": (image.get("url") for activity in world["activities"] for image in activity.get("images", [])),
        "island": (island["images"][0].get("url") for island in world["islands"] if island.get("images")),
    }


def resize(image, kind):
    lanczos = Image.Resampling.LANCZOS
    if kind == "nav":
        # The navigation displays a centered 2:1 crop at up to 228 CSS pixels wide.
        return ImageOps.fit(image, (456, 228), method=lanczos), 68
    if kind == "island":
        image.thumbnail((512, 512), lanczos)
        return image, 65
    if kind == "chapter":
        image.thumbnail((960, 1200), lanczos)
        return image, 77

    # Keep more detail in unusually tall/wide activity graphics for the lightbox.
    if max(image.size) / min(image.size) >= 2.2:
        image.thumbnail((2560, 3072), lanczos)
        return image, 86
    image.thumbnail((1440, 1600), lanczos)
    return image, 81


def encode(source, kind):
    with Image.open(source) as original:
        image = original.convert("RGBA")
    image, quality = resize(image, kind)
    alpha = image.getchannel("A")
    transparent = alpha.getextrema() != (255, 255)
    if not transparent:
        image = image.convert("RGB")

    encoded = BytesIO()
    image.save(encoded, "WEBP", lossless=False, quality=quality, alpha_quality=100, method=6)
    encoded.seek(0)
    with Image.open(encoded) as decoded:
        decoded.load()
        if decoded.format != "WEBP" or decoded.size != image.size:
            raise ValueError(f"Unexpected WebP format/size: {source}")
        if transparent and ("A" not in decoded.getbands() or ImageChops.difference(alpha, decoded.getchannel("A")).getbbox()):
            raise ValueError(f"WebP alpha changed: {source}")
    return encoded.getvalue(), image.size, transparent


def main():
    world = json.loads((PUBLIC / "data/world.json").read_text(encoding="utf-8"))
    OUTPUT.mkdir(parents=True, exist_ok=True)
    for kind, refs in world_images(world).items():
        urls = {url.lstrip("/") for url in refs if url}
        count = original_bytes = webp_bytes = 0
        for url in sorted(urls):
            match = CLIENT_PNG.fullmatch(url)
            if not match:
                continue
            source = PUBLIC / url
            # The client extraction name identifies the original even if data fields change.
            target = OUTPUT / f"{kind}-{match[1]}.webp"
            data, (width, height), transparent = encode(source, kind)
            target.write_bytes(data)
            source_bytes = source.stat().st_size
            print(f"{target.name} {width}x{height} {'alpha' if transparent else 'opaque'} {source_bytes:,} -> {len(data):,}")
            count += 1
            original_bytes += source_bytes
            webp_bytes += len(data)
        print(f"{kind}: {count} images, {original_bytes:,} -> {webp_bytes:,} bytes")


if __name__ == "__main__":
    main()
