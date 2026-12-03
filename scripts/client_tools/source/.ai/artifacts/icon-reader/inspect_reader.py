"""Static x64 instruction and reference inspection. Addresses are RVAs."""
import sys, struct, re, pathlib, hashlib
import pefile, capstone as cs
p=pathlib.Path(r'D:\Program Files\miHoYo Launcher\games\PetitPlanet Game\UnityPlayer.dll'); data=p.read_bytes(); pe=pefile.PE(data=data,fast_load=True); mem=pe.get_memory_mapped_image(); md=cs.Cs(cs.CS_ARCH_X86,cs.CS_MODE_64); md.detail=True
pd=pe.OPTIONAL_HEADER.DATA_DIRECTORY[3]; funcs=list(struct.iter_unpack('<III',mem[pd.VirtualAddress:pd.VirtualAddress+pd.Size]));
def fn(x):return next(((a,b) for a,b,_ in funcs if a<=x<b),(x,x+96))
def dis(x):
 a,b=fn(x);print(f'function {a:x}..{b:x}')
 for i in md.disasm(mem[a:b],a):print(f'{i.address:x} {i.mnemonic:8} {i.op_str}')
def refs(target):
 sec=pe.sections[0]; a=sec.VirtualAddress;b=a+sec.Misc_VirtualSize
 for m in re.finditer(rb'\x8d[\x05\x0d\x15\x1d\x25\x2d\x35\x3d]|\xe8',mem[a:b]):
  ip=a+m.end(); dest=ip+4+struct.unpack_from('<i',mem,ip)[0];
  if dest==target: print('ref',hex(ip-1),tuple(map(hex,fn(ip))))
if __name__=='__main__':
 for s in sys.argv[1:]:
  if s.startswith('r'):refs(int(s[1:],16))
  elif s=='sig':
   x=pe.get_rva_from_offset(0x1b38350);print(hashlib.sha256(data).hexdigest(),hex(x),mem[x:x+64]);refs(x)
  else:dis(int(s,16))
