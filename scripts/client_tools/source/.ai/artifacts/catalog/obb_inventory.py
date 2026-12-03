"""Reproduce the revision-specific catalog extracts alongside this script."""
from collections import Counter, defaultdict
from obb_tables import Tables, ROOT, OUT
import hashlib
import json
import csv


def writer(handle, labels):
    output = csv.writer(handle)
    output.writerow(labels)
    return output


def export_tables(summary):
    selected = {135: '动物', 153: '植物', 195: '家具', 329: '植物', 487: '服装', 515: '服装', 723: '植物'}
    text_slots = {135: {1}, 153: {1}, 195: {1, 3}, 329: {1, 2, 3}, 487: {3, 4, 5}, 515: {2, 4}, 723: {1}}
    for name in ['ed.obb', 'ed_login.obb']:
        data = (ROOT/'GenerateAssets'/name).read_bytes()
        p = Tables(data)
        root = p.fields(p.u32(0))
        tables = {}
        unparsed = []
        for slot in root:
            if slot <= 1:
                continue
            try:
                rows = p.rows(slot)
                if all(p.fields(r) or (p.u32(r)==4 and p.u16(r-4)==4 and p.u16(r-2)==4) for r in rows):
                    tables[slot] = len(rows)
                else:
                    unparsed.append(slot)
            except (ValueError, KeyError, IndexError):
                unparsed.append(slot)
        keys, values = p.localization()
        example = p.fields(p.ptr(values+4))
        summary[name] = dict(sha256=hashlib.sha256(data).hexdigest(), nonempty_root_slots=len(root), checked_table_rows=tables, localization_count=len(keys), localization_first_en=p.text(p.ptr(example[0])), localization_first_zh=p.text(p.ptr(example[1])), other_slots=[0]+unparsed)
        if name=='ed.obb':
            with (OUT/'obb_topic_rows.csv').open('w',encoding='utf-8-sig',newline='') as h:
                out = writer(h,['category','root_slot','vector_index','row_offset','field0_u32','text_fields_json','payload_offsets_json'])
                for slot,category in selected.items():
                    for i,row in enumerate(p.rows(slot)):
                        strings=[s for s in p.strings(row) if s[0] in text_slots[slot]]; fields=p.fields(row)
                        out.writerow([category,slot,i,row,p.u32(fields[0]) if 0 in fields else '',json.dumps({k:v for k,_,v in strings},ensure_ascii=False),json.dumps({k:off for k,off,_ in strings})])


def export_cs(summary):
    data=(ROOT/'GenerateAssets/cs.obb').read_bytes(); p=Tables(data)
    inner=p.fields(p.ptr(p.fields(p.u32(0))[0])); vec=[p.ptr(inner[i]) for i in range(7)]
    lengths=[p.u32(v) for v in vec]
    def word(slot,i): return p.u32(vec[slot]+4+i*4)
    def string(slot,i): return p.text(p.ptr(vec[slot]+4+i*4))
    dirs=[]; errors=0; stack=[]; first=last=None
    with (OUT/'obb_cs_paths.csv').open('w',encoding='utf-8-sig',newline='') as h:
        out=writer(h,['file_index','directory_index','file_string_payload_offset','path'])
        for i in range(lengths[1]):
            while stack and stack[-1][0]<=i: stack.pop()
            end=word(2,i); name=string(1,i); assert i<end<=lengths[1] and (not stack or end<=stack[-1][0]); assert name
            stack.append((end,name)); folder='/'.join(n for _,n in stack); start=word(3,i); stop=word(3,i+1) if i+1<lengths[1] else lengths[0]; assert start<=stop<=lengths[0]
            for j in range(start,stop):
                leaf=string(0,j)
                if leaf is None: errors+=1;continue
                path=folder+'/'+leaf
                if first is None:first=path
                last=path;out.writerow([j,i,p.ptr(vec[0]+4+4*j)+4,path])
    summary['cs.obb']=dict(sha256=hashlib.sha256(data).hexdigest(),vector_lengths=lengths,unparsed_filenames=errors,first_path=first,last_path=last)


def export_index(summary):
    data=(ROOT/'AssetBundle/0.blk').read_bytes();p=Tables(data,True); root=p.fields(p.u32(0));v=p.ptr(root[2]);count=p.u32(v)
    blocks={int(f.stem):f for f in (ROOT/'AssetBundle/blocks').rglob('*.blk')}; group=defaultdict(list);prev=-1; dependencies=0; outside=0
    for i in range(count):
        r=p.ptr(v+4+i*4);fields=p.fields(r);at=fields[0];key=int.from_bytes(data[at:at+8],'big')^0x9e8516000016859e;assert key>prev;prev=key
        k=p.u32(fields[1]) if 1 in fields else 0;off=p.u32(fields[2]) if 2 in fields else 0
        dep=p.ptr(fields[3]);n=p.u32(dep);dependencies+=n;outside+=sum(p.u32(dep+4+j*4)>=count for j in range(n));group[k].append((i,r,key,off,n))
    magic=bytes.fromhex('c39cc3a3c38a');checked=matches=0
    with (OUT/'obb_bundle_index.csv').open('w',encoding='utf-8-sig',newline='') as h:
        out=writer(h,['index','row_offset','key64_hex','block_id','block_offset','reference_count','header_matches'])
        for k,items in group.items():
            f=blocks[k].open('rb') if k in blocks else None
            try:
                for i,r,key,off,n in items:
                    match=None
                    if f:
                        f.seek(off);match=f.read(6)==magic;checked+=1;matches+=match
                    out.writerow([i,r,f'{key:016x}',k,off,n,match])
            finally:
                if f:f.close()
    summary['0.blk']=dict(sha256=hashlib.sha256(data).hexdigest(),index_records=count,physical_blocks=len(blocks),referenced_physical_blocks=len(group.keys()&blocks.keys()),missing_ids={k:len(group[k]) for k in group.keys()-blocks.keys()},checked_headers=checked,matching_headers=matches,reference_total=dependencies,references_out_of_index=outside)


if __name__=='__main__':
    summary={};export_tables(summary);export_cs(summary);export_index(summary)
    (OUT/'obb_coverage.json').write_text(json.dumps(summary,indent=2,ensure_ascii=False),encoding='utf-8')
