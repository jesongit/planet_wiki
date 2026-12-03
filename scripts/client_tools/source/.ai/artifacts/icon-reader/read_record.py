"""Offline decoder for build 1661945, with a scalar model of the two fixed-size block operations."""
from functools import lru_cache
from struct import pack, unpack
from inspect_reader import mem, md
from capstone.x86_const import X86_OP_IMM, X86_OP_REG
MASK = (1 << 64) - 1

def seed_table(seed):
    state = [seed]
    for i in range(1,312):
        last = state[-1]
        state.append((6364136223846793005 * (last ^ (last >> 62)) + i) & MASK)
    vals=[]
    for i in range(9):
        t = (state[i] & 0xffffffff80000000) | (state[i+1] & 0x7fffffff)
        x = state[i+156] ^ (t>>1) ^ (0xb5026f5aa96619e9 if t&1 else 0)
        x ^= (x>>29) & 0x5555555555555555
        x ^= (x<<17) & 0x71d67fffeda60000
        x ^= (x<<37) & 0xfff7eee000000000
        vals.append(x ^ (x>>43))
    key=bytearray(pack('<4Q',*vals[:4])); pos=vals[4]%17; key[pos:pos+15]=b'miHoYo Co.,Ltd.'
    return bytes(a ^ b for a,b in zip(key,pack('<4Q',*vals[5:9])))*8

@lru_cache(None)
def decode_instruction(pc):
    i=next(md.disasm(mem[pc:pc+16],pc,count=1)); ops=[]
    for o in i.operands:
        if o.type==X86_OP_REG: a=('reg',i.reg_name(o.reg))
        elif o.type==X86_OP_IMM: a=('imm',o.imm)
        else: a=('mem',(i.reg_name(o.mem.base),i.reg_name(o.mem.index),o.mem.scale,o.mem.disp))
        ops.append((*a,o.size))
    return i.mnemonic,ops,pc+i.size

class BlockModel:
    def __init__(self):
        self.buf=bytearray(0x14000); self.regs={}; self.flags=(False,False,False)
    def memory(self,addr,n,value=None):
        if addr>=0x100000:
            if value is not None: raise ValueError(('write outside model scratch',hex(addr),hex(self.reg('rip'))))
            return int.from_bytes(mem[addr:addr+n],'little')
        if not 0<=addr<=len(self.buf)-n: raise ValueError(('scratch address',addr))
        if value is not None:self.buf[addr:addr+n]=value.to_bytes(n,'little')
        else:return int.from_bytes(self.buf[addr:addr+n],'little')
    def reg(self,name,value=None):
        if not name:return 0
        key=name
        for family in ('ax','bx','cx','dx','si','di','bp','sp'):
            if name in ('r'+family,'e'+family,family, family[0]+'l' if family[1]=='x' else family+'l'):
                key='r'+family;break
        else:
            if name.startswith('r') and name[-1] in 'dbw':key=name[:-1]
        old=self.regs.get(key,0)
        if value is None:return old
        self.regs[key]=value
    def run(self,pc,*args):
        for k,v in zip(('rcx','rdx','r8','r9'),args):self.reg(k,v)
        self.reg('rsp',0x10000); calls=[]
        while True:
            m,ops,nxt=decode_instruction(pc);self.reg('rip',nxt)
            def addr(o):
                b,j,s,d=o[1];return (self.reg(b)+self.reg(j)*s+d) & MASK
            def get(o):
                typ,v,n=o
                x=self.reg(v) if typ=='reg' else v if typ=='imm' else self.memory(addr(o),n)
                return x & ((1<<(8*n))-1)
            def put(o,val):
                typ,v,n=o; mask=(1<<(n*8))-1;val&=mask
                if typ=='reg':self.reg(v,(self.reg(v)&~mask)|val if n<4 else val)
                else:self.memory(addr(o),n,val)
            if m=='ret':
                if not calls:return
                self.reg('rsp',self.reg('rsp')+8); nxt=calls.pop()
            elif m=='call':
                dest=get(ops[0]);
                if dest!=0x1a01e00:
                    calls.append(nxt);self.reg('rsp',self.reg('rsp')-8);nxt=dest
            elif m=='nop':pass
            elif m in ('push','pop'):
                sp=self.reg('rsp')
                if m=='push':self.reg('rsp',sp-8);self.memory(sp-8,8,get(ops[0]))
                else:put(ops[0],self.memory(sp,8));self.reg('rsp',sp+8)
            elif m.startswith('j') or m.startswith('cmov'):
                eq,lt,neg=self.flags; cond=m[4:] if m.startswith('cmov') else m[1:]
                if {'mp':True,'e':eq,'ne':not eq,'ae':not lt,'be':eq or lt,'ns':not neg}[cond]:
                    if m.startswith('j'):nxt=get(ops[0])
                    else:put(ops[0],get(ops[1]))
            elif m=='lea':put(ops[0],addr(ops[1]))
            elif m.startswith('mov'):put(ops[0],get(ops[1]))
            elif m in ('pshuflw','pshufd','punpckhbw','punpcklbw','punpckldq','packuswb'):
                a=get(ops[0]).to_bytes(16,'little');b=get(ops[1]).to_bytes(16,'little')
                if m.startswith('pshuf'):
                    w=2 if m=='pshuflw' else 4; sel=get(ops[2]);out=b''.join(b[j*w:(j+1)*w] for j in [(sel>>(2*k))&3 for k in range(4)])+b[w*4:]
                elif m=='packuswb':out=bytes(max(0,min(255,x)) for x in unpack('<16h',a+b))
                else:
                    w=4 if m=='punpckldq' else 1; start=8 if m=='punpckhbw' else 0;out=b''.join(a[j:j+w]+b[j:j+w] for j in range(start,start+8,w))
                put(ops[0],int.from_bytes(out,'little'))
            else:
                x=get(ops[0]); y=get(ops[1]) if len(ops)>1 else 1;bits=8*ops[0][2];mask=(1<<bits)-1
                if m in ('cmp','sub'):z=x-y
                elif m=='imul':z=x*y if len(ops)==2 else y*get(ops[2])
                elif m in ('test','and'):z=x&y
                elif m=='or':z=x|y
                elif m in ('pxor','xor','xorps'):z=x^y
                elif m in ('inc','add'):z=x+y
                elif m=='shl':z=x<<y
                elif m=='shr':z=x>>y
                elif m=='rol':z=(x<<y)|(x>>(bits-y))
                else:raise ValueError((hex(pc),m))
                if m not in ('pxor','xorps','rol'):self.flags=(z&mask==0,z<0,bool(z & (1<<(bits-1))))
                if m not in ('cmp','test'):put(ops[0],z)
            pc=nxt

def transform(data,context):
    model=BlockModel(); key=seed_table(0x9f68fc); model.buf[0x1000:0x1100]=key; model.buf[0x2000:0x2010]=context
    model.buf[0x3000:0x3010]=bytes(x^y for x,y in zip(data,context)); model.run(0x21cb0,0x4000,0x2000,0x1000);model.run(0x21e70,0x4000,0x3000)
    init=model.buf[0x3000:0x3010]; table=bytearray(a^b for a,b in zip(key,mem[0x1ab8df0:0x1ab8ef0])); j=0
    for i in range(256):
        j=(j+table[i]+init[i%8])&255;table[i],table[j]=table[j],table[i]
    tail=bytearray(data[16:]);j=0
    for pos,x in enumerate(tail):
        i=(pos+1)&255;j=(j+table[i])&255;table[i],table[j]=table[j],table[i];k=table[(table[i]+table[j])&255]; mode=init[8+i%8]%3;tail[pos]=(x^k if mode==0 else x-k if mode==1 else x+k)&255
    model.run(0x21540,0x3000); return bytes(model.buf[0x3000:0x3010])+tail

def decode_nodes(data):
    """Decode a standalone custom Unity bundle with inline type-5 block info."""
    import struct
    import lz4.block
    if data[:7] != bytes.fromhex('c39cc3a3c38a00'):
        raise ValueError('unrecognized record header')
    tag, nonce = struct.unpack_from('>IQ', data, 7)
    header = transform(data[19:51], pack('<QQ', nonce, tag))
    total, compressed, expanded, flags = struct.unpack_from('<QIII', header)
    if total != len(data) or flags & 0xbf != 5:
        raise ValueError(f'unsupported header {total=} {flags=:#x}')
    def decompress(payload, size, mode):
        if mode == 0 and size == len(payload):
            return payload
        if mode == 5:
            payload = transform(payload, pack('<QQ', size, len(payload)))
        elif mode not in (2,3):
            raise ValueError(f'unsupported block compression {mode}')
        result = lz4.block.decompress(payload, uncompressed_size=size)
        if len(result) != size:
            raise ValueError('decompressed size mismatch')
        return result
    info = decompress(data[64:64+compressed], expanded, 5)
    count = struct.unpack_from('>I', info, 16)[0]
    cursor = 20
    src = 64 + compressed
    if flags & 0x200:
        src = (src + 15) & ~15
    output = bytearray()
    for _ in range(count):
        size, length, mode = struct.unpack_from('>IIH', info, cursor)
        cursor += 10
        output.extend(decompress(data[src:src+length], size, mode & 63))
        src += length
    if src != total:
        raise ValueError(f'compressed extent mismatch {src=} {total=}')
    count = struct.unpack_from('>I', info, cursor)[0]
    cursor += 4
    nodes = {}
    for _ in range(count):
        offset, size, node_flags = struct.unpack_from('>QQI', info, cursor)
        cursor += 20
        end = info.index(0, cursor)
        name = info[cursor:end].decode('utf-8')
        cursor = end + 1
        if name in nodes or offset + size > len(output):
            raise ValueError('invalid node extent or repeated name')
        nodes[name] = bytes(output[offset:offset+size])
    if cursor != len(info):
        raise ValueError('unexpected directory suffix')
    return nodes

if __name__=='__main__':
    from pathlib import Path
    from zipfile import ZipFile
    import UnityPy
    out = Path(__file__).resolve().parent
    with ZipFile(out.parents[2]/'PetitPlanet-1661945-icon-records.zip') as archive:
        for n in (62438,25757):
            nodes = decode_nodes(archive.read(f'records/{n}.bin'))
            env = UnityPy.Environment()
            for name, raw in nodes.items():
                env.load_file(raw, name=name)
            for obj in env.objects:
                if obj.type.name == 'Texture2D':
                    texture = obj.read(); image = texture.image
                    image.save(out / f'{n}.png'); print(n, texture.m_Name, image.size, image.getbbox())
