"""Read PetitPlanet revision 1661945 OBB tables. All offsets are file offsets."""
import csv
import hashlib
import json
import struct
from pathlib import Path

import sys
sys.path.insert(0, str(Path(__file__).resolve().parents[3] / 'tools'))
from client_layout import ClientLayout

LAYOUT = ClientLayout(r'D:\Program Files\miHoYo Launcher\games\PetitPlanet Game')
OUT = Path(__file__).resolve().parent

class Tables:
    def __init__(self, data, bundle=False):
        self.data = data
        self.key32 = 0x92858592 if bundle else 0x53020253
        self.key16 = 0x9494 if bundle else 0x5555

    def u32(self, i):
        return struct.unpack_from('>I', self.data, i)[0] ^ self.key32

    def u16(self, i):
        return struct.unpack_from('>H', self.data, i)[0] ^ self.key16

    def ptr(self, i):
        return i + self.u32(i)

    def fields(self, row):
        if not 0 <= row <= len(self.data)-4:
            return {}
        distance = self.u32(row)
        base = row - (distance if distance < 2**31 else distance - 2**32)
        if not 0 <= base <= len(self.data)-4:
            return {}
        size, obj = self.u16(base), self.u16(base+2)
        if size < 4 or size % 2 or base+size > len(self.data) or row+obj > len(self.data):
            return {}
        result = {}
        for i in range((size-4)//2):
            offset = self.u16(base+4+2*i)
            if offset and not 4 <= offset < obj:
                return {}
            if offset:
                result[i] = row+offset
        return result

    def text(self, header):
        if not 0 <= header <= len(self.data)-4:
            return None
        n = self.u32(header)
        if not 1 <= n <= 65535 or header+4+n > len(self.data):
            return None
        payload = self.data[header+4:header+4+n]
        keys = ((n & 255)^0x57, (n >> 8)^2, 0x35, 1)
        def mask(i):
            return keys[0] if 2*i == n-1 else keys[min(i,n-1-i)%4]
        try:
            decoded = bytes(b ^ mask(i) for i,b in enumerate(payload))[::-1].decode('utf8')
        except UnicodeDecodeError:
            return None
        return decoded if all(ch.isprintable() or ch in '\r\n\t' for ch in decoded) else None

    def rows(self, slot):
        root = self.fields(self.u32(0))
        wrapper = self.fields(self.ptr(root[slot]))
        vec = self.ptr(wrapper[0]); count = self.u32(vec)
        if vec+4+4*count > len(self.data):
            raise ValueError('vector exceeds input')
        return [self.ptr(vec+4+4*i) for i in range(count)]

    def localization(self):
        root = self.fields(self.u32(0))
        wrapper = self.fields(self.ptr(root[1]))
        table = self.fields(self.ptr(wrapper[0]))
        buckets = self.ptr(table[3]); values = self.ptr(table[4])
        mapping = {}
        for i in range(self.u32(buckets)):
            address = buckets+4+8*i
            word = struct.unpack_from('>Q', self.data, address)[0] ^ 0x5f0235010135025f
            if word != 0xffffffff:
                mapping[word >> 32] = (word >> 8) & 0xffffff
        assert set(mapping.values()) == set(range(self.u32(values)))
        return mapping, values

    def strings(self, row):
        for slot, field in self.fields(row).items():
            header = self.ptr(field)
            value = self.text(header)
            if value:
                yield slot, header+4, value

if __name__ == '__main__':
    ed = Tables(LAYOUT.obb('ed.obb').read_bytes())
    for slot in (135,153,195,209,211,327,329,334,487,515,723):
        rows = ed.rows(slot)
        row = rows[0]
        print(slot,len(rows),row,[(s,ed.u32(f)) for s,f in ed.fields(row).items()][:8],list(ed.strings(row))[:20])
