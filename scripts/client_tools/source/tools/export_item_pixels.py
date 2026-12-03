"""Render a verified item texture from decoded Unity nodes of this client."""
import hashlib
import io
from pathlib import Path

import UnityPy
from PIL import Image


def export(nodes, stem, path):
    env = UnityPy.Environment()
    for name, blob in nodes.items():
        env.load_file(blob, name=name)
    objects = []
    for obj in env.objects:
        if obj.type.name not in ('Texture2D', 'Sprite'):
            continue
        data = obj.read()
        objects.append((obj, data))
    matches = [(obj, data) for obj, data in objects if data.m_Name.casefold() == stem.casefold()]
    names = [(obj.type.name, data.m_Name) for obj, data in objects]
    if not matches:
        raise ValueError(f'未找到同名图像对象 {names[:12]}')
    # Preserve the transparent canvas of standalone textures.
    matches.sort(key=lambda entry: entry[0].type.name != 'Texture2D')
    errors = []
    for obj, data in matches:
        try:
            image = data.image.convert('RGBA')
            image.load()
            if image.getchannel('A').getextrema()[1] == 0:
                raise ValueError('全透明')
            buffer = io.BytesIO()
            image.save(buffer, format='PNG', compress_level=3)
            png = buffer.getvalue()
            with Image.open(io.BytesIO(png)) as check:
                assert check.size == image.size and check.convert('RGBA').tobytes() == image.tobytes()
            Path(path).write_bytes(png)
            return {'width': image.width, 'height': image.height, 'class': obj.type.name,
                    'path_id': obj.path_id, 'object_name': data.m_Name,
                    'rgba_sha256': hashlib.sha256(image.tobytes()).hexdigest(),
                    'sha256': hashlib.sha256(png).hexdigest()}
        except Exception as exc:
            errors.append(str(exc))
    raise ValueError(str(errors))
