"""Export Chinese semantic tables and their byte-level provenance, revision 1661945."""
import argparse
import csv
import hashlib
import json
import re
import sys
from collections import Counter
from functools import lru_cache
from pathlib import Path

PROJECT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(PROJECT / '.ai/artifacts/catalog'))
from obb_tables import LAYOUT, Tables

DIGEST = hashlib.sha256(LAYOUT.obb('ed.obb').read_bytes()).hexdigest()
THEMES = {
    '任务': r'任务|委托|备忘|quest|task', '友邻': r'居民|友邻|npc|neighbor',
    '经济': r'商店|商铺|商人|货币|售价|兑换|shop|store|market',
    '家装制作': r'家具|建筑|家装|制作|diy|furniture|decorat',
    '节庆赛季': r'节庆|节日|赛季|奇季|新春|季节|festival|season',
    '成长': r'成就|提升|成长|等级|解锁|achiev|unlock|levelup',
}
# n = unsigned integer, t = inline text pointer, z = localization key, j = JSON text.
# Related names use an exact match against a unique field 0 in the indicated table.
TOPICS = [
    (672, '商店商品配置', '商品名称按表672字段2与表327字段0同号关联。字段10保留原值，币种与实际成交价待核实。',
     '配置编号:n0 分组编号:n1 商品编号:n2 商品名称:item2 组内序号:n3 数值（字段10）:n10 售卖条件:t17 条件参数:t18 附加条件:t23 附加参数:t24'),
    (575, '奖励组明细', '每行是奖励组内的物品记录。字段2关联表327；字段5的概率或权重口径待核实。',
     '奖励组:n0 组内类型:n1 物品编号:n2 物品名称:item2 数量:n4 配置值（字段5）:n5 原表备注:t9'),
    (349, '成就成长档位', '同一成就编号的各档按字段3区分；目标与名称键来自本行。字段6的奖励单位待核实。',
     '成就编号:n0 目标说明:t2 档位:n3 目标值:n5 数值（字段6）:n6 成就名称键:t1 描述键:t9'),
    (525, '功能解锁条件', '功能名、动作和条件表达式直接来自本行。JSON保留完整条件树及任务编号。',
     '编号:n0 功能说明:t20 状态标识:t4 动作:t3 条件表达式:j1'),
    (435, '友邻家装委托', '委托标题、玩家提示及友邻要求取自中文本地化；字段6与表44字段0同号。',
     '委托编号:n0 委托标题:z3 友邻编号:n6 友邻:npc6 委托类型:t1 友邻要求:z12 玩家提示:z11 条件甲:j9 条件乙:j10'),
    (436, '友邻家装制作要求', '字段7是模板参数。仅当字段13含{name}且参数是单个已收录的物品编号时补入物品名称，标签保留原值。',
     '委托编号:n0 家装主题:z1 条目序号:n2 家具分组:z4 要求模板:z13 参数:t7 指定物品:target7 数量参数（字段14）:n14'),
    (442, '友邻亲密度任务', '友邻按表44同号关联。中文升级提示及条件树可对照任务编号，保留配置内空提示。',
     '友邻编号:n0 友邻:npc0 档位:n1 事项名称:z6 升级条件:z5 通用提示:z4 完成提示:z7 条件表达式:j3'),
    (681, '友邻故事', '友邻名称按表44同号关联，缺名时查表432字段1。按原表行序保留故事组及段号，部分段落只配插画。',
     '友邻编号:n0 友邻:npc0 故事组:n1 段号:n3 标题:z2 正文:z4 插画路径:t5'),
    (16, '活动介绍', '活动名称与说明取自本地化，页面路径来自活动配置。客户端页面可含未填中文的占位配置。',
     '活动编号:n0 名称:z1 活动说明:z2 页面路径:t7'),
    (693, '奇季主题', '时间按客户端字段23、24原文导出。配置时间的时区和实际开服时间均待核实。',
     '配置编号:n0 奇季:z9 副标题:z11 季卡:z27 季卡说明:z19 配置开始:t23 配置结束:t24'),
    (700, '奇季故事章节', '章节标题、梗概和图片取自表700；同号章节在表699字段3的逗号分隔清单中对应卷名。',
     '章节编号:n0 所属卷:volume0 章节标题:z4 梗概:z5 章节图:t6 剧照:t7'),
    (667, '星海岛屿', '岛屿名称取自本地化。字段21、25是表中自带的标签。',
     '配置编号:n0 岛屿:z1 标签（字段21）:t21 主题（字段25）:t25 场景编号:n16'),
    (725, '生活指南问答', '每行保留原表的一页教学文字、分类及对应图片。原文含平台按键占位与样式标签。',
     '指南编号:n1 分类:z2 问题:z7 页序:n10 正文:z12 配图:t13'),
]


def write_csv(folder, title, columns, rows):
    path = folder / (title + '.csv')
    with path.open('w', encoding='utf-8-sig', newline='') as handle:
        writer = csv.writer(handle)
        writer.writerow(columns)
        writer.writerows(rows)
    with path.open(encoding='utf-8-sig', newline='') as handle:
        reader = csv.reader(handle)
        assert next(reader) == columns
        for record in rows:
            assert next(reader) == list(map(str, record))
        assert next(reader, None) is None


def export(source, folder):
    db = Tables(source.read_bytes())
    if hashlib.sha256(db.data).hexdigest() != DIGEST:
        raise ValueError('客户端配置文件在提取过程中发生变化')
    folder.mkdir(parents=True, exist_ok=True)
    keys, vector = db.localization()
    root = db.fields(db.u32(0))
    rows = {s: db.rows(s) for s in root if s > 1}
    coverage = json.loads((PROJECT / '.ai/artifacts/catalog/obb_coverage.json').read_text(encoding='utf-8'))['ed.obb']
    assert {str(s): len(rs) for s, rs in rows.items()} == coverage['checked_table_rows']

    @lru_cache(maxsize=80000)
    def local(key):
        if key not in keys:
            return '', ''
        row = db.ptr(vector + 4 + 4 * keys[key]); field = db.fields(row).get(1)
        return (db.text(db.ptr(field)) or '' if field else ''), f'表1键{key}@{row}'

    def dictionary(slot):
        mapping = {}
        for row in rows[slot]:
            fs = db.fields(row); key = db.u32(fs[0]); assert key not in mapping
            name, ref = local(db.u32(fs[1])); mapping[key] = name, f'表{slot}#{key}@{row}→{ref}'
        return mapping

    items, npcs = dictionary(327), dictionary(44)
    for r in rows[432]:
        fs = db.fields(r); key = db.u32(fs[0]); name = db.text(db.ptr(fs[1]))
        if key not in npcs and name:
            npcs[key] = name, f'表432#{key}@{r}'
    volumes = {}
    for r in rows[699]:
        fs = db.fields(r); title, ref = local(db.u32(fs[1]))
        for chapter in (db.text(db.ptr(fs[3])) or '').split(','):
            assert int(chapter) not in volumes
            volumes[int(chapter)] = title, f'表699字段3@{r}→{ref}'

    patterns = {name: re.compile(expr, re.I) for name, expr in THEMES.items()}

    @lru_cache(maxsize=100000)
    def hits(text):
        return tuple(name for name, regex in patterns.items() if regex.search(text))

    @lru_cache(maxsize=100000)
    def direct_candidate(offset):
        if offset + 4 <= len(db.data) and 1 <= db.u32(offset) <= 1024:
            return hits(db.text(offset) or '')
        return ()

    screening = []
    for slot, records in rows.items():
        counts = Counter()
        for r in records:
            matched = set()
            for f in db.fields(r).values():
                word = db.u32(f)
                matched.update(direct_candidate(f + word))
                if word > 65535 and word in keys:
                    matched.update(hits(local(word)[0]))
            counts.update(matched)
        screening.append([slot, len(records), *[counts[k] for k in patterns], f'ed.obb 根字段{slot} 包装表@{db.ptr(root[slot])}'])
    write_csv(folder, '全表主题筛选', ['表槽','总行数', *[k+'候选行数' for k in patterns], '出处'], screening)

    index = []
    for slot, name, note, spec in TOPICS:
        fields = [token.split(':') for token in spec.split()]
        columns = [label for label, _ in fields] + ['主表出处','关联出处']
        records = []
        for i, r in enumerate(rows[slot]):
            fs = db.fields(r); values = []; refs = []
            for _, code in fields:
                op, number = re.fullmatch(r'([a-z]+)(\d+)', code).groups(); k = int(number)
                value = ''; ref = ''
                if k in fs:
                    field = fs[k]; word = db.u32(field)
                    if op == 'n': value = word
                    elif op in ('t','j'):
                        value = db.text(db.ptr(field)) or ''
                        if op == 'j' and value: value = json.dumps(json.loads(value), ensure_ascii=False, separators=(',', ':'))
                    elif op == 'z': value, ref = local(word)
                    elif op == 'item': value, ref = items[word]
                    elif op == 'npc': value, ref = npcs[word]
                    elif op == 'volume': value, ref = volumes[word]
                    elif op == 'target':
                        text = db.text(db.ptr(field)) or ''
                        if text.isdecimal() and '{name}' in local(db.u32(fs[13]))[0]:
                            value, ref = items.get(int(text), ('',''))
                    else: raise ValueError(code)
                values.append(value)
                if ref: refs.append(f'字段{k}→{ref}')
            records.append(values + [f'ed.obb 表{slot}[{i}]@{r}', '；'.join(refs)])
        write_csv(folder, name, columns, records)
        index.append([name+'.csv',len(records),slot,note,'；'.join(f'{label}={code}' for label,code in fields),DIGEST])
    index.append(['全表主题筛选.csv',len(screening),'全部数据表','遍历每行的顶层字段。候选来自长度不超过1024字节的直接字符串以及高于65535的本地化键，按行去重。数值偶合可误中，嵌套或纯数值关系可漏检。表0为元信息，表1作为本地化字典另读。',json.dumps(THEMES,ensure_ascii=False),DIGEST])
    write_csv(folder, '专题索引', ['文件','数据行数','主表槽','解读与限制','字段映射（n数值，t文本，z中文，j条件树，其余为关联）','ed.obb SHA-256'], index)
    print(f'{len(rows)} tables, {sum(map(len,rows.values()))} rows screened; {len(TOPICS)} topics, {sum(row[1] for row in index[:-1])} topic rows')


def export_story(source, folder, cs_source):
    """Join only typed references, explicit localization tokens and exact path IDs."""
    from collections import defaultdict
    db = Tables(source.read_bytes())
    catalog = PROJECT / '.ai/artifacts/catalog'
    cs = Tables(cs_source.read_bytes())
    cshash = hashlib.sha256(cs.data).hexdigest()
    coverage = json.loads((catalog/'obb_coverage.json').read_text(encoding='utf-8'))
    assert hashlib.sha256(db.data).hexdigest() == DIGEST and cshash == coverage['cs.obb']['sha256']
    folder.mkdir(parents=True, exist_ok=True)
    loc, vector = db.localization()

    def translate(key):
        if key not in loc:
            return '', ''
        row = db.ptr(vector + 4 + 4*loc[key]); field = db.fields(row).get(1)
        return (db.text(db.ptr(field)) or '' if field else ''), f'ed.obb 表1键{key}@{row}'

    def keyed_text(token):
        assert token.isascii()
        key = 0
        for ch in token:
            key = (key * 31 + ord(ch)) & 0xffffffff
        value, ref = translate(key)
        assert value
        return value, ref

    def records(slot):
        for i, row in enumerate(db.rows(slot)):
            yield db.fields(row), f'ed.obb 表{slot}[{i}]@{row}'

    def num(fs, k):
        return db.u32(fs[k])

    def txt(fs, k):
        return db.text(db.ptr(fs[k])) or '' if k in fs else ''

    paths = {}
    task_paths = []
    voice = []
    wrapper = cs.fields(cs.ptr(cs.fields(cs.u32(0))[0])); files = cs.ptr(wrapper[0])
    with (catalog/'obb_cs_paths.csv').open(encoding='utf-8-sig', newline='') as handle:
        for i, row in enumerate(csv.DictReader(handle)):
            path = row['path']; offset = int(row['file_string_payload_offset'])
            assert i == int(row['file_index']) and cs.ptr(files+4+4*i)+4 == offset
            assert cs.text(offset-4) == path.rsplit('/',1)[-1]
            ref = f'cs.obb 文件[{i}] 文件名@{offset}'
            assert path not in paths
            paths[path] = ref
            m = re.fullmatch(r'Data/Json/Task/(Task|Step|Chapter)/(\d+)\.json', path)
            if m: task_paths.append([m[1],int(m[2]),path,ref])
            m = re.fullmatch(r'Data/PerformLipData/Chinese/Performance/(\d+)/vo_p_(\d+)_(\d+)_(.+)\.json', path)
            if m:
                assert m[1] == m[2]
                voice.append([m[1],m[3],m[4],path,ref])
    assert len(paths) == cs.u32(files)
    index = []

    def save(title, headers, data, note):
        write_csv(folder, title, headers.split(), data)
        index.append([title+'.csv',len(data),note,DIGEST,cshash])

    save('章节任务步骤路径','记录类型 路径编号 逻辑路径 路径出处',task_paths,'三类目录的纯数字文件名。不同目录的同号文件各自保留，未从文件内容确认从属关系。')
    for entry in voice:
        performance = f'Data/Json/Performance/{entry[0]}.json'
        entry.extend([performance,paths[performance]])
    exact_keys = sum(int(entry[1]) in loc for entry in voice)
    save('中文演出口型引用','演出编号 文件名第二数字 说话者文件标签 口型路径 口型出处 演出配置路径 演出出处',voice,
         f'目录号、vo_p后的首个数字及演出配置文件名三者相等。第二数字作为无符号十进制键直查ed.obb本地化，命中{exact_keys}行。口型及演出JSON正文未读取；角色标签保留文件名写法。')
    conditions = []

    def task_refs(node, path=''):
        if isinstance(node,list):
            for i, child in enumerate(node): yield from task_refs(child, f'{path}[{i}]')
        elif isinstance(node,dict):
            for k, child in node.items():
                here = f'{path}.{k}' if path else k
                if k == 'taskId' and isinstance(child,int): yield here, child
                elif k == 'taskIds' and isinstance(child,list):
                    for i, value in enumerate(child):
                        assert isinstance(value,int)
                        yield f'{here}[{i}]', value
                else: yield from task_refs(child, here)

    for slot, field in [(442,3),(525,1),(435,9),(435,10)]:
        for fs, ref in records(slot):
            data = txt(fs,field)
            if not data: continue
            context, context_ref = translate(num(fs,6 if slot==442 else 3)) if slot in (442,435) else (txt(fs,20),'')
            for key, number in task_refs(json.loads(data)):
                path = f'Data/Json/Task/Task/{number}.json'
                conditions.append([number,context,{442:'亲密度事项',435:'家装委托',525:'解锁功能'}[slot],num(fs,0),field,key,ref,context_ref,path,paths[path]])
    save('条件树任务引用','任务编号 关联事项 事项类型 事项配置号 条件字段 JSON位置 条件行出处 中文出处 任务路径 路径出处',conditions,'只取条件树明确写出的taskId或taskIds。关联事项来自同一条件行，家装委托及功能名是条件所属事项。')
    chapters=[]
    for fs,ref in records(700):
        title, title_ref = translate(num(fs,4)); summary, summary_ref = translate(num(fs,5))
        for i, token in enumerate(txt(fs,9).split(',')):
            path=f'Data/Json/Task/Task/{token}.json'
            chapters.append([num(fs,0),title,summary,i,int(token),ref,title_ref,summary_ref,path,paths[path]])
    save('奇季章节任务编号','章节编号 章节标题 章节梗概 清单序号 任务编号 章节出处 标题出处 梗概出处 任务路径 路径出处',chapters,'表700字段9逗号分隔清单，保留原始次序，每个编号均命中任务路径。列表次序仅代表配置排列。')
    street=[]
    for slot, name_field, desc_field in [(387,2,3),(388,3,None)]:
        for fs,ref in records(slot):
            token=txt(fs,name_field); name,nref=keyed_text(token)
            desc_token=txt(fs,desc_field) if desc_field is not None else ''; desc,dref=keyed_text(desc_token) if desc_token else ('','')
            street.append([num(fs,0),txt(fs,1) if slot==387 else '',name,desc,token,desc_token,ref,nref,dref])
    save('星空街市任务文案','配置编号 原表说明 中文文案 中文目标 名称键原文 目标键原文 任务配置出处 中文文案出处 中文目标出处',street,'表387字段2、3与表388字段3是显式字符串键。逐个从0起按31乘加、模2^32计算键并命中中文本地化。两表编号分属各自配置。')
    item_names={num(fs,0):(*translate(num(fs,1)), ref) for fs,ref in records(327)}
    rewards=defaultdict(list)
    for fs,ref in records(575): rewards[num(fs,0)].append((num(fs,2),num(fs,4),ref))
    prizes=[]
    for fs,ref in records(386):
        group=num(fs,3)
        assert group in rewards
        for item,quantity,reward_ref in rewards[group]:
            name,name_ref,item_ref=item_names[item]
            prizes.append([num(fs,0),txt(fs,1),num(fs,2),group,item,name,quantity,txt(fs,4),ref,reward_ref,item_ref,name_ref])
    save('初见任务奖励','配置编号 配置说明 档位 奖励组 物品编号 物品名称 数量 展示图标 奖励配置出处 奖励明细出处 物品出处 名称出处',prizes,'表386字段1明示“初见任务奖励”，字段3命中表575字段0奖励组，字段2物品编号命中表327。表386与具体任务的发奖触发关系未确认。')
    npc={num(fs,0):(*translate(num(fs,1)),ref) for fs,ref in records(428)}
    for fs,ref in records(432): npc.setdefault(num(fs,0),(txt(fs,1),'',ref))
    speech=[]
    for fs,ref in records(426):
        speaker=num(fs,4) if 4 in fs else ''; name,nref,npc_ref=npc.get(speaker,('','',''))
        a, b = txt(fs,6), txt(fs,7)
        assert a and (7 not in fs or b)
        ar = f'ed.obb 表426字段6文本@{db.ptr(fs[6])+4}'
        br = f'ed.obb 表426字段7文本@{db.ptr(fs[7])+4}' if b else ''
        speech.append([num(fs,0),speaker,name,a,b,ref,npc_ref,nref,ar,br])
    save('友邻台词原文','台词配置编号 角色编号 角色名 中文台词（字段6） 中文台词（字段7） 台词配置出处 角色出处 角色名出处 正文甲出处 正文乙出处',speech,'表426字段6、7直接存储中文台词；字段4与角色表428或432同号时补入名称。尚未取得台词配置到单个任务或演出的可靠引用。')
    write_csv(folder,'剧情专题索引',['文件','数据行数','依据及边界','ed.obb SHA-256','cs.obb SHA-256'], index)
    print([(r[0],r[1]) for r in index])


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--source', type=Path)
    parser.add_argument('--story', action='store_true', help='导出剧情与任务关联专题')
    parser.add_argument('--output', type=Path)
    args = parser.parse_args()
    if args.story:
        export_story(args.source or LAYOUT.obb('ed.obb'), args.output or PROJECT/'data/story',
                     args.source.with_name('cs.obb') if args.source else LAYOUT.obb('cs.obb'))
    else:
        export(args.source or LAYOUT.obb('ed.obb'), args.output or PROJECT/'data/topics')
