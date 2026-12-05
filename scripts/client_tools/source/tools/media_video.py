"""Recover representative frames from local CRI USM files using FFmpeg and NumPy."""
import argparse
import csv
import hashlib
import re
import subprocess
import tempfile
from collections import Counter
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

# CRI's default (numeric zero) video mask, expressed as the upper 32 bytes.
# Packet transform documented at https://github.com/donmai-me/WannaCRI/blob/master/wannacri/usm/tools.py
MASK = np.frombuffer(bytes.fromhex('ffffff3306ec9e00fffe0000ffcb34ffff00002338ff6d2300bae4dbdf3a7ee6'), np.uint8)


def recover(packet):
    if len(packet) < 0x240:
        return packet
    data = np.frombuffer(bytearray(packet), np.uint8)
    tail = data[320:]
    complete = len(tail) // 32
    rows = tail[:complete * 32].reshape(-1, 32)
    np.bitwise_xor.accumulate(rows, axis=0, out=rows)
    last = tail[complete * 32:]
    last ^= rows[-1, :len(last)]
    if complete % 2 == 0:
        last ^= MASK[:len(last)]
    rows[::2] ^= MASK
    front = np.bitwise_xor.accumulate(rows[:8], axis=0) ^ ~MASK
    data[64:320].reshape(8, 32)[:] ^= front
    return data.tobytes()


def packets(data):
    pos = 0
    while pos < len(data):
        h = data[pos:pos + 32]
        if len(h) < 32:
            raise ValueError('short CRID header')
        size = int.from_bytes(h[4:8], 'big')
        start = pos + 8 + h[9]
        end = pos + 8 + size
        payload_end = end - int.from_bytes(h[10:12], 'big')
        if not pos + 32 <= start <= payload_end <= end <= len(data):
            raise ValueError('invalid chunk offsets')
        if h[:4] == b'@SFV' and h[15] == 0 and h[12] == 0:
            yield data[start:payload_end]
        pos = end


def extract(path, relative, out, tmp):
    raw = path.read_bytes()
    parts = list(packets(raw))
    first = parts[0]
    if first.startswith(b'DKIF') and first[8:12] == b'VP90':
        fmt = 'ivf'
    elif first.startswith(b'\x00\x00\x01\xb3'):
        fmt = 'mpegvideo'
    elif first.startswith(b'\x00\x00\x00\x01\x09'):
        fmt = 'h264'
    else:
        raise ValueError('unknown video signature')
    suit = re.search(r'ClothingDisplay_(\d+)_', path.name)
    fractions = [0.22, 0.48, 0.73] if suit else [0.46]
    if path.parent.name == 'Luca':
        fractions = [0.76]
    elif path.stem.startswith(('PV_50_', 'PV_53_', 'PV_65_', 'PV_68_', 'Plant_Crop', 'Cs_55_Task_StarSeedAndAomomo_Illustration')):
        fractions = [0.27]
    elif path.stem == 'test_enc':
        fractions = [0.77]
    indices = [int((len(parts) - 1) * pos) for pos in fractions]
    row = dict(source=relative, md5=hashlib.md5(raw).hexdigest(), display_id=suit[1] if suit else '', format=fmt, signature=first[:12].hex(), video_packets=len(parts), frames='', presentation_frame_indices='', transform='', status='decode_failed', detail='')
    # Check all frames at native resolution when a source has only tiny video packets.
    if max(map(len, parts)) < 0x240:
        stream = tmp / 'tiny.es'
        stream.write_bytes(b''.join(parts))
        result = subprocess.run(['ffmpeg', '-v', 'error', '-xerror', '-err_detect', 'explode', '-f', fmt, '-i', str(stream), '-vf', 'signalstats,metadata=print:file=-', '-f', 'null', '-'], capture_output=True, check=True)
        stats = result.stdout.decode()
        expected = {'YMIN': '16', 'YMAX': '16', 'UMIN': '128', 'UMAX': '128', 'VMIN': '128', 'VMAX': '128'}
        if all(re.findall(r'lavfi\.signalstats\.' + key + r'=(\d+)', stats) == [value] * len(parts) for key, value in expected.items()):
            row.update(status='black_only', transform='plain', detail=f'All {len(parts)} decoded frames are uniform black (Y=16, U=V=128).')
            return row
    for transform in ['cri-default', 'plain']:
        stream = tmp / 'input.es'
        with stream.open('wb') as target:
            for packet in parts[:max(indices) + 12]:
                target.write(recover(packet) if transform == 'cri-default' else packet)
        selection = '+'.join(f'eq(n\\,{i})' for i in indices)
        result = subprocess.run(['ffmpeg', '-nostdin', '-hide_banner', '-loglevel', 'error', '-xerror', '-err_detect', 'explode', '-threads', '3', '-f', fmt, '-i', str(stream), '-vf', f'select={selection},scale=min(960\\,iw):-2', '-fps_mode', 'vfr', '-frames:v', str(len(indices)), '-q:v', '2', '-y', str(tmp / 'frame%02d.jpg')], capture_output=True)
        candidates = sorted(tmp.glob('frame*.jpg'))
        if result.returncode == 0 and not result.stderr.strip() and len(candidates) == len(indices):
            outputs = []
            for idx, file in zip(indices, candidates):
                dest = out / 'frames' / f'{path.stem}_{idx}.jpg'
                file.replace(dest)
                outputs.append(dest.relative_to(out).as_posix())
            row.update(frames='|'.join(outputs), presentation_frame_indices='|'.join(map(str, indices)), transform=transform, status='decoded', detail='')
            return row
        for file in candidates:
            file.unlink()
        row['detail'] += f'{transform}: ' + result.stderr.decode(errors='replace')[:200].strip() + ' '
    return row


def sheets(rows, out):
    entries = [(r['source'], name) for r in rows for name in r['frames'].split('|') if name]
    for start in range(0, len(entries), 16):
        sheet = Image.new('RGB', (1000, 4 * 170), 'white')
        draw = ImageDraw.Draw(sheet)
        for i, (source, name) in enumerate(entries[start:start + 16]):
            x, y = i % 4 * 250, i // 4 * 170
            with Image.open(out / name) as frame:
                frame.thumbnail((248, 140))
                sheet.paste(frame, (x + (250 - frame.width) // 2, y))
            draw.text((x + 2, y + 141), f'{start+i+1} {Path(name).stem[:32]}', fill='black')
        sheet.save(out / f'review-{start // 16 + 1:02}.jpg', quality=90)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('root', type=Path, help='VideoAssets directory')
    parser.add_argument('out', type=Path)
    parser.add_argument('--client', action='store_true', help='按客户端生效清单读取视频')
    args = parser.parse_args()
    if args.client:
        from client_layout import ClientLayout
        layout = ClientLayout(args.root)
        paths = layout.files('GenerateAssets/VideoAssets', '.usm')
    else:
        paths = args.root.rglob('*.usm')
    (args.out / 'frames').mkdir(parents=True, exist_ok=True)
    rows = []
    with tempfile.TemporaryDirectory(dir=args.out) as directory:
        for path in sorted(paths, key=lambda p: ('ClothingDisplay' not in p.parts, str(p))):
            relative = layout.relative(path, 'GenerateAssets/VideoAssets') if args.client else path.relative_to(args.root).as_posix()
            row = extract(path, relative, args.out, Path(directory))
            rows.append(row)
            print(len(rows), row['status'], path.name, flush=True)
    with (args.out / 'coverage.csv').open('w', encoding='utf-8-sig', newline='') as stream:
        writer = csv.DictWriter(stream, fieldnames=rows[0].keys())
        writer.writeheader()
        writer.writerows(rows)
    sheets(rows, args.out)
    print(Counter(r['status'] for r in rows))


if __name__ == '__main__':
    main()
