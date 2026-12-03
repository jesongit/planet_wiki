import argparse
import csv
from pathlib import Path
import json
import os
import re
import sqlite3
from collections import Counter, defaultdict
from datetime import datetime, timezone

DB_PATH = os.path.join('data_src', '专题查询.sqlite')
WIKI_DB_PATH = os.path.join('data_src', 'wiki.sqlite')
CATALOG_PATH = os.path.join('data_src', 'catalog.json')
ICON_CSV = os.path.join('data_src', 'icons', '物品图片对照.csv')
ASSET_DIR = os.path.join('public', 'assets')
WIKI_MEDIA_DIR = os.path.join('public', 'assets', 'wiki')
OUT_DIR = os.path.join('public', 'data')
SITE_DISCLAIMERS = ['客户端配置不证明线上开放、发奖时机、售价或概率。']


def load_icon_map():
    """Load item_id -> {'s': small_rel_path, 'b': big_rel_path, 'w': width, 'h': height}."""
    if not os.path.exists(ICON_CSV):
        print('Icon CSV not found, skipping icons:', ICON_CSV)
        return {}

    grouped = defaultdict(list)
    with open(ICON_CSV, encoding='utf-8-sig', newline='') as f:
        reader = csv.DictReader(f)
        for row in reader:
            png = (row.get('PNG文件') or '').strip().replace('\\', '/')
            if not png:
                continue
            full_path = os.path.join(ASSET_DIR, *png.split('/'))
            if not os.path.exists(full_path):
                continue
            try:
                iid = int(row['物品ID'])
            except (ValueError, TypeError, KeyError):
                continue
            fld = (row.get('配置字段号') or '').strip()
            w = int(row['宽']) if (row.get('宽') or '').isdigit() else 0
            h = int(row['高']) if (row.get('高') or '').isdigit() else 0
            grouped[iid].append((fld, f'assets/{png}', w, h))

    icon_map = {}
    for iid, entries in grouped.items():
        seen = set()
        uniq = []
        for e in entries:
            if e[1] not in seen:
                seen.add(e[1])
                uniq.append(e)
        small = next((e for e in uniq if e[0] == '4'), None)
        if not small:
            small = next((e for e in uniq if e[1].endswith('_s.png')), None)
        if not small:
            small = min(uniq, key=lambda e: (e[2] * e[3]) or 10**9)

        big = next((e for e in uniq if e[0] == '5'), None)
        if not big:
            big = next((e for e in uniq if e[1].endswith('_b.png')), None)
        if not big:
            big = max(uniq, key=lambda e: (e[2] * e[3]))

        icon_map[iid] = {
            's': small[1],
            'b': big[1],
            'w': big[2],
            'h': big[3],
        }
    print(f'Loaded icons for {len(icon_map):,} unique items')
    return icon_map


def resolve_wiki_media(rel_file: str | None) -> str:
    if not rel_file:
        return ''
    rel = rel_file.strip().replace('\\', '/')
    if not rel:
        return ''
    full = os.path.join(WIKI_MEDIA_DIR, *rel.split('/'))
    if os.path.isfile(full):
        return f'assets/wiki/{rel}'
    return ''


def load_wiki_extras():
    """Load gallery_images, display_frames, npc_item_preferences from data_src/wiki.sqlite."""
    extras = {
        'creature_gallery': {},
        'neighbor_story_imgs': defaultdict(list),
        'neighbor_decor_img': {},
        'season_chapter_imgs': defaultdict(dict),
        'guide_gallery': defaultdict(list),
        'guide_frames': defaultdict(list),
        'outfit_frames': defaultdict(list),
        'npc_prefs': defaultdict(lambda: {'like': [], 'dislike': []}),
        'revision': '',
    }
    if os.path.isfile(CATALOG_PATH):
        try:
            with open(CATALOG_PATH, encoding='utf-8') as f:
                cat = json.load(f)
                if cat.get('revision'):
                    extras['revision'] = str(cat['revision'])
        except Exception:
            pass

    if not os.path.isfile(WIKI_DB_PATH):
        print('wiki.sqlite not found, skipping client extension index:', WIKI_DB_PATH)
        return extras

    wconn = sqlite3.connect(WIKI_DB_PATH)
    wconn.row_factory = sqlite3.Row
    wcur = wconn.cursor()

    for r in wcur.execute(
        'SELECT domain, entry_id, field, logical_path, file, width, height '
        'FROM gallery_images WHERE file IS NOT NULL ORDER BY domain, entry_id, field, logical_path'
    ):
        url = resolve_wiki_media(r['file'])
        if not url:
            continue
        dom = r['domain']
        eid = r['entry_id']
        fld = r['field']
        lp = r['logical_path'] or ''
        if dom == '生物图鉴':
            prev = extras['creature_gallery'].get(eid)
            area = (r['width'] or 0) * (r['height'] or 0)
            if not prev or area > prev[1]:
                extras['creature_gallery'][eid] = (url, area)
        elif dom == '友邻故事':
            if url not in [x['url'] for x in extras['neighbor_story_imgs'][eid]]:
                extras['neighbor_story_imgs'][eid].append({'url': url, 'path': lp})
        elif dom == '友邻家装':
            extras['neighbor_decor_img'][eid] = url
        elif dom == '奇季章节':
            if fld == 6:
                extras['season_chapter_imgs'][eid]['card'] = url
            elif fld == 7:
                extras['season_chapter_imgs'][eid]['photo'] = url
        elif dom == '生活指南':
            if fld == 13:
                extras['guide_gallery'][eid].append({'url': url, 'path': lp})

    for r in wcur.execute(
        'SELECT domain, entry_id, name_zh, page, file, frame_index '
        'FROM display_frames WHERE file IS NOT NULL ORDER BY domain, entry_id, page, frame_index'
    ):
        url = resolve_wiki_media(r['file'])
        if not url:
            continue
        dom = r['domain']
        eid = r['entry_id']
        if dom == '服装套组':
            if url not in extras['outfit_frames'][eid]:
                extras['outfit_frames'][eid].append(url)
        elif dom == '生活指南':
            extras['guide_frames'][eid].append({'url': url, 'file': r['file'] or '', 'page': r['page']})

    for r in wcur.execute(
        'SELECT npc_id, npc_name, level_code, level, item_id '
        'FROM npc_item_preferences ORDER BY npc_id, level_code, item_id'
    ):
        bucket = 'dislike' if (r['level_code'] == 4 or r['level'] == '反感') else 'like'
        extras['npc_prefs'][r['npc_name']][bucket].append(r['item_id'])

    wconn.close()
    print(
        f"Loaded wiki.sqlite extras: creature_gallery={len(extras['creature_gallery'])}, "
        f"neighbor_decor={len(extras['neighbor_decor_img'])}, "
        f"neighbor_story_npcs={len(extras['neighbor_story_imgs'])}, "
        f"season_chapters={len(extras['season_chapter_imgs'])}, "
        f"outfit_frames={len(extras['outfit_frames'])}, "
        f"npc_prefs={len(extras['npc_prefs'])}"
    )
    return extras


def clean_rich_text(text: str | None, mode: str = 'both') -> str:
    """Convert Unity rich-text / layout tags into clean readable text with simple inline markers."""
    if not text:
        return ''
    s = str(text)

    def replace_layout(raw: str, tag: str, keep: bool) -> str:
        prefix = f'[{tag}#'
        out = []
        i = 0
        n = len(raw)
        while i < n:
            idx = raw.find(prefix, i)
            if idx == -1:
                out.append(raw[i:])
                break
            out.append(raw[i:idx])
            j = idx + len(prefix)
            depth = 1
            while j < n and depth > 0:
                if raw[j] == '[':
                    depth += 1
                elif raw[j] == ']':
                    depth -= 1
                j += 1
            inner = raw[idx + len(prefix):j - 1]
            if keep:
                out.append(inner)
            i = j
        return ''.join(out)

    if mode == 'pc':
        s = replace_layout(s, 'LAYOUT_KEYMOUSE', True)
        s = replace_layout(s, 'LAYOUT_TOUCH', False)
    elif mode == 'touch':
        s = replace_layout(s, 'LAYOUT_KEYMOUSE', False)
        s = replace_layout(s, 'LAYOUT_TOUCH', True)
    else:
        has_pc = '[LAYOUT_KEYMOUSE#' in s
        s = replace_layout(s, 'LAYOUT_KEYMOUSE', True)
        s = replace_layout(s, 'LAYOUT_TOUCH', not has_pc)

    s = re.sub(r'<dynamicsprite=\[keymouse_img:([^\]]+)\]>', r'【\1】', s)
    s = re.sub(r'<dynamicsprite=[^>]*/KeyIcon_LeftMouse\.png>', '【鼠标左键】', s)
    s = re.sub(r'<dynamicsprite=[^>]*/KeyIcon_RightMouse\.png>', '【鼠标右键】', s)
    s = re.sub(r'<dynamicsprite=[^>]*/KeyIcon_([A-Za-z0-9]+)\.png>', r'【\1】', s)
    s = re.sub(r'<dynamicsprite=[^>]*/Icon_HUD_Leave\.png>', '【离开】', s)
    s = re.sub(r'<dynamicsprite=[^>]+>', '【按键】', s)
    s = re.sub(r'\[key_display:([^\]]+)\]', r'【\1】', s)
    s = re.sub(r'\{[A-Za-z][^}]*\}', '', s)
    s = re.sub(r'</?(?:color|style|i|b|size)(?:=[^>]*)?>', '', s)
    s = re.sub(r'[ \t]+', ' ', s)
    s = re.sub(r'\n{3,}', '\n\n', s)
    return s.strip()


def parse_cooking_cond(raw_cond: str, item_name: str) -> dict:
    """Convert raw cooking tag like '食材_紫色&食材_鲜花' into clean label + color/quality tier."""
    if item_name:
        return {'label': item_name, 'tier': 'item', 'tierLabel': ''}
    raw = (raw_cond or '').strip()
    if not raw:
        return {'label': '任意食材', 'tier': '', 'tierLabel': ''}

    tier = ''
    tier_label = ''
    if '食材_金色' in raw:
        tier = 'gold'
        tier_label = '金色'
    elif '食材_紫色' in raw:
        tier = 'purple'
        tier_label = '紫色'
    elif '红色' in raw:
        tier = 'red'
        tier_label = '红色'
    elif '绿色' in raw:
        tier = 'green'
        tier_label = '绿色'
    elif '蓝色' in raw:
        tier = 'blue'
        tier_label = '蓝色'
    elif '黄色' in raw:
        tier = 'yellow'
        tier_label = '黄色'

    parts = []
    for alt in raw.split('|'):
        tokens = [t.strip() for t in alt.split('&') if t.strip()]
        clean_tokens = []
        for t in tokens:
            if t in ('食材_金色', '食材_紫色'):
                continue
            if t.startswith('食材_'):
                t = t[3:]
            if t and t not in clean_tokens:
                clean_tokens.append(t)
        if clean_tokens:
            joined = '·'.join(clean_tokens)
            if joined not in parts:
                parts.append(joined)

    label = ' / '.join(parts) if parts else raw.replace('食材_', '')
    return {'label': label, 'tier': tier, 'tierLabel': tier_label}


INVALID_NAME = re.compile(r'test|测试|占位|废弃|临时方案', re.I)
SCENE_FURNITURE = re.compile(
    r'点位|样板间|门洞|咖啡馆|地编|蓝图|交互|素材星|EBP宿主|^BP商品|'
    r'^(街市_|商店_|大都会|格连商店|友邻中心-|车站|聚餐用)|^商店[沙凳]|^[12](窗台|灯 |门上)'
)
UNLOCK_CARDS = {'发型解锁卡', '眼睛解锁卡', '瞳色解锁卡'}


def appearance_category(item):
    tag = item['tag'].split(',')[0]
    if tag == '工具皮肤':
        return '工具皮肤'
    if tag in UNLOCK_CARDS:
        return '妆容发型'
    if item['group'] != '服装与外观':
        return None
    if tag in {'短发', '长发', '发型', '眼睛', '眉毛', '面妆', '肤色'}:
        return '妆容发型'
    if tag in {'帽子', '头饰', '头盔'}:
        return '头饰帽饰'
    if '鞋' in tag or '袜' in tag or tag == '靴子':
        return '鞋袜'
    if '饰' in tag or tag in {'眼镜', '口罩', '手套'}:
        return '饰品手持'
    return '服装'


def gathering_category(item):
    group, tag = item['group'], item['tag'].split(',')[0]
    if group in {'树木', '灌木', '草'}:
        return '野草' if group == '草' else group
    if item['tag2'] == '水果' or tag == '蘑菇':
        return '野果与蘑菇'
    if tag in {'木材', '树枝'}:
        return '木材'
    if tag in {'矿产', '矿石矿'}:
        return '矿产'
    if tag == '沙滩生物':
        return '海滩材料'
    if '图鉴杂草' in item['tag']:
        return '野草'
    if '树胶' in item['tag'] or item['name'] in {'雪晶', '纯净雪花'}:
        return '其他采集材料'
    return None


def load_sets(cur, item_map, lookup_map, get_icon, outfit_frames):
    groups = {'服装套组': {}, '家具套组': {}}
    membership = {}
    for row in cur.execute('SELECT * FROM "relations_套组与成员" ORDER BY 类型, 套组物品ID, 成员配置ID'):
        kind, sid, mid = row['类型'], row['套组物品ID'], row['成员配置ID']
        if sid not in groups[kind]:
            item = item_map[sid]
            entry = {k: item[k] for k in ('id', 'name', 'en', 'desc')}
            entry.update(icon=get_icon(sid, True), members=[])
            if kind == '服装套组':
                entry['frames'] = outfit_frames.get(sid, [])
            groups[kind][sid] = entry
        entry = groups[kind][sid]
        entry['members'].append({
            'id': mid, 'name': row['对应物品名'] or '',
            'source': lookup_map.get(mid, {}).get('source', ''), 'icon': get_icon(mid),
        })
        membership[kind, mid] = (sid, entry['name'])
    return list(groups['服装套组'].values()), list(groups['家具套组'].values()), membership


def index_cooking_ingredients(item_map: dict) -> dict:
    """Index exact cooking tags and broader categories supported by the source data."""
    category_tags = {
        '水果': '食材_水果',
        '水果作物': '食材_水果',
        '谷类作物': '食材_谷物',
        '蔬菜作物': '食材_蔬菜',
        '野外蔬菜': '食材_蔬菜',
    }
    fish_tags = {'食材_淡水鱼', '食材_海鱼'}
    seafood_tags = {'食材_蟹', '食材_虾', '食材_龙虾', '食材_贝类', '食材_海胆'}
    ingredient_ids = defaultdict(set)
    for item_id, item in item_map.items():
        name = item['name'].strip()
        if not name or INVALID_NAME.search(name):
            continue

        # Slot 327 field 15 contains cooking tags. Fields 6 and 7 also mark raw materials.
        raw_tags = {
            tag.strip()
            for field in (item['tag'], item['tag2'], item['cookingTags'])
            for tag in field.split(',')
        }
        if raw_tags & {'任务道具', '食材_毒性'}:
            continue
        tags = {tag for tag in raw_tags if tag.startswith('食材_')}
        if not tags:
            continue

        # Field 7 classifies produce. Slot 329 examples group fish separately from
        # shore-caught seafood, but its IDs may disagree with the actual item index.
        tags.update(category_tags[tag] for tag in raw_tags if tag in category_tags)
        if tags & fish_tags:
            tags.add('食材_鱼')
        if tags & seafood_tags:
            tags.add('食材_海鲜')
        for tag in tags:
            ingredient_ids[tag].add(item_id)
    return ingredient_ids


def cooking_choices(raw_cond: str, item_map: dict, ingredient_ids: dict, get_icon) -> list:
    item_ids = set()
    for alternative in raw_cond.split('|'):
        tokens = [token.strip() for token in alternative.split('&')]
        item_ids.update(set.intersection(*(ingredient_ids.get(token, set()) for token in tokens)))

    choices = []
    for item_id in sorted(item_ids):
        choice = {'itemId': item_id, 'name': item_map[item_id]['name'].strip()}
        if icon := get_icon(item_id):
            choice['icon'] = icon
        choices.append(choice)
    return choices


def write_json(name: str, data) -> int:
    path = os.path.join(OUT_DIR, name)
    with open(path, 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False, separators=(',', ':'))
    size = os.path.getsize(path)
    print(f'Wrote {path} ({size:,} bytes)')
    return size


def guide_platform_text(bodies):
    return {mode: clean_rich_text(bodies.get(mode) or next(iter(bodies.values()), ''), mode)
            for mode in ('pc', 'touch')}


def main():
    import derived_datasets
    from derive_weather import weather_routes
    from client_data import ClientSources, apply_client_data, field
    from guide_notes import guide_notes
    from metadata_version import build_data_version, write_manifest

    outputs = {}

    def collect_json(name, data):
        outputs[name] = data

    icon_map = load_icon_map()
    wiki_extras = load_wiki_extras()

    def get_icon(iid, big=False):
        if iid is None:
            return ''
        try:
            rec = icon_map.get(int(iid))
        except (ValueError, TypeError):
            return ''
        if not rec:
            return ''
        return rec['b'] if big else rec['s']

    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    cur = conn.cursor()

    # 0. Item index map for enrichment
    item_map = {}
    for r in cur.execute('SELECT * FROM "items_item-index" ORDER BY 配置编号'):
        tags = json.loads(r['其它原始标签（字段号）'] or '{}')
        item_map[r['配置编号']] = {
            'id': r['配置编号'],
            'name': r['简体中文名'] or '',
            'en': r['英文名'] or '',
            'desc': clean_rich_text(r['中文描述（同号行去重）']),
            'tag': r['字段6原始标签'] or '',
            'tag2': r['字段7原始标签'] or '',
            'cookingTags': tags.get('15', ''),
            'group': r['浏览分组（推定）'] or '其他',
            'npcOnly': '友邻专属' in tags.get('13', '').split(','),
        }

    # Lookup source map
    lookup_map = {}
    for r in cur.execute('SELECT * FROM "lookup_物品获取查询"'):
        lookup_map[r['物品编号']] = {
            'source': r['获取途径原文'] or '',
            'tv': r['电视购物具体页面'] or '',
            'eco': r['图鉴区域 / 栖息地 / 时段 / 天气 / 季节'] or '',
            'reward': r['奖励组与备注（仅表明入组）'] or '',
            'tag': r['类别标签'] or '',
        }

    outfit_sets, furniture_sets, membership = load_sets(
        cur, item_map, lookup_map, get_icon, wiki_extras['outfit_frames']
    )

    def catalog_item(iid):
        item = item_map.get(iid, {})
        return {
            'id': iid, 'name': item.get('name', '').strip(), 'en': item.get('en', ''),
            'tag': item.get('tag', ''), 'source': lookup_map.get(iid, {}).get('source', ''),
            'desc': item.get('desc', ''), 'icon': get_icon(iid), 'iconBig': get_icon(iid, True),
        }

    appearance = []
    gathering = []
    seen_cards = set()
    for iid, item in item_map.items():
        name = item['name'].strip()
        if not name or INVALID_NAME.search(name):
            continue
        category = appearance_category(item)
        if category and not item['npcOnly'] and name not in {'空帽子', '空鞋子'}:
            if item['tag'] in UNLOCK_CARDS:
                key = (item['tag'], name)
                if key in seen_cards:
                    continue
                seen_cards.add(key)
            sid, set_name = membership.get(('服装套组', iid), (None, ''))
            appearance.append(dict(catalog_item(iid), category=category, setId=sid, setName=set_name))
        category = gathering_category(item)
        if category and not re.search(r'^海底水草[0-9]+$|^流程|^正式场景|掉落物$|初见-|^藏背包的树$', name):
            gathering.append(dict(catalog_item(iid), category=category))

    collect_json('appearance.json', {'items': appearance, 'sets': outfit_sets})

    # 1. Creatures (生物图鉴)
    creatures = []
    for r in cur.execute('SELECT * FROM "relations_生物图鉴正式地区" ORDER BY "物品编号"'):
        iid = r['物品编号']
        im = item_map.get(iid, {})
        lk = lookup_map.get(iid, {})
        method_raw = r['获取方式原文'] or ''
        if '河域' in method_raw:
            cat = '河鱼'
        elif '海域' in method_raw:
            cat = '海鱼'
        elif '捕虫' in method_raw:
            cat = '昆虫'
        elif '赶海' in method_raw:
            cat = '赶海生物'
        else:
            cat = im.get('group') or '其他'
        if INVALID_NAME.search(r['名称'] or im.get('name', '')):
            continue
        gal_rec = wiki_extras['creature_gallery'].get(iid)
        creatures.append({
            'id': iid,
            'name': r['名称'] or im.get('name', ''),
            'en': im.get('en', ''),
            'cat': cat,
            'method': method_raw,
            'habitat': r['栖息地释义'] or '',
            'region': r['图鉴地区本地化'] or r['区域释义'] or '全地区',
            'time': r['图鉴时段本地化'] or r['时段'] or '全天',
            'weather': r['图鉴天气本地化'] or r['天气'] or '任意天气',
            'season': r['季节'] or '全年',
            'desc': im.get('desc', ''),
            'source': lk.get('source', '') or method_raw,
            'icon': get_icon(iid, False),
            'iconBig': get_icon(iid, True),
            'gallery': gal_rec[0] if gal_rec else '',
        })
    collect_json('creatures.json', creatures)

    # 2. Cooking (烹饪菜谱)
    ingredient_ids = index_cooking_ingredients(item_map)
    recipe_ingredients = {}
    cook_conds = defaultdict(list)
    for r in cur.execute('SELECT * FROM "cooking_材料条件" ORDER BY "配方配置编号", "材料位"'):
        raw_cond = r['标签条件原文'] or ''
        item_name = r['指定物品名'] or ''
        parsed = parse_cooking_cond(raw_cond, item_name)
        if raw_cond and r['指定物品编号'] is None and raw_cond not in recipe_ingredients:
            recipe_ingredients[raw_cond] = cooking_choices(raw_cond, item_map, ingredient_ids, get_icon)
        cook_conds[r['配方配置编号']].append({
            'slot': r['材料位'],
            'cond': raw_cond,
            'label': parsed['label'],
            'tier': parsed['tier'],
            'tierLabel': parsed['tierLabel'],
            'itemId': r['指定物品编号'],
            'itemName': item_name,
            'qty': r['数量位原值（用途推定）'] or 1,
            'icon': get_icon(r['指定物品编号'], False),
        })

    cook_exact = defaultdict(list)
    for r in cur.execute('SELECT * FROM "cooking_具体材料数量" ORDER BY "配方配置编号", "清单序号"'):
        cook_exact[r['配方配置编号']].append({
            'itemId': r['材料编号'],
            'name': r['材料简中名'] or '',
            'qty': r['数量'],
            'icon': get_icon(r['材料编号'], False),
        })

    cook_lookup = {}
    for r in cur.execute('SELECT * FROM "lookup_菜谱获取与做法"'):
        cook_lookup[r['配方配置编号']] = dict(r)

    recipes = []
    for r in cur.execute('SELECT * FROM "cooking_菜谱与成品" ORDER BY "配方配置编号"'):
        rid = r['配方配置编号']
        pid = r['成品编号']
        im = item_map.get(pid, {})
        lk = cook_lookup.get(rid, {})
        rtype = r['字段14类型原文'] or 'NORMAL'
        rtype_cn = {'INNATE': '初始自带', 'NORMAL': '常规菜谱', 'SECRET': '隐藏/秘制'}.get(rtype, rtype)
        cond_list = cook_conds.get(rid, [])
        clean_summary = '；'.join(
            f"{c['tierLabel'] if c['tier'] in ('gold', 'purple') else ''}{c['label']} ×{c['qty']}"
            for c in cond_list
        )
        recipes.append({
            'id': rid,
            'productId': pid,
            'name': r['成品物品简中名'] or r['槽125本地化菜名'] or '',
            'en': im.get('en', ''),
            'recipeItem': r['菜谱物品简中名'] or lk.get('菜谱道具名') or '',
            'type': rtype,
            'typeCn': rtype_cn,
            'appliance': r['槽129同分类器具名（对应推定）'] or '通用厨具',
            'obtain': lk.get('菜谱获取提示') or '',
            'summary': clean_summary or lk.get('配置列举的材料组合（槽522）') or '',
            'exactText': lk.get('配置列举的材料组合（槽522）') or '',
            'rawSourceHint': lk.get('该组合的原料来源提示') or '',
            'conds': cond_list,
            'exact': cook_exact.get(rid, []),
            'desc': im.get('desc', ''),
            'icon': get_icon(pid, False),
            'iconBig': get_icon(pid, True),
        })
    collect_json('cooking.json', recipes)
    collect_json('recipe-ingredients.json', dict(sorted(recipe_ingredients.items())))

    # 3. Crafting (家具制作 / 创想卡与制作)
    craft_mats = defaultdict(list)
    for r in cur.execute('SELECT * FROM "relations_创想卡制作材料" ORDER BY "创想卡ID", "材料位"'):
        craft_mats[r['创想卡ID']].append({
            'id': r['材料ID'],
            'name': r['材料名'] or '',
            'qty': r['数量'],
            'icon': get_icon(r['材料ID'], False),
        })

    diy = {r['成品ID']: r for r in cur.execute('SELECT * FROM "relations_创想卡与制作结果"')}
    furniture = []
    for pid in sorted(item_map.keys() | diy.keys()):
        item = item_map.get(pid, {})
        group = item.get('group', '')
        tag = item.get('tag', '')
        sid, set_name = membership.get(('家具套组', pid), (None, ''))
        row = diy.get(pid)
        if row is None and not (group in {'家具与装饰', '地板与墙面'} or tag in {'道路解锁', '生态缸'} or sid):
            continue
        product = catalog_item(pid)
        name, source = product['name'], product['source']
        if row is None:
            if not name or INVALID_NAME.search(name):
                continue
            if not source and (SCENE_FURNITURE.search(name) or tag in {'咖啡杯', '演出道具', '建筑'}
                               or name in {'斜坡', '建筑牌', '营地沙发', '街市悲伤椅'}):
                continue
        cid = row['创想卡ID'] if row else None
        card_name = row['创想卡名'] if row else ''
        card_source = lookup_map.get(cid, {}).get('source', '')
        product.update(
            name=name or card_name.removeprefix('创想卡：'), craftable=row is not None,
            cardId=cid, cardName=card_name, group=tag if tag in {'道路解锁', '生态缸'} else group or '家具与装饰',
            mats=craft_mats.get(cid, []), matsText=(row['材料与数量（按字段配对）'] or '') if row else '',
            cardSource=card_source, prodSource=source, source=source or ('创想卡制作' if row else ''),
            icon=product['icon'] or get_icon(cid), iconBig=product['iconBig'] or get_icon(cid, True),
            setId=sid, setName=set_name,
        )
        if not name and card_name:
            product['nameFromCard'] = True
        if cid and not card_source:
            product['status'] = '未核实'
        furniture.append(product)
    collect_json('furniture.json', {'items': furniture, 'sets': furniture_sets})

    # A single source record per ingredient, including exact-only and DIY materials.
    material_ids = set().union(*ingredient_ids.values())
    for slots in (*cook_conds.values(), *cook_exact.values()):
        material_ids.update(slot['itemId'] for slot in slots if slot['itemId'] is not None)
    for slots in craft_mats.values():
        material_ids.update(slot['id'] for slot in slots)
    materials = {}
    for iid in sorted(material_ids):
        item = catalog_item(iid)
        item['name'] = item['name'] or f'未具名材料（{iid}）'
        materials[iid] = {key: item[key] for key in ('name', 'en', 'source', 'icon')}
    collect_json('materials.json', materials)

    # 4. Neighbors (友邻档案)
    neighbor_ids = {}
    for r in cur.execute('SELECT "NPC编号", "名称", "体型枚举" FROM "relations_NPC模型与名称" WHERE "名称" IS NOT NULL'):
        neighbor_ids[r['名称']] = {'npcId': r['NPC编号'], 'bodyType': r['体型枚举'] or ''}

    stories_by_n = defaultdict(lambda: defaultdict(list))
    for r in cur.execute('SELECT * FROM "topics_友邻故事" ORDER BY "友邻编号", "故事组", "段号"'):
        name = r['友邻']
        if not name:
            continue
        if name not in neighbor_ids:
            neighbor_ids[name] = {'npcId': r['友邻编号'], 'bodyType': ''}
        stories_by_n[name][r['故事组']].append({
            'seq': r['段号'],
            'title': r['标题'] or '',
            'text': clean_rich_text(r['正文']),
        })

    affinity_by_n = defaultdict(list)
    for r in cur.execute('SELECT * FROM "topics_友邻亲密度任务" ORDER BY "友邻编号", "档位"'):
        name = r['友邻']
        if not name:
            continue
        if name not in neighbor_ids:
            neighbor_ids[name] = {'npcId': r['友邻编号'], 'bodyType': ''}
        affinity_by_n[name].append({
            'tier': r['档位'],
            'title': r['事项名称'] or '',
            'cond': r['升级条件'] or '',
            'hint': clean_rich_text(r['通用提示']),
            'done': clean_rich_text(r['完成提示']),
        })

    decor_reqs = defaultdict(list)
    for r in cur.execute('SELECT * FROM "topics_友邻家装制作要求" ORDER BY "委托编号", "条目序号"'):
        template = r['要求模板'] or ''
        param = r['参数']
        qty = r['数量参数（字段14）']
        item_name = (r['指定物品'] or item_map.get(param, {}).get('name', '')) if '{name}' in template else ''
        # Slot 436 tag parameters have a separate ID space and no dictionary in this export.
        target = f"{r['家具分组'] or '家具'}（标签 {param}）"
        text = template.replace('{number}', str(qty)).replace('{name}', item_name or f'物品 {param}')
        text = text.replace('{tag}', target)
        decor_reqs[r['委托编号']].append({
            'seq': r['条目序号'],
            'group': r['家具分组'] or '',
            'template': text,
            'text': text,
            'itemName': item_name,
            'tagName': '',
            'param': r['参数'] or '',
            'item': r['指定物品'] or '',
            'qty': r['数量参数（字段14）'],
        })

    decor_by_n = defaultdict(list)
    for r in cur.execute('SELECT * FROM "topics_友邻家装委托" ORDER BY "委托编号"'):
        name = r['友邻']
        if not name:
            continue
        dtype = r['委托类型'] or ''
        diff = '进阶委托' if 'HARD' in dtype else ('基础委托' if 'EASY' in dtype else dtype)
        decor_by_n[name].append({
            'id': r['委托编号'],
            'title': r['委托标题'] or '',
            'diff': diff,
            'request': clean_rich_text(r['友邻要求']),
            'hint': clean_rich_text(r['玩家提示']),
            'reqs': decor_reqs.get(r['委托编号'], []),
        })

    quotes_by_n = defaultdict(list)
    for r in cur.execute('SELECT * FROM "story_友邻台词原文" WHERE "角色名" IS NOT NULL'):
        name = r['角色名']
        for col in ('中文台词（字段6）', '中文台词（字段7）'):
            txt = clean_rich_text(r[col])
            if txt and txt not in quotes_by_n[name]:
                quotes_by_n[name].append(txt)

    featured_names = sorted(
        set(stories_by_n.keys()) | set(affinity_by_n.keys()) | set(decor_by_n.keys()) | set(quotes_by_n.keys()),
        key=lambda n: (-(len(stories_by_n[n]) + len(affinity_by_n[n]) + len(decor_by_n[n])), n)
    )
    neighbors = []
    for name in featured_names:
        nid = neighbor_ids.get(name, {}).get('npcId')
        st_list = []
        for gid, segs in sorted(stories_by_n[name].items()):
            segs_sorted = sorted(segs, key=lambda x: x['seq'] or 0)
            title = next((x['title'] for x in segs_sorted if x['title']), f'故事 {gid}')
            body = '\n\n'.join(x['text'] for x in segs_sorted if x['text'])
            if body:
                st_list.append({'group': gid, 'title': title, 'body': body})

        raw_prefs = wiki_extras['npc_prefs'].get(name, {'like': [], 'dislike': []})
        prefs_like = [
            {
                'id': iid,
                'name': item_map.get(iid, {}).get('name') or f'物品 #{iid}',
                'icon': get_icon(iid, False),
            }
            for iid in raw_prefs['like']
        ]
        prefs_dislike = [
            {
                'id': iid,
                'name': item_map.get(iid, {}).get('name') or f'物品 #{iid}',
                'icon': get_icon(iid, False),
            }
            for iid in raw_prefs['dislike']
        ]
        story_imgs = [x['url'] for x in wiki_extras['neighbor_story_imgs'].get(nid, [])]
        decor_img = wiki_extras['neighbor_decor_img'].get(nid, '')

        neighbors.append({
            'name': name,
            'npcId': nid,
            'bodyType': neighbor_ids.get(name, {}).get('bodyType', ''),
            'quotes': quotes_by_n[name][:18],
            'quoteCount': len(quotes_by_n[name]),
            'affinity': affinity_by_n[name],
            'decor': decor_by_n[name],
            'decorImage': decor_img,
            'stories': st_list,
            'storyImages': story_imgs,
            'prefs': {'like': prefs_like, 'dislike': prefs_dislike},
        })
    collect_json('neighbors.json', neighbors)

    # 5. Gardening (种植与花艺)
    crop_variants = defaultdict(list)
    rank_map = {
        'CROP_RANK_INFERIOR': ('inferior', '次品'),
        'CROP_RANK_NORMAL': ('normal', '普通'),
        'CROP_RANK_RARE': ('rare', '紫色品质'),
        'CROP_RANK_TOP': ('top', '金色果王'),
    }
    form_map = {
        'CROP_TAG_SMALL': ('small', '瘦小'),
        'CROP_TAG_NORMAL': ('normal', '普通'),
        'CROP_TAG_ALIEN': ('alien', '奇异'),
        'CROP_TAG_GIANT': ('giant', '丰硕'),
        'CROP_TAG_KING': ('king', '梦幻果王'),
        'CROP_TAG_TWIN': ('twin', '双生'),
    }
    for r in cur.execute('SELECT * FROM "gardening_果株收获与变异" ORDER BY "种子编号", "槽147向量下标"'):
        fid = r['果实编号']
        plid = r['果株编号']
        f_code, f_label = form_map.get(r['形态枚举'], ('normal', r['形态枚举'] or ''))
        rk_code, rk_label = rank_map.get(r['品质枚举'], ('normal', r['品质枚举'] or ''))
        crop_variants[r['种子编号']].append({
            'plantId': plid,
            'plantName': r['果株名称'] or '',
            'fruitId': fid,
            'fruitName': r['果实名'] or '',
            'form': f_label,
            'formCode': f_code,
            'rank': rk_label,
            'rankCode': rk_code,
            'mutation': r['槽144变异色原文'] or '',
            'icon': get_icon(fid, False) or get_icon(plid, False),
        })

    crops = []
    for r in cur.execute('SELECT * FROM "gardening_作物种植周期" ORDER BY "种子编号"'):
        sid = r['种子编号']
        im = item_map.get(sid, {})
        lk = lookup_map.get(sid, {})
        crops.append({
            'seedId': sid,
            'seedName': r['种子名称'] or '',
            'en': im.get('en', ''),
            'days': r['种下至结果天数（仅明文）'],
            'sprout': r['苗名称'] or '',
            'variantCount': r['配置果株数'],
            'source': lk.get('source', ''),
            'icon': get_icon(sid, False),
            'iconBig': get_icon(sid, True),
            'variants': crop_variants.get(sid, []),
        })

    flowers = []
    for r in cur.execute('SELECT * FROM "gardening_花株与花材" ORDER BY "花株编号"'):
        fid = r['花株编号']
        mid = r['花材编号']
        lk = lookup_map.get(fid, {})
        flowers.append({
            'plantId': fid,
            'plantName': r['花株名称'] or '',
            'materialId': mid,
            'materialName': r['花材名称'] or '',
            'budId': r['对应花苞编号'],
            'budName': r['花苞名称'] or '',
            'source': lk.get('source', ''),
            'icon': get_icon(fid, False) or get_icon(mid, False),
        })

    growth_chains = []
    for r in cur.execute('SELECT * FROM "ecology_seed-growth" ORDER BY "种子编号"'):
        sid = r['种子编号']
        if INVALID_NAME.search(r['名称链（含种子）'] or ''):
            continue
        growth_chains.append({
            'seedId': sid,
            'seedName': r['种子名'] or '',
            'chain': r['名称链（含种子）'] or '',
            'flower': r['关联花材名称'] or '',
            'icon': get_icon(sid, False),
        })

    gardening_tips = []
    for r in cur.execute('SELECT * FROM "gardening_种植与花色培育原文"'):
        txt = clean_rich_text(r['简中原文'])
        if txt and '%s' not in txt:
            gardening_tips.append({'topic': r['主题'] or '', 'text': txt})

    collect_json('gardening.json', {
        'crops': crops,
        'flowers': flowers,
        'chains': growth_chains,
        'tips': gardening_tips,
        'gathering': gathering,
    })

    # 7. World: Islands, Season, Activities, TV Shopping
    islands = []
    for r in cur.execute('SELECT * FROM "topics_星海岛屿" ORDER BY "配置编号"'):
        if not r['岛屿'] or INVALID_NAME.search((r['岛屿'] or '') + (r['主题（字段25）'] or '')):
            continue
        islands.append({
            'id': r['配置编号'],
            'name': r['岛屿'],
            'region': r['标签（字段21）'] or '共用',
            'theme': r['主题（字段25）'] or '探索',
        })

    season_row = cur.execute('SELECT * FROM "topics_奇季主题" LIMIT 1').fetchone()
    season = None
    if season_row:
        chapters = []
        task_counts = dict(cur.execute('SELECT "章节编号", COUNT(*) FROM "story_奇季章节任务编号" GROUP BY 1').fetchall())
        for ch in cur.execute('SELECT * FROM "topics_奇季故事章节" ORDER BY "章节编号"'):
            chid = ch['章节编号']
            ch_imgs = wiki_extras['season_chapter_imgs'].get(chid, {})
            chapters.append({
                'id': chid,
                'volume': (ch['所属卷'] or '').strip(),
                'title': ch['章节标题'] or '',
                'summary': clean_rich_text(ch['梗概']),
                'taskCount': task_counts.get(chid, 0),
                'cardImage': ch_imgs.get('card', ''),
                'photoImage': ch_imgs.get('photo', ''),
            })
        season = {
            'name': season_row['奇季'],
            'subtitle': season_row['副标题'],
            'passName': season_row['季卡'],
            'passDesc': clean_rich_text(season_row['季卡说明']),
            'chapters': chapters,
        }

    activities = []
    for r in cur.execute('SELECT * FROM "topics_活动介绍" ORDER BY "活动编号"'):
        if not r['名称']:
            continue
        activities.append({
            'id': r['活动编号'],
            'name': r['名称'],
            'desc': clean_rich_text(r['活动说明']),
        })

    tv_groups = defaultdict(list)
    for r in cur.execute('SELECT * FROM "sources_电视购物页面商品" ORDER BY "频道名", "页签名", "物品ID"'):
        ch = r['频道名'] or '络米购物'
        if 'test' in ch.lower() or '测试' in ch:
            continue
        tab = r['页签名'] or r['页面名'] or '精选'
        iid = r['物品ID']
        tv_groups[f'{ch} · {tab}'].append({
            'id': iid,
            'name': r['物品名'] or '',
            'icon': get_icon(iid, False),
        })
    tv_shopping = [{'channel': k, 'items': v} for k, v in tv_groups.items()]

    collect_json('world.json', {
        'islands': islands,
        'season': season,
        'activities': activities,
        'tvShopping': tv_shopping,
    })

    # 8. Achievements (成就系统)
    ach_cat = {}
    for r in cur.execute('SELECT * FROM "relations_成就分类本地化"'):
        ach_cat[r['成就编号']] = {
            'major': r['大类名称'] or '其他',
            'minor': r['小类名称'] or '',
        }

    ach_grouped = defaultdict(lambda: {'tiers': []})
    for r in cur.execute('SELECT * FROM "relations_成就本地化名称" ORDER BY "成就编号", "档位"'):
        aid = r['成就编号']
        cat = ach_cat.get(aid, {'major': '分类待核', 'minor': ''})
        entry = ach_grouped[aid]
        entry['id'] = aid
        entry['major'] = cat['major']
        entry['minor'] = cat['minor']
        entry['name'] = r['成就正式名称'] or r['目标说明'] or f'成就 {aid}'
        entry['desc'] = clean_rich_text(r['成就描述'] or r['目标说明'])
        entry['tiers'].append({
            'tier': r['档位'],
            'target': r['目标值'],
        })
    achievements = list(ach_grouped.values())
    collect_json('achievements.json', achievements)

    # 9. Guides QA (生活指南问答) - merge PC/Mobile teaching images & video frames
    qa_grouped = defaultdict(lambda: {'pages': {}})
    platform_by_id = {field(row, 1): {1: 'pc', 2: 'touch'}.get(field(row, 15))
                      for row in ClientSources.jsonl(Path(DB_PATH).parent / 'raw/ed-725.jsonl.gz')}
    for r in cur.execute('SELECT * FROM "topics_生活指南问答" ORDER BY "分类", "页序", "指南编号"'):
        cat = r['分类'] or '基础功能'
        q = r['问题'] or ''
        if not q:
            continue
        gid = r['指南编号']
        seq = r['页序'] or 1
        key = (cat, q)
        g = qa_grouped[key]
        g.setdefault('id', gid)
        g['cat'] = cat
        g['question'] = q
        page = g['pages'].setdefault(seq, {'seq': seq, 'bodies': {}, 'imgPc': '', 'imgTouch': ''})

        if '[test]' in (r['正文'] or '').lower():
            continue
        if r['正文']:
            page['bodies'].setdefault(platform_by_id.get(gid), r['正文'])

        # Attach teaching PNGs (field 13) or video frames
        for gi in wiki_extras['guide_gallery'].get(gid, []):
            p_low = gi['path'].lower()
            is_mobile = ('mobile' in p_low or '_phone' in p_low or p_low.endswith('_m') or '_m.' in p_low)
            if is_mobile:
                if not page['imgTouch']:
                    page['imgTouch'] = gi['url']
            else:
                if not page['imgPc']:
                    page['imgPc'] = gi['url']
        for gf in wiki_extras['guide_frames'].get(gid, []):
            f_low = gf['file'].lower()
            is_mobile = ('phone' in f_low or 'mobile' in f_low)
            if is_mobile:
                if not page['imgTouch']:
                    page['imgTouch'] = gf['url']
            else:
                if not page['imgPc']:
                    page['imgPc'] = gf['url']

    guides = []
    for g in sorted(qa_grouped.values(), key=lambda x: (x['cat'], x['question'])):
        pages = []
        for seq in sorted(g['pages'].keys()):
            p = g['pages'][seq]
            p.update(guide_platform_text(p.pop('bodies')))
            if not p['pc'] and not p['touch'] and not p['imgPc'] and not p['imgTouch']:
                continue
            if not p['imgTouch'] and p['imgPc']:
                p['imgTouch'] = p['imgPc']
            if not p['imgPc'] and p['imgTouch']:
                p['imgPc'] = p['imgTouch']
            pages.append(p)
        if pages:
            guides.append({'id': g['id'], 'slug': str(g['id']), 'cat': g['cat'], 'question': g['question'], 'pages': pages})
    if len({g['id'] for g in guides}) != len(guides):
        raise ValueError('Duplicate guide IDs')
    collect_json('guides.json', guides)
    derived_datasets.apply(outputs, Path(DB_PATH).parent)
    collect_json('weather-routes.json', weather_routes(outputs['creatures.json']))

    collect_json('guide-notes.json', guide_notes())

    # 11. Site meta
    rev = wiki_extras['revision']
    meta = {
        'version': f'live_1.0 · 数据集 {rev}',
        'revision': rev,
        'counts': {
            'appearance': len(appearance),
            'outfitSets': len(outfit_sets),
            'furniture': len(furniture),
            'craftableFurniture': sum(item['craftable'] for item in furniture),
            'nonCraftableFurniture': sum(not item['craftable'] for item in furniture),
            'furnitureSets': len(furniture_sets),
            'gathering': len(gathering),
            'appearanceByCategory': Counter(i['category'] for i in appearance),
            'furnitureByGroup': Counter(i['group'] for i in furniture),
            'gatheringByCategory': Counter(i['category'] for i in gathering),
            'materials': len(materials),
            'chains': len(growth_chains),
            'tips': len(gardening_tips),
            'creatures': len(creatures),
            'creaturesWithIcon': sum(1 for x in creatures if x['icon']),
            'creaturesWithGallery': sum(1 for x in creatures if x['gallery']),
            'recipes': len(recipes),
            'recipesWithIcon': sum(1 for x in recipes if x['icon']),
            'neighbors': len(neighbors),
            'neighborsWithPrefs': sum(1 for x in neighbors if x['prefs']['like'] or x['prefs']['dislike']),
            'neighborsWithDecorImage': sum(1 for x in neighbors if x['decorImage']),
            'crops': len(crops),
            'flowers': len(flowers),
            'islands': len(islands),
            'achievements': len(achievements),
            'achievementTiers': sum(len(a['tiers']) for a in achievements),
            'guides': len(guides),
            'guidesWithMedia': sum(1 for g in guides if any(p['imgPc'] or p['imgTouch'] for p in g['pages'])),
            'activities': len(activities),
        },
    }
    collect_json('meta.json', meta)
    apply_client_data(outputs, source_dir=Path(DB_PATH).parent,
                      asset_dir=Path(WIKI_MEDIA_DIR) / 'client', clean_text=clean_rich_text)
    for achievement in achievements:
        if achievement.get('categoryKnown') is False:
            achievement['major'] = '分类待核'
    for entry in outputs.get('codex.json', []):
        item = item_map.get(entry['id'], {})
        entry.update(name=item.get('name') or entry.get('name', ''),
                     en=item.get('en') or entry.get('en', ''),
                     icon=entry.get('icon') or get_icon(entry['id']))
    outputs.pop('meta.json')
    for name, data in outputs.items():
        write_json(name, data)
    conn.close()
    source_dir = Path(DB_PATH).parent
    report = json.loads((source_dir / 'client-report.json').read_bytes())
    branch = report.get('branch')
    # This release is documented in data_src/数据说明.md; older reports omit version.
    version = report.get('version') or {('live_1.0', '1661945'): '1.0.0'}.get((branch, rev))
    game = dict(version=version, branch=branch, revision=rev, platform=report.get('platform'))
    meta['dataVersion'] = build_data_version(OUT_DIR, game, report['source_sha256'], now=datetime.now(timezone.utc))
    meta['disclaimers'] = SITE_DISCLAIMERS
    inputs = [Path(path).relative_to(source_dir) for path in (DB_PATH, WIKI_DB_PATH, CATALOG_PATH, ICON_CSV)]
    write_manifest(source_dir, inputs, meta['dataVersion'])
    write_json('meta.json', meta)
    print('Done! Meta:', json.dumps(meta, ensure_ascii=False))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description='Build website datasets from rebuilt client exports.')
    parser.add_argument('--data-dir', type=Path, default=Path('data_src'))
    parser.add_argument('--public-dir', type=Path, default=Path('public'))
    args = parser.parse_args()
    DB_PATH = str(args.data_dir / '专题查询.sqlite')
    WIKI_DB_PATH = str(args.data_dir / 'wiki.sqlite')
    CATALOG_PATH = str(args.data_dir / 'catalog.json')
    ICON_CSV = str(args.data_dir / 'icons/物品图片对照.csv')
    ASSET_DIR = str(args.public_dir / 'assets')
    WIKI_MEDIA_DIR = str(args.public_dir / 'assets/wiki')
    OUT_DIR = str(args.public_dir / 'data')
    os.makedirs(OUT_DIR, exist_ok=True)
    main()
