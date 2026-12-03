"""Typed reads of the task catalogue, localized strings and class 1208 objects."""
import json
import re
from pathlib import Path

from obb_tables import Tables
from wiki_library import decode


def stream_dir(install):
    return Path(install) / 'PetitPlanet_Data/StreamingAssets'


def cs_tasks(install):
    table = Tables((stream_dir(install) / 'GenerateAssets/cs.obb').read_bytes())
    fields = table.fields(table.ptr(table.fields(table.u32(0))[0]))
    files, names, ends, starts = (table.ptr(fields[i]) for i in range(4))
    stack = []
    paths = {}
    for i in range(table.u32(names)):
        while stack and stack[-1][0] <= i:
            stack.pop()
        name = table.text(table.ptr(names + 4 + i * 4))
        stack.append((table.u32(ends + 4 + i * 4), name))
        folder = '/'.join(part for _, part in stack)
        if folder not in ('Data/Json/Task/Task', 'Data/Json/Task/Step', 'Data/Json/Task/Chapter'):
            continue
        start = table.u32(starts + 4 + i * 4)
        stop = table.u32(starts + 8 + i * 4) if i + 1 < table.u32(names) else table.u32(files)
        for row in range(start, stop):
            ptr = table.ptr(files + 4 + row * 4)
            leaf = table.text(ptr)
            if re.fullmatch(r'[0-9]+\.json', leaf):
                key = (name, int(leaf[:-5]))
                paths[key] = dict(package='cs.obb', slot=0, row=row, offset=ptr + 4,
                                  field='path', path=f'{folder}/{leaf}', confidence='关联')
    return paths


def objects(install, blocks, *, quest=False, path_ids=(3459, 1195)):
    import UnityPy
    import fast_reader
    import read_record

    for block in blocks:
        package = f'AssetBundle/blocks/00/{block:08}.blk'
        original = read_record.transform
        try:
            read_record.transform = fast_reader.transform
            nodes = read_record.decode_nodes((stream_dir(install) / package).read_bytes())
        finally:
            read_record.transform = original
        for cab, buf in nodes.items():
            for obj in UnityPy.load(buf).objects:
                if obj.class_id != 1208:
                    continue
                if not quest and obj.path_id not in path_ids:
                    continue
                raw = obj.get_raw_data()
                size = int.from_bytes(raw[:4], 'little')
                if not size + 4 <= len(raw) <= size + 7:
                    raise ValueError(f'{package}/{cab}/{obj.path_id}: invalid JSON extent')
                payload = raw[4:4 + size]
                if quest and not (payload.startswith(b'{') and any(k in payload for k in
                        (b'"alltaskstepids"', b'"FinishConditionTree"', b'"chaptertype"', b'"chapterType"'))):
                    continue
                ref = dict(package=package, block=block, cab=cab, pathID=obj.path_id,
                           offset=obj.byte_start + 4)
                yield json.loads(payload), ref


def hybrid_flower_tag(install):
    (doc, ref), = objects(install, [54], path_ids=(2184,))
    tag = 1728257200
    return dict(tag=tag, members=doc[str(tag)]['idList'],
                evidence=dict(ref, row=tag, field='idList', confidence='配置'))


class Ed:
    def __init__(self, install):
        self.table = Tables((stream_dir(install) / 'GenerateAssets/ed.obb').read_bytes())
        self.keys, self.values = self.table.localization()

    def rows(self, slot):
        for row, offset in enumerate(self.table.rows(slot)):
            yield self.table.fields(offset), dict(package='ed.obb', slot=slot, row=row, offset=offset)

    def number(self, fields, k):
        return self.table.u32(fields[k]) if k in fields else None

    def text(self, fields, k):
        return self.table.text(self.table.ptr(fields[k])) if k in fields else None

    def localized(self, token):
        if not token:
            return None, []
        key = 0
        for ch in token:
            key = (key * 31 + ord(ch)) & 0xffffffff
        row = self.keys.get(key)
        if row is None:
            return None, []
        offset = self.table.ptr(self.values + 4 + row * 4)
        fields = self.table.fields(offset)
        value = decode(self.table, self.table.ptr(fields[1])) if 1 in fields else None
        return value, [dict(package='ed.obb', slot=1, row=row, offset=offset, key=key,
                            field=1, confidence='原文' if value else '未解')]
