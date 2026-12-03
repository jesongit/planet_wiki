"""Export item sprites from shared records in the build 1661945 index."""
import csv
from collections import Counter, defaultdict
from hashlib import sha256
from pathlib import Path
import sys
from zipfile import ZipFile

from PIL import Image
import UnityPy

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
sys.path.insert(0, str(HERE.parent / 'icon-reader'))
from read_record import decode_nodes

OUT = ROOT / 'item-icons' / 'atlas'
FIELDS = ['规范路径', '逻辑路径', '容器路径', '物品ID', '归档内文件', '物理块', '块内偏移', '区间SHA256', 'CAB', 'AssetBundle_PathID', 'Sprite_PathID', 'Sprite名称', 'SpriteAtlas_PathID', '图集名称', 'RenderDataKey', 'Texture2D_PathID', '纹理名称', '纹理宽', '纹理高', '纹理格式', '流资源', '流偏移', '流字节', 'settingsRaw', 'textureRect_xywh', 'textureRectOffset_xy', 'atlas像素边界_左上右下', 'PNG粘贴位置_左上', 'PNG宽', 'PNG高', 'PNG', 'PNG_SHA256', 'RGBA_SHA256', '未覆盖原因']


def values(*numbers):
    return ','.join(map(str, numbers))


def export(record, requested, container, textures, bundle, base):
    entries = container[requested[0]['规范路径'].lower()]
    if len(entries) != 1:
        raise ValueError(f'完整路径命中 {len(entries)} 个容器对象')
    path, ptr = entries[0]
    if ptr.type.name != 'Sprite':
        raise ValueError(f'容器对象类型 {ptr.type.name}')
    sprite = ptr.deref_parse_as_object()
    atlas = sprite.m_SpriteAtlas.deref_parse_as_object()
    key = sprite.m_RenderDataKey
    matches = [v for k, v in atlas.m_RenderDataMap if k == key]
    if len(matches) != 1:
        raise ValueError(f'图集 RenderDataKey 匹配数 {len(matches)}')
    rd = matches[0]
    if rd.settingsRaw != 67 or rd.alphaTexture or rd.downscaleMultiplier != 1.0:
        raise ValueError('当前核验方式不支持该图集排布')
    texid = rd.texture.path_id
    if texid not in textures:
        t = rd.texture.deref_parse_as_object()
        textures[texid] = (t, t.image.convert('RGBA'))
    texture, pixels = textures[texid]
    r = rd.textureRect
    x0, y0, x1, y1 = map(round, (r.x, r.y, r.x+r.width, r.y+r.height))
    w, h = pixels.size
    if not (0 <= x0 < x1 <= w and 0 <= y0 < y1 <= h):
        raise ValueError('图集矩形超出纹理边界')
    box = (x0, h-y1, x1, h-y0)
    crop = pixels.crop(box)
    reference = sprite.image.convert('RGBA')
    if crop.size != reference.size or crop.tobytes() != reference.tobytes():
        raise ValueError('图集像素与 UnityPy Sprite 图像不符')
    canvas = Image.new('RGBA', (round(sprite.m_Rect.width), round(sprite.m_Rect.height)))
    off = rd.textureRectOffset
    left, top = round(off.x), canvas.height-round(off.y)-crop.height
    if not (0 <= left <= canvas.width-crop.width and 0 <= top <= canvas.height-crop.height):
        raise ValueError('裁切位置超出 Sprite 画布')
    canvas.paste(crop, (left, top))
    if canvas.getchannel('A').getbbox() is None:
        raise ValueError('输出全透明')
    rel = Path('png') / Path(record).stem / (str(ptr.path_id)+'.png')
    target = OUT / rel
    target.parent.mkdir(parents=True, exist_ok=True)
    canvas.save(target)
    with Image.open(target) as reopened:
        if reopened.mode != 'RGBA' or reopened.size != canvas.size or reopened.tobytes() != canvas.tobytes():
            raise ValueError('PNG 回读像素不符')
    stream = texture.m_StreamData
    guid, local_id = key
    return {**base, '容器路径':path, 'CAB':sprite.assets_file.name, 'AssetBundle_PathID':bundle.object_reader.path_id, 'Sprite_PathID':ptr.path_id, 'Sprite名称':sprite.m_Name, 'SpriteAtlas_PathID':sprite.m_SpriteAtlas.path_id, '图集名称':atlas.m_Name, 'RenderDataKey':values(guid.data_0_,guid.data_1_,guid.data_2_,guid.data_3_,local_id), 'Texture2D_PathID':texid, '纹理名称':texture.m_Name, '纹理宽':w, '纹理高':h, '纹理格式':texture.m_TextureFormat, '流资源':stream.path, '流偏移':stream.offset, '流字节':stream.size, 'settingsRaw':rd.settingsRaw, 'textureRect_xywh':values(r.x,r.y,r.width,r.height), 'textureRectOffset_xy':values(off.x,off.y), 'atlas像素边界_左上右下':values(*box), 'PNG粘贴位置_左上':values(left,top), 'PNG宽':canvas.width, 'PNG高':canvas.height, 'PNG':rel.as_posix(), 'PNG_SHA256':sha256(target.read_bytes()).hexdigest(), 'RGBA_SHA256':sha256(canvas.tobytes()).hexdigest()}


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    groups = defaultdict(lambda: defaultdict(list))
    all_paths = set()
    with (OUT.parent/'物品图标资源索引.csv').open(encoding='utf-8-sig', newline='') as source:
        for row in csv.DictReader(source):
            all_paths.add(row['规范路径'].lower())
            if row['归档内文件']:
                groups[row['归档内文件']][row['规范路径']].append(row)
    results = []
    with ZipFile(ROOT/'PetitPlanet-1661945-icon-records.zip') as archive:
        for record, paths in groups.items():
            if len(paths) < 2:
                continue
            data = archive.read(record)
            digest = sha256(data).hexdigest()
            if any(row['区间SHA256'] != digest for rows in paths.values() for row in rows):
                raise ValueError(f'区间哈希不符 {record}')
            env = UnityPy.Environment()
            for name, raw in decode_nodes(data).items():
                env.load_file(raw, name=name)
            bundle, = [o.read() for o in env.objects if o.type.name == 'AssetBundle']
            container = defaultdict(list)
            for path, info in bundle.m_Container:
                container[path].append((path, info.asset))
            extra = (all_paths & container.keys()) - {p.lower() for p in paths}
            if extra:
                raise ValueError(f'区间外还有索引路径实际使用此容器 {sorted(extra)}')
            textures = {}
            for path, rows in sorted(paths.items()):
                base = {k:rows[0][k] for k in ('规范路径','逻辑路径','归档内文件','物理块','块内偏移','区间SHA256')}
                base['物品ID'] = values(*sorted({int(r['物品ID']) for r in rows}))
                try:
                    result = export(record, rows, container, textures, bundle, base)
                except Exception as exc:
                    result = {**base, '未覆盖原因':f'{type(exc).__name__}: {exc}'}
                results.append(result)
    with (OUT/'共享图集索引.csv').open('w',encoding='utf-8-sig',newline='') as dest:
        writer = csv.DictWriter(dest, FIELDS)
        writer.writeheader()
        writer.writerows(results)
    print(Counter(r.get('未覆盖原因', '成功') for r in results))
    if any(r.get('未覆盖原因') for r in results):
        raise SystemExit(1)


if __name__ == '__main__':
    main()
