"""Enrich public datasets directly from client table exports and source CSVs.

Only raw/ed-*.jsonl.gz, library/*, topical CSVs and client-media.jsonl are
inputs. No analysis package is imported or read. Every raw projection retains
its slot and byte offset, and media is resolved exclusively by logical path.
"""
from __future__ import annotations

import csv
import gzip
import json
import math
import re
import struct
from collections import Counter, defaultdict
from functools import lru_cache
from pathlib import Path, PurePosixPath


COOKING_TEMPLATE_KEYS = (1883173133, 4151459076, 3620450886)
FURNITURE_UI_LOOKUP = Path(__file__).resolve().with_name('data') / 'furniture-ui-d1749617.json'
CODEX_HOMEPAGE_PROFILE = Path(__file__).resolve().with_name('data') / 'codex-homepage-d1749617.json'
# D1749617 habitat keys with matching text independently observed in the Codex UI.
CODEX_HABITAT_TEXT_KEYS = {
    f'CHabitat_Habitat_{suffix}': f'TagDisplayName_Habitat_{suffix}'
    for suffix in ('InlandRiver', 'Lowlake', 'Falldown', 'Sea', 'IntertidalZone', 'Trees',
                   'Meadow', 'Air', 'Bushland', 'Crop', 'Flowers', 'Ore')
}
CODEX_HABITAT_TEXT_KEYS['CHabitat_Habitat_Highlake'] = 'TagDisplayName_MountainLake'


def field(row, number, default=None):
    return (row or {}).get('fields', {}).get(str(number), default)


def text(row, number, default=''):
    key = str(number)
    return (row or {}).get('text', {}).get(key, (row or {}).get('textCandidates', {}).get(key, default))


def evidence(slot, row, fields=(), confidence=None):
    if row is None:
        return None
    fields = list(fields)
    if confidence is None:
        confidence = '原文' if any(text(row, n) or str(n) in row.get('localization', {})
                                   for n in fields) else '配置'
    if confidence not in ('原文', '配置', '关联', '冲突', '未解'):
        raise ValueError(f'未知证据置信状态：{confidence}')
    return dict(path=f'data_src/raw/ed-{slot}.jsonl.gz', package='ed.obb', slot=slot,
                row=row.get('i'), offset=row.get('offset'), fields=fields, confidence=confidence)


def symbolic_key(token):
    value = 0
    for char in token:
        value = (31 * value + ord(char)) & 0xffffffff
    return value


def index(rows, key='id'):
    return {str(r.get(key)): r for r in rows}


def integers(value, separator=','):
    return [int(v.strip()) for v in str(value or '').split(separator) if v.strip().lstrip('-').isdigit()]


def unique(rows):
    seen, result = set(), []
    for row in rows:
        key = json.dumps(row, ensure_ascii=False, sort_keys=True)
        if key not in seen:
            seen.add(key)
            result.append(row)
    return result


def fill(obj, key, value):
    if value not in (None, '', [], {}) and not obj.get(key):
        obj[key] = value


class ClientSources:
    def __init__(self, root, asset_dir):
        self.root, self.asset_dir = Path(root), Path(asset_dir)
        self._tables, self._csv = {}, {}
        self.media_index = defaultdict(list)
        for row in self.jsonl(self.root / 'client-media.jsonl'):
            for path in (row.get('logical_path'), row.get('logicalPath'), row.get('path')):
                if path:
                    key = self.logical_key(path)
                    if row not in self.media_index[key]:
                        self.media_index[key].append(row)
        self.language = None

    @staticmethod
    def jsonl(path):
        if not path.is_file():
            return
        opener = gzip.open if path.suffix == '.gz' else open
        with opener(path, 'rt', encoding='utf-8-sig') as stream:
            for line in stream:
                if line.strip():
                    yield json.loads(line)

    def rows(self, slot):
        if slot not in self._tables:
            self._tables[slot] = list(self.jsonl(self.root / f'raw/ed-{slot}.jsonl.gz'))
        return self._tables[slot]

    def by_id(self, slot):
        return {field(r, 0): r for r in self.rows(slot)}

    def csv(self, name):
        if name not in self._csv:
            path = self.root / name
            if path.is_file():
                with path.open(encoding='utf-8-sig', newline='') as stream:
                    self._csv[name] = list(csv.DictReader(stream))
            else:
                self._csv[name] = []
        return self._csv[name]

    def grouped_csv(self, name, key):
        result = defaultdict(list)
        for row in self.csv(name):
            if row.get(key):
                result[str(row[key])].append(row)
        return result

    @staticmethod
    def logical_key(path):
        value = str(path).strip().replace('\\', '/').casefold()
        for prefix in ('assets/moleres/rel/sres/', 'assets/moleres/rel/'):
            if value.startswith(prefix):
                value = value[len(prefix):]
                break
        return value.removesuffix('.png')

    def media(self, logical_path):
        result = []
        for row in self.media_index.get(self.logical_key(logical_path), []):
            filename = row.get('file')
            if not filename:
                continue
            rel = str(filename).replace('\\', '/')
            path = PurePosixPath(rel)
            if path.is_absolute() or '..' in path.parts or ':' in rel:
                raise ValueError(f'Unsafe client media path: {filename}')
            if (self.asset_dir / path).is_file():
                result.append(dict(row, file=path.as_posix(), url=f'assets/wiki/client/{path.as_posix()}'))
        return unique(result)

    def images(self, row):
        result = []
        values = (row or {}).get('textCandidates', {}) | (row or {}).get('text', {})
        for number, path in values.items():
            if isinstance(path, str) and (path.startswith(('UISprite/', 'Assets/')) or path.lower().endswith(('.png', '.mp4', '.webm'))):
                for image in self.media(path):
                    result.append(dict(image, field=int(number), logicalPath=path))
        return unique(result)

    def load_language(self, wanted=None):
        # Keep only requested symbolic keys; the library is much larger than page text.
        if self.language is None:
            self.language = {}
        wanted = set(wanted or ()) - self.language.keys()
        if wanted:
            for row in self.jsonl(self.root / 'library/ed.jsonl.gz'):
                if row.get('key') in wanted or str(row.get('key')) in wanted:
                    self.language[int(row['key'])] = row
        return self.language

    def translation(self, row, number):
        candidate = (row or {}).get('localization', {}).get(str(number))
        if candidate and candidate.get('key') == field(row, number):
            return candidate
        token = text(row, number)
        if isinstance(token, str) and re.fullmatch(r'[A-Za-z][A-Za-z0-9_]*', token):
            loc = (self.language or {}).get(symbolic_key(token))
            if loc:
                return dict(key=loc['key'], offset=loc.get('row_offset'), zh=loc.get('zh-Hans'), en=loc.get('en'))
        return None

    def loc(self, row, number, lang='zh'):
        return (self.translation(row, number) or {}).get(lang) or ''


def _codex_category(item, *, creature, furniture, recipe, crop):
    tags = set(text(item, 6).split(','))
    if creature or tags & {'鱼套组', '昆虫套组', '赶海生物套组'}:
        return 'creatures'
    if recipe or '烹饪套组' in tags:
        return 'cooking'
    if furniture or tags & {'家具套组', '道路解锁'} or '硬装' in text(item, 7).split(','):
        return 'furniture'
    if field(item, 2) == 20 or tags & {'服装套组', '工具皮肤图鉴'}:
        return 'appearance'
    if crop or tags & {'作物套组', '花套组', '花', '树', '灌木', '草', '蘑菇'}:
        return 'plants'
    if '材料' in tags:
        return 'materials'
    return None


def apply_client_data(outputs, source_dir=Path('data_src'),
                      asset_dir=Path('public/assets/wiki/client'), clean_text=None):
    """Mutate build_data outputs using only freshly rebuilt client sources.

    A missing raw directory is tolerated for historical offline builds. Once a
    raw directory is supplied, malformed JSON/CSV/media paths fail visibly.
    """
    src = ClientSources(source_dir, asset_dir)
    outputs['other-food-stamina.json'] = []
    outputs['codex-score-rewards.json'] = []
    outputs['codex-season-rewards.json'] = []
    outputs['codex-count-rewards.json'] = []
    if not (src.root / 'raw').is_dir():
        return outputs
    clean = clean_text or (lambda value, mode='both': str(value or '').strip())
    # Resolve symbolic tokens using the current library, never a revision constant.
    symbolic_slots = (349, 355, 430, 474)
    wanted = {symbolic_key(value) for slot in symbolic_slots for row in src.rows(slot)
              for value in (row.get('textCandidates', {}) | row.get('text', {})).values()
              if isinstance(value, str) and re.fullmatch(r'[A-Za-z][A-Za-z0-9_]*', value)}
    src.load_language(wanted.union(COOKING_TEMPLATE_KEYS))
    items = src.by_id(327)
    metadata = defaultdict(list)
    for row in src.rows(334):
        metadata[field(row, 0)].append(row)
    lookup = index(src.csv('lookup/物品获取查询.csv'), '物品编号')
    catalog = index(src.csv('items/item-index.csv'), '配置编号')
    direct = src.grouped_csv('sources/物品来源.csv', '物品ID')
    rewards = src.grouped_csv('sources/奖励组明细.csv', '物品ID')
    entities = src.grouped_csv('relations/物品与实体路径.csv', '物品ID')

    @lru_cache(maxsize=None)
    def item_data(iid):
        raw, rec = items.get(iid), catalog.get(str(iid), {})
        name = src.loc(raw, 1) or rec.get('简体中文名', '')
        desc = unique([src.loc(r, 27) for r in metadata[iid] if src.loc(r, 27)])
        return dict(id=iid, name=name.strip(), en=src.loc(raw, 1, 'en') or rec.get('英文名', ''),
                    tag=text(raw, 6) or rec.get('字段6原始标签', ''),
                    desc=clean('\n\n'.join(desc) or rec.get('中文描述（同号行去重）', '')),
                    source=lookup.get(str(iid), {}).get('获取途径原文', ''),
                    icon=item_icon(iid, 4), iconBig=item_icon(iid, 5))

    def item_icon(iid, number):
        for row in metadata[iid]:
            matches = src.media(text(row, number))
            if matches:
                return matches[0]['url']
        return ''

    def item_evidence(iid):
        return dict(item=evidence(327, items.get(iid)), metadata=[evidence(334, r) for r in metadata[iid]])

    codex = []
    report_path = src.root / 'client-report.json'
    report = json.loads(report_path.read_bytes()) if report_path.is_file() else {}
    source_version = report.get('client_source', {})
    verified_codex_layout = str(source_version.get('data_revision')) == '1749617'
    codex_reward_pools = defaultdict(list)
    rewards_by_item = defaultdict(list)
    if verified_codex_layout:
        for row in src.rows(575):
            codex_reward_pools[field(row, 0)].append(row)
            rewards_by_item[field(row, 2)].append(row)
        def reward_entries(pool_id):
            return [dict(itemId=field(member, 2), name=src.loc(items.get(field(member, 2)), 1),
                         quantity=field(member, 4), evidence=evidence(575, member, (0, 2, 4), '配置'))
                    for member in codex_reward_pools[pool_id]]

        for row in sorted(src.rows(105), key=lambda row: field(row, 0)):
            pool_id = field(row, 3)
            outputs['codex-score-rewards.json'].append(dict(
                tier=field(row, 0), threshold=field(row, 1),
                title=src.loc(row, 2), poolId=pool_id, items=reward_entries(pool_id), dataRevision=1749617,
                evidence=evidence(105, row, (0, 1, 2, 3), '配置')))
        seasons = src.by_id(102)
        for row in sorted(src.rows(101), key=lambda row: (field(row, 1), field(row, 2))):
            season_id, pool_id = field(row, 1), field(row, 3)
            season = seasons[season_id]
            outputs['codex-season-rewards.json'].append(dict(
                id=field(row, 0), seasonId=season_id, seasonName=src.loc(season, 3),
                threshold=field(row, 2), poolId=pool_id, showType=field(row, 4),
                items=reward_entries(pool_id), dataRevision=1749617,
                evidence=evidence(101, row, (0, 1, 2, 3, 4), '配置'),
                seasonEvidence=evidence(102, season, (0, 3), '配置')))
        for slot in (103, 98):
            for row in sorted(src.rows(slot), key=lambda row: field(row, 0)):
                pool_id = field(row, 3)
                outputs['codex-count-rewards.json'].append(dict(
                    id=field(row, 0), sourceSlot=slot, tag=text(row, 1), threshold=field(row, 2),
                    poolId=pool_id, items=reward_entries(pool_id), dataRevision=1749617,
                    evidence=evidence(slot, row, (0, 1, 2, 3), '配置')))
    activity_tables = {24: (6, 2, src.by_id(6)), 25: (271, 3, src.by_id(271))} if verified_codex_layout else {}
    shop_rows_by_item = defaultdict(list)
    road_sources = ((600, 5, defaultdict(list)), (672, 2, shop_rows_by_item))
    road_trackers = {}
    shop_trackers = {}
    secondary_trackers = {}
    habitats = {}
    daily_shop_pages = defaultdict(list)
    shop_pages = defaultdict(list)
    if verified_codex_layout:
        tracker_file = Path(__file__).with_name('data') / 'road-trackers-d1749617.json'
        road_trackers = json.loads(tracker_file.read_bytes())
        shop_trackers = json.loads(tracker_file.with_name('shop-trackers-d1749617.json').read_bytes())
        secondary_trackers = json.loads(tracker_file.with_name('shop-secondary-trackers-d1749617.json').read_bytes())
        habitat_designs = src.by_id(298)
        for row in src.rows(295):
            habitat_id = field(row, 0)
            design = habitat_designs.get(habitat_id)
            name = src.loc(row, 1)
            if design and name and src.loc(design, 1) == name:
                habitats[habitat_id] = dict(name=name, evidence=[evidence(295, row, (0, 1), '原文'),
                                                               evidence(298, design, (0, 1), '原文')])
        for row in src.rows(678):
            if field(row, 6) is not None:
                shop_pages[field(row, 6)].append(dict(id=field(row, 0), refresh=text(row, 4),
                                                      evidence=evidence(678, row, (0, 4, 6), '关联')))
            if text(row, 4) == 'STORE_PAGE_DAILY_REFRESH':
                daily_shop_pages[field(row, 6)].append(dict(id=field(row, 0), evidence=evidence(678, row, (0, 4, 6), '关联')))
        for slot, number, by_item in road_sources:
            for row in src.rows(slot):
                by_item[field(row, number)].append(row)
    codex_sources = src.grouped_csv('sources/物品来源.csv', '物品ID') if verified_codex_layout else {}
    appearance_cards = defaultdict(dict)
    if verified_codex_layout:
        for slot, icon_field in ((116, 5), (221, 6)):
            for row in src.rows(slot):
                if text(row, icon_field) == 'Icon_Appearance_Unlock_Card':
                    appearance_cards[field(row, 3)].setdefault(field(row, 0), []).append(
                        evidence(slot, row, (0, 3, icon_field), '关联'))
    furniture_ids = src.by_id(266)
    creature_ids = src.by_id(189)
    recipe_products = {field(row, 4) for row in src.rows(125) if field(row, 4) != field(row, 0)}
    def acquisition_sources(item_id):
        return [dict(id=int(row['来源编号']), text=row['来源原文'],
                     itemOffset=int(row['槽334行偏移']), sourceOffset=int(row['槽631行偏移']),
                     index=int(row['来源向量序号']))
                for row in codex_sources.get(str(item_id), []) if row['来源原文'] and row['槽631行偏移']]

    for raw in src.rows(96):
        iid = field(raw, 0)
        item = items.get(iid)
        category = _codex_category(item, creature=iid in creature_ids, furniture=iid in furniture_ids,
                                   recipe=iid in recipe_products, crop=field(item, 3) == 75)
        translations = {str(n): src.translation(raw, n) for n in (4, 7, 8, 9, 13, 14, 15, 16)}
        art = []
        path = text(raw, 22)
        if path.startswith('UISprite/'):
            matches = src.media(path)
            art = [dict(m, field=22, logical_path=path) for m in matches] or [dict(field=22, logical_path=path, file=None, url='')]
        data = item_data(iid)
        description_sources = [row for row in metadata[iid] if src.loc(row, 27)] if (
            verified_codex_layout and iid in creature_ids and not src.loc(raw, 4)) else []
        codex.append(dict(id=iid, name=data['name'], en=data['en'], icon=data['icon'], category=category,
                          itemDescription=data['desc'] if category != 'creatures' or description_sources else '',
                          slot=96, row=raw.get('i'), source_offset=raw.get('offset'),
                          description=translations['4'], scientific_name_text=translations['16'],
                          research_objectives={k: translations[k] for k in ('7', '8', '9', '13', '14', '15') if translations[k]},
                          season_images=art, evidence=evidence(96, raw, confidence='原文' if any(translations.values()) else '配置')))
        if verified_codex_layout and category in ('furniture', 'appearance'):
            _display_rank(codex[-1], 'decorQualityRank', metadata[iid], max_rank=4)
        if verified_codex_layout and category == 'materials':
            _display_rank(codex[-1], 'materialQualityRank', metadata[iid], max_rank=4)
        research_refs = text(raw, 10)
        if verified_codex_layout and translations['7'] and re.fullmatch(r'\d+:\d+(?:,\d+:\d+)*', research_refs):
            pools = []
            for pair in research_refs.split(','):
                pool_index, pool_id = map(int, pair.split(':'))
                pools.append(dict(index=pool_index, id=pool_id, items=reward_entries(pool_id)))
            codex[-1]['researchPoolReferences'] = dict(pools=pools, evidence=evidence(96, raw, (0, 10), '关联'))
        sources = acquisition_sources(iid)
        if sources:
            codex[-1]['acquisitionSources'] = sources
        elif item_pool_rows := rewards_by_item.get(iid):
            codex[-1]['itemRewardPools'] = [dict(id=field(row, 0), evidence=evidence(575, row, (0, 2), '关联'))
                                             for row in item_pool_rows]
        if cards := appearance_cards.get(iid):
            codex[-1]['appearanceUnlockCards'] = [
                dict(id=card, name=src.loc(items.get(card), 1), sources=acquisition_sources(card),
                     rewardPools=[dict(id=field(row, 0), evidence=evidence(575, row, (0, 2), '关联'))
                                  for row in rewards_by_item.get(card, [])],
                     shopProducts=[dict(id=field(row, 0), groupId=field(row, 1),
                                        evidence=evidence(672, row, (0, 1, 2), '关联'))
                                   for row in shop_rows_by_item.get(card, [])], evidence=records)
                for card, records in sorted(cards.items())]
        if description_sources:
            codex[-1]['itemDescriptionEvidence'] = [evidence(334, row, (0, 27), '原文') for row in description_sources]
        if verified_codex_layout and text(item, 6) == '道路解锁':
            codex[-1]['roadReferences'] = dict(dataRevision=1749617, **{
                label: [dict(id=field(row, 0), evidence=evidence(slot, row, (0, number), '关联'), **(
                    dict(trackerCondition=text(row, 18), trackerTask=road_trackers.get(text(row, 18)),
                         conditionEvidence=evidence(672, row, (17, 18), '配置'))
                    if slot == 672 and text(row, 17) == 'SHOP_SALE_CONDITION_TRACKER_GOAL_DONE' else {}))
                        for row in by_item.get(iid, [])]
                for label, (slot, number, by_item) in zip(('placement', 'shop'), road_sources)
            })
            for link, row in zip(codex[-1]['roadReferences']['shop'], road_sources[1][2].get(iid, []), strict=True):
                group_id = field(row, 1)
                if pages := daily_shop_pages.get(group_id):
                    link['dailyShop'] = dict(groupId=group_id, pages=pages,
                                             evidence=evidence(672, row, (0, 1, 2), '关联'))
        elif item_shop_rows := shop_rows_by_item.get(iid):
            codex[-1]['shopProducts'] = [dict(id=field(row, 0), groupId=field(row, 1),
                                               pages=shop_pages.get(field(row, 1), []),
                                               evidence=evidence(672, row, (0, 1, 2), '关联'))
                                         for row in item_shop_rows]
            for product, row in zip(codex[-1]['shopProducts'], item_shop_rows, strict=True):
                if text(row, 17) == 'SHOP_SALE_CONDITION_TRACKER_GOAL_DONE':
                    parameter = text(row, 18)
                    if rule := shop_trackers['rules'].get(parameter):
                        product['trackerRule'] = dict(rule, parameter=parameter, source=shop_trackers['source'],
                                                      evidence=evidence(672, row, (17, 18), '配置'))
                        count_rule = rule.get('countRule', {})
                        if counter_item := count_rule.get('itemId'):
                            product['trackerRule']['itemName'] = src.loc(items.get(counter_item), 1)
                if text(row, 23) == 'SHOP_SALE_CONDITION_TRACKER_GOAL_DONE':
                    parameter = text(row, 24)
                    if rule := secondary_trackers['rules'].get(parameter):
                        product['secondaryTrackerRule'] = dict(rule, parameter=parameter, source=secondary_trackers['source'],
                                                               evidence=evidence(672, row, (23, 24), '配置'))
                        if habitat := habitats.get(rule.get('habitatId')):
                            product['secondaryTrackerRule']['habitat'] = habitat
        for number, (slot, type_field, targets) in activity_tables.items():
            target_id = field(raw, number)
            if isinstance(target_id, str) and re.fullmatch(r'[0-9a-f]{8}5555', target_id):
                target_id = int(target_id[:8], 16) ^ 0x53020253
            if target_id is None:
                continue
            target = targets[target_id]
            codex[-1]['activityReference'] = dict(
                id=target_id, type=text(target, type_field), dataRevision=1749617,
                names=[src.loc(target, i) for i in (1, 2)] if slot == 271 else [],
                evidence=evidence(96, raw, (0, number), '关联'),
                targetEvidence=evidence(slot, target, (0, 1, 2, 3) if slot == 271 else (0, 2), '配置'))
            if number == 24 and target_id == 40001:
                codex[-1]['snowfallMembership'] = dict(kind='suite' if field(raw, 19) == 1 else 'creature',
                                                       index=field(raw, 23))
        if verified_codex_layout and category == 'creatures':
            display_number = field(raw, 18)
            # The raw table exporter preserves padded F18 spans as hex strings.
            if isinstance(display_number, str) and re.fullmatch(r'[0-9a-f]{8}5555', display_number):
                display_number = int(display_number[:8], 16) ^ 0x53020253
            if type(display_number) is int and display_number > 0:
                codex[-1]['creatureDisplayNumber'] = dict(number=display_number, dataRevision=1749617,
                                                           evidence=evidence(96, raw, (0, 18), '配置'))
        if verified_codex_layout and field(item, 2) == 204 and iid not in recipe_products:
            recovery = [row for row in metadata[iid] if type(field(row, 8)) is int and field(row, 8) > 0]
            if len(recovery) == 1:
                (row,) = recovery
                codex[-1]['fruitBaseStamina'] = dict(points=field(row, 8), dataRevision=1749617,
                                                     evidence=evidence(334, row, (0, 8), '配置'))
        points = field(raw, 11)
        if verified_codex_layout and iid not in creature_ids and type(points) is int and points > 0:
            codex[-1]['fixedCollectionPoints'] = dict(points=points, dataRevision=1749617,
                                                       evidence=evidence(96, raw, (0, 11), '配置'))
        pool_id = field(raw, 12)
        if verified_codex_layout and field(item, 2) in (500, 501) and type(pool_id) is int:
            reward_items = []
            for pool_row in codex_reward_pools[pool_id]:
                reward_id, quantity = field(pool_row, 2), field(pool_row, 4)
                reward_name = src.loc(items.get(reward_id), 1)
                if reward_name and type(quantity) is int and quantity > 0:
                    reward_items.append(dict(itemId=reward_id, name=reward_name, quantity=quantity,
                                             evidence=evidence(575, pool_row, (0, 2, 4), '配置')))
            if reward_items:
                codex[-1]['suiteReward'] = dict(poolId=pool_id, dataRevision=1749617, items=reward_items,
                                                evidence=evidence(96, raw, (0, 12), '配置'))
    if verified_codex_layout:
        suites = {row['id']: row for row in codex if 'suiteReward' in row}
        equipment_suites = {kind: src.by_id(slot) for kind, slot in (('furniture', 266), ('appearance', 531))}
        for entry in codex:
            sources = [(334, 35, row) for row in metadata[entry['id']]]
            kind = entry['category']
            if kind in equipment_suites and (row := equipment_suites[kind].get(entry['id'])):
                sources.append((266 if kind == 'furniture' else 531, 9, row))
            for slot, number, source in sources:
                suite_id = field(source, number)
                if isinstance(suite_id, str) and re.fullmatch(r'[0-9a-f]{8}5555', suite_id):
                    suite_id = int(suite_id[:8], 16) ^ 0x53020253
                suite = suites.get(suite_id)
                if slot != 334 and suite and suite['category'] != kind:
                    continue
                if suite is None:
                    continue
                assert 'configuredSuite' not in entry, entry['id']
                entry['configuredSuite'] = dict(id=suite['id'], name=suite['name'],
                                                evidence=evidence(slot, source, (0, number), '关联'))
                suite.setdefault('configuredMembers', []).append(dict(
                    id=entry['id'], name=entry['name'], index=entry.get('snowfallMembership', {}).get('index')))
        for suite in suites.values():
            if 'configuredMembers' in suite:
                suite['configuredMembers'].sort(key=lambda member: (member['index'] or 0, member['id']))
    codex_by_id = index(codex)
    furniture, appearance = outputs.get('furniture.json', {}), outputs.get('appearance.json', {})
    if furniture:
        existing = index(furniture['items'])
        # Definition + Codex + direct source is the original inclusion rule for
        # usable furniture omitted by inferred item-group labels.
        for iid, raw in src.by_id(266).items():
            data = item_data(iid)
            source_rows = direct[str(iid)]
            source = data['source'] or '；'.join(dict.fromkeys(r['来源原文'] for r in source_rows if r['来源原文']))
            if (str(iid) not in existing and str(iid) in codex_by_id and source and data['name']
                    and not re.search(r'test|测试|占位|废弃|临时方案', data['name'], re.I)):
                obj = dict(data, craftable=False, cardId=None, cardName='', group='家具与装饰', source=source,
                           mats=[], matsText='', cardSource='', prodSource=source, setId=None, setName='',
                           clientEvidence=dict(definition=evidence(266, raw), codex=codex_by_id[str(iid)]['evidence'],
                                               sources=source_rows, **item_evidence(iid)))
                furniture['items'].append(obj)
                existing[str(iid)] = obj
    dye = index(src.csv('relations/家具染色配置.csv'), '物品编号')
    for kind, obj in (('家具套组', furniture), ('服装套组', appearance)):
        if not obj:
            continue
        sets = index(obj['sets'])
        # A tagged title is meaningful even when field 9 defines no members.
        for iid, row in items.items():
            if text(row, 6) == kind and str(iid) not in sets:
                data = item_data(iid)
                entry = {k: data[k] for k in ('id', 'name', 'en', 'desc', 'icon')}
                entry.update(members=[], clientEvidence=item_evidence(iid))
                if kind == '服装套组':
                    entry['frames'] = []
                obj['sets'].append(entry)
                sets[str(iid)] = entry
        for entry in obj['items'] + obj['sets'] + [m for s in obj['sets'] for m in s['members']]:
            iid = entry['id']
            data, row = item_data(iid), items.get(iid)
            for key in ('en', 'desc', 'source', 'icon', 'iconBig'):
                fill(entry, key, data[key])
            if 'prodSource' in entry:
                fill(entry, 'prodSource', data['source'])
            tags_json = catalog.get(str(iid), {}).get('其它原始标签（字段号）')
            raw_tags = json.loads(tags_json) if tags_json else {
                k: v for k, v in ((row or {}).get('textCandidates', {}) | (row or {}).get('text', {})).items()
                if k.isdigit() and 5 <= int(k) <= 20 and k not in ('6', '7')}
            entry.update(tag2=text(row, 7), rawTags=raw_tags)
            known = lookup.get(str(iid), {})
            for key, col in (('tvPage', '电视购物具体页面'), ('rewardGroupReference', '奖励组与备注（仅表明入组）')):
                fill(entry, key, known.get(col))
            fill(entry, 'entityPaths', unique([r['路径（文件名与字段0同号）'] for r in entities[str(iid)]
                                             if r.get('路径（文件名与字段0同号）')]))
            fill(entry, 'dyeConfigPath', dye.get(str(iid), {}).get('染色配置路径'))
            if str(iid) in codex_by_id:
                c = codex_by_id[str(iid)]
                entry['codexConfig'] = f"{c['row']}@{c['source_offset']}"
            entry.setdefault('clientEvidence', item_evidence(iid))
            if entry.get('cardId'):
                card = lookup.get(str(entry['cardId']), {})
                for key, col in (('cardTvPage', '电视购物具体页面'), ('cardRewardGroupReference', '奖励组与备注（仅表明入组）')):
                    fill(entry, key, card.get(col))
        # Text association never establishes set membership.
        for entry in obj['sets']:
            title = entry.get('name', '').removesuffix('套组').removesuffix('套装')
            if title:
                entry['textAssociations'] = [dict(id=iid, name=item_data(iid)['name'], description=item_data(iid)['desc'],
                                                     evidence=item_evidence(iid))
                                             for iid in items if iid != entry['id'] and title in item_data(iid)['desc']]

    ui_lookup = _furniture_ui_lookup(src) if furniture.get('items') or appearance.get('items') else {}
    _furniture_properties(furniture.get('items', []), src, items, furniture_ids, ui_lookup)
    _appearance_properties(appearance.get('items', []), src, items, ui_lookup)

    # A frame previews the entire outfit, rather than an individual member.
    # load_wiki_extras obtains these from the current client's base display export.
    outfit_configs = src.by_id(531)
    for outfit in appearance.get('sets', []):
        if outfit.get('frames'):
            for member in outfit['members']:
                member['setPreviewFrame'] = outfit['frames'][0]
                member.setdefault('clientEvidence', {})['setPreviewFrame'] = dict(
                    source='outfit.frames', scope='shared_outfit_preview', outfitId=outfit['id'],
                    membership=evidence(531, outfit_configs.get(member['id'])))
    _nature(outputs, src, items, metadata, item_data, direct, clean)
    _creature_size_ranges(outputs.get('creatures.json', []), src, creature_ids, codex_by_id)
    _creature_codex_habitats(outputs.get('creatures.json', []), src, metadata, creature_ids, codex_by_id)
    _creature_codex_scores(outputs.get('creatures.json', []), src, items, metadata, creature_ids, codex_by_id)
    _characters(outputs, src, item_data, clean)
    _world(outputs, src, item_data, clean)
    _recipes(outputs, src, rewards)
    _recipe_base_stamina(outputs.get('cooking.json', []), src, metadata)
    if verified_codex_layout:
        for catalog in (furniture, appearance):
            for entry in catalog.get('items', []) + catalog.get('sets', []):
                _display_rank(entry, 'decorQualityRank', metadata[entry['id']], max_rank=4)
        recipe_rows = src.by_id(125)
        for recipe in outputs.get('cooking.json', []):
            if field(recipe_rows.get(recipe['id']), 4) == recipe['productId']:
                _display_rank(recipe, 'productQualityRank', metadata.get(recipe['productId'], []))
        for flower in outputs.get('gardening.json', {}).get('flowers', []):
            _display_rank(flower, 'flowerQualityRank', metadata.get(flower['plantId'], []))
    __import__('gardening_details').apply(outputs, src, source_dir)
    _material_details(outputs, src, items, metadata)
    for rows in (outputs.get('creatures.json', []), furniture.get('items', []), appearance.get('items', []),
                 outputs.get('gardening.json', {}).get('gathering', [])):
        for obj in rows:
            row = codex_by_id.get(str(obj['id']))
            if row and any(row.get(k) for k in ('description', 'scientific_name_text', 'research_objectives', 'season_images')):
                obj['codex'] = row
    _codex_homepage(codex, report)
    outputs['codex.json'] = codex
    if verified_codex_layout:
        codex_ids = {row['id'] for row in codex}
        for iid, item in sorted(items.items()):
            if field(item, 2) != 204 or iid in codex_ids or iid in recipe_products:
                continue
            recovery = [row for row in metadata[iid] if type(field(row, 8)) is int and field(row, 8) > 0]
            if len(recovery) == 1:
                (row,) = recovery
                outputs['other-food-stamina.json'].append(dict(
                    id=iid, name=item_data(iid)['name'], points=field(row, 8), dataRevision=1749617,
                    evidence=evidence(334, row, (0, 8), '配置')))
    meta = outputs.get('meta.json')
    if meta is not None:
        meta.pop('auditSupplement', None)
        counts = meta.setdefault('counts', {})
        for obj, item_key, set_key in ((furniture, 'furniture', 'furnitureSets'), (appearance, 'appearance', 'outfitSets')):
            if obj:
                counts[item_key], counts[set_key] = len(obj['items']), len(obj['sets'])
        if furniture:
            counts.update(craftableFurniture=sum(bool(i['craftable']) for i in furniture['items']),
                          nonCraftableFurniture=sum(not i['craftable'] for i in furniture['items']),
                          furnitureByGroup=dict(Counter(i['group'] for i in furniture['items'])))
        garden = outputs.get('gardening.json', {})
        counts.update(gathering=len(garden.get('gathering', [])),
                      gatheringByCategory=dict(Counter(i['category'] for i in garden.get('gathering', []))),
                      codex=len(codex), codexWithDescription=sum(bool(r['description']) for r in codex),
                      codexWithResearch=sum(bool(r['research_objectives']) for r in codex),
                      codexWithSeasonImages=sum(any(i['url'] for i in r['season_images']) for r in codex))
        creatures = outputs.get('creatures.json', [])
        gallery = src.by_id(189)
        texts = Counter()
        unresolved = unlisted = 0
        for creature in creatures:
            row = gallery.get(creature['id'])
            if row is None:
                continue
            body = text(row, 6) or src.loc(row, 6)
            if body:
                texts[body] += 1
            if not text(row, 11):
                unlisted += 1
            elif not creature.get('gallery'):
                unresolved += 1
        materials = outputs.get('materials.json', {})
        meta['coverage'] = dict(
            creatures=dict(total=len(creatures), exhibitionReused=sum(n for n in texts.values() if n > 1),
                           galleryUnresolved=unresolved, galleryUnlisted=unlisted),
            materials=dict(total=len(materials), sourceEmpty=sum(not m.get('source') for m in materials.values())),
            quests={})
        meta['clientData'] = dict(source='data_src/raw', evidenceSchema=2,
                                  slots=sorted(src._tables), mediaIndex='data_src/client-media.jsonl')
    return outputs


def _furniture_ui_lookup(src):
    report_path = src.root / 'client-report.json'
    if not report_path.is_file():
        return {}
    report = json.loads(report_path.read_bytes())
    lookup = json.loads(FURNITURE_UI_LOOKUP.read_bytes())
    if (str(report.get('revision')) == str(lookup['resourceRevision'])
            and str(report.get('client_source', {}).get('data_revision')) == str(lookup['dataRevision'])
            and report.get('source_sha256', {}).get('ed.obb') == lookup['edSha256']):
        return lookup
    return {}


def _appearance_properties(entries, src, items, lookup):
    if not entries or not lookup:
        return
    tags = (('defaultColorTags', 9, 'colorTagKeys'), ('materialTags', 11, 'materialTagKeys'),
            ('styleTags', 12, 'styleTagKeys'))
    language = src.load_language({entry['textKey'] for _, _, source in tags
                                  for entry in lookup[source].values() if entry['textKey']})
    for item in entries:
        raw = items.get(item['id'])
        details, fields, text_keys = {}, [0], {}
        for key, number, source in tags:
            original = [tag.strip() for tag in text(raw, number).split(',') if tag.strip()]
            keys = [lookup[source].get(tag, {}).get('textKey') for tag in original]
            translated = [language.get(key, {}).get('zh-Hans') for key in keys]
            if translated and all(translated):
                details[key] = list(dict.fromkeys(translated))
                text_keys[key] = keys
                fields.append(number)
        if details:
            item['appearanceDetails'] = dict(details, evidence=evidence(327, raw, fields, '原文'),
                                             textKeys=text_keys)


def _furniture_properties(entries, src, items, furniture_ids, lookup):
    if not entries:
        return
    material_keys = lookup.get('materialTagKeys', {})
    color_keys = lookup.get('colorTextKeys', {})
    dye_defaults = lookup.get('dyeDefaultColors', {})
    dye_rows = src.by_id(195) if dye_defaults else {}
    localization_keys = {tag['textKey'] for tag in material_keys.values() if tag['textKey']} | set(color_keys.values())
    language = src.load_language(localization_keys) if localization_keys else {}
    verify_sizes = set(src.by_id(265)) & furniture_ids.keys()
    codex_ids = src.by_id(96)
    entities = defaultdict(list)
    for row in src.rows(209):
        entities[field(row, 0), field(row, 1)].append(row)
    for entry in entries:
        iid = entry['id']
        raw = items.get(iid)
        details = {}
        tag_fields = [0]
        for key, number in (('defaultColorTags', 9), ('materialTags', 11)):
            tags = list(dict.fromkeys(tag.strip() for tag in text(raw, number).split(',') if tag.strip()))
            if tags:
                details[key] = tags
                tag_fields.append(number)
        if len(tag_fields) > 1:
            details['tagEvidence'] = evidence(327, raw, tag_fields, '原文')

        if materials := details.get('materialTags'):
            keys = [material_keys.get(tag, {}).get('textKey') for tag in materials]
            translated = [language.get(key, {}).get('zh-Hans') for key in keys]
            if all(translated):
                details['materialDisplayTags'] = list(dict.fromkeys(translated))
                details['materialDisplayTextKeys'] = keys

        if color := dye_defaults.get(str(iid)):
            dye_row = dye_rows.get(iid)
            if dye_row and dye_row.get('offset') == color['rowOffset']:
                tags = [language.get(color_keys.get(str(tag)), {}).get('zh-Hans') for tag in color['colorTagIds']]
                if tags and all(tags):
                    details['defaultColorTags'] = list(dict.fromkeys(tags))
                    details['defaultColorEvidence'] = dict(config=evidence(195, dye_row, (0,), '配置'), **color)

        item_type = field(raw, 2)
        matches = entities.get((iid, item_type), [])
        # Same-type hard-finish rows were verified in the D1749617 Codex scope.
        hard_finish_verified = item_type != 800 or (lookup and iid in codex_ids)
        if iid in verify_sizes and item_type not in (None, 6, 101) and hard_finish_verified and len(matches) == 1:
            entity = matches[0]
            width, depth = field(entity, 7), field(entity, 8)
            if all(type(axis) is int and axis > 0 for axis in (width, depth)):
                details['size'] = dict(width=width / 2, depth=depth / 2,
                                       evidence=evidence(209, entity, (0, 1, 7, 8), '配置'))
        if details:
            entry['furnitureDetails'] = details


def _creature_size_ranges(creatures, src, exhibition_ids, codex_ids):
    report_path = src.root / 'client-report.json'
    if not creatures or not report_path.is_file():
        return
    report = json.loads(report_path.read_bytes())
    revision = report.get('client_source', {}).get('data_revision')
    if str(revision) != '1749617':
        return

    rows = src.by_id(135)
    for creature in creatures:
        iid = creature['id']
        if iid not in exhibition_ids or str(iid) not in codex_ids:
            continue
        row = rows.get(iid)
        low, high, bits = (field(row, number) for number in (4, 5, 6))
        if not all(type(value) is int for value in (low, high, bits)):
            continue
        if not (0 < low <= high and 0 <= bits < 2**32):
            continue
        scale = struct.unpack('>f', bits.to_bytes(4, 'big'))[0]
        if not (math.isfinite(scale) and 0 < scale <= 100):
            continue
        # Match the client float32 multiplication before displaying two decimals.
        creature['codexSizeRange'] = dict(
            minCm=struct.unpack('>f', struct.pack('>f', low * scale))[0],
            maxCm=struct.unpack('>f', struct.pack('>f', high * scale))[0],
            dataRevision=int(revision), evidence=evidence(135, row, (0, 4, 5, 6), '配置'))


def _creature_codex_habitats(creatures, src, metadata, exhibition_ids, codex_ids):
    report_path = src.root / 'client-report.json'
    if not creatures or not report_path.is_file():
        return
    report = json.loads(report_path.read_bytes())
    revision = report.get('client_source', {}).get('data_revision')
    if str(revision) != '1749617':
        return

    text_keys = {key: symbolic_key(token) for key, token in CODEX_HABITAT_TEXT_KEYS.items()}
    cliff_key = symbolic_key('TagDisplayName_Habitat_Cliff')
    language = src.load_language([*text_keys.values(), cliff_key])
    for creature in creatures:
        iid = creature['id']
        if iid not in exhibition_ids or str(iid) not in codex_ids:
            continue
        rows = [row for row in metadata[iid] if text(row, 30)]
        if len(rows) != 1:
            continue
        row = rows[0]
        key = text(row, 30)
        cliff_candidate = key == 'CHabitat_Habitat_Cliff'
        loc_key = cliff_key if cliff_candidate else text_keys.get(key)
        loc = language.get(loc_key, {})
        if loc.get('zh-Hans'):
            creature['codexHabitat'] = dict(zh=loc['zh-Hans'], dataRevision=int(revision), configKey=key,
                                            textKey=loc_key, configCandidate=cliff_candidate,
                                            evidence=evidence(334, row, (0, 30), '关联' if cliff_candidate else '原文'))


def _creature_codex_scores(creatures, src, items, metadata, exhibition_ids, codex_ids):
    report_path = src.root / 'client-report.json'
    if not creatures or not report_path.is_file():
        return
    report = json.loads(report_path.read_bytes())
    revision = report.get('client_source', {}).get('data_revision')
    if str(revision) != '1749617':
        return

    scores = {}
    for row in src.rows(97):
        key = (text(row, 1), field(row, 2, 0), field(row, 3))
        if key in scores:
            raise ValueError(f'Duplicate Codex score rule: {key}')
        scores[key] = row
    tags = {7: '鱼', 50: '鱼', 63: '昆虫', 66: '昆虫', 26: '赶海生物'}
    for creature in creatures:
        iid = creature['id']
        if iid not in exhibition_ids or str(iid) not in codex_ids:
            continue
        rows = [row for row in metadata[iid] if text(row, 30)]
        if len(rows) != 1:
            continue
        row = rows[0]
        rank = field(row, 15, 0)
        tag = tags.get(field(items.get(iid), 2))
        rules = [scores.get((tag, rank, star)) for star in (1, 2, 3)]
        increments = [field(rule, 4) for rule in rules]
        if any(type(points) is not int or points <= 0 for points in increments):
            continue
        creature['codexStarScores'] = dict(
            totals=[sum(increments[:star]) for star in (1, 2, 3)], dataRevision=int(revision), rank=rank,
            rankEvidence=evidence(334, row, (0, 15), '配置'),
            ruleEvidence=[evidence(97, rule, (0, 1, 2, 3, 4), '配置') for rule in rules])


def _nature(outputs, src, items, metadata, item_data, direct, clean):
    creatures = index(outputs.get('creatures.json', []))
    gallery = src.by_id(189)
    codex = src.by_id(96)
    group = gallery.get(44083)
    group_text = text(group, 6) or src.loc(group, 6)
    group_count = sum((text(r, 6) or src.loc(r, 6)) == group_text
                      for iid, r in gallery.items() if str(iid) in creatures)
    habitats = index(src.csv('relations/生物图鉴正式地区.csv'), '物品编号')
    entity_paths = defaultdict(dict)
    for row in src.rows(209):
        if text(row, 4).startswith('Entity/Creature/'):
            entity_paths[field(row, 0)][text(row, 4)] = row
    icon_groups = defaultdict(set)
    for iid, rows in metadata.items():
        for row in rows:
            paths = (text(row, 4), text(row, 5))
            if all(paths):
                icon_groups[paths].add(iid)
    for iid_s, obj in creatures.items():
        iid = int(iid_s)
        raw = gallery.get(iid)
        refs = obj.setdefault('clientEvidence', {})
        body = text(raw, 6) or src.loc(raw, 6)
        obj['exhibitionSource'] = None
        if body:
            obj['exhibitionSource'] = 'slot189'
            if body == group_text and group_count > 1:
                obj['exhibitionReused'] = dict(groupItemId=field(group, 0), count=group_count)
                refs['exhibitionReused'] = [evidence(189, r, (6,), '关联') for r in (raw, group)]
        elif src.loc(codex.get(iid), 4):
            obj['exhibitionSource'] = 'codexDescription'
            refs['exhibitionSource'] = evidence(96, codex[iid], (4,), '原文')
        if raw:
            fill(obj, 'exhibitionText', body)
            obj.setdefault('clientEvidence', {})['exhibition'] = evidence(189, raw, (0, 1, 6, 11))
            images = src.images(raw)
            if images:
                fill(obj, 'gallery', images[0]['url'])
        path = text(raw, 11)
        gallery_subject = re.match(r'UISprite/Load/GalleryHandbook/ItemGalleryHandBook/(\d+)_', path)
        if gallery_subject and (subject_id := int(gallery_subject[1])) != iid:
            obj['galleryRef'] = path
            obj['galleryReferencedItemId'] = subject_id
            refs['galleryRef'] = evidence(189, raw, (0, 11), '关联')
        if not raw:
            obj['galleryStatus'] = '无同号展陈'
        elif obj.get('gallery'):
            obj['galleryStatus'] = '已导出'
        elif path:
            obj.update(galleryStatus='引用未定位', galleryRef=path)
            refs['galleryRef'] = evidence(189, raw, (11,), '未解')
        else:
            obj['galleryStatus'] = '未列图'
        hab = habitats.get(iid_s)
        if hab is not None:
            obj['seasonKnown'] = bool(hab.get('季节'))
            if not obj['seasonKnown']:
                obj['season'] = '未知'
                obj.setdefault('clientEvidence', {})['season'] = [evidence(334, r, (35,), '配置') for r in metadata[iid]]
        task = '任务道具' in text(items.get(iid), 6).split(',')
        if task:
            obj['isTaskItem'] = True
            refs['taskItem'] = evidence(327, items[iid], (6,), '原文')
        if not raw:
            candidates = set()
            for row in metadata[iid]:
                candidates.update(icon_groups[(text(row, 4), text(row, 5))])
            candidates = {other for other in candidates if other != iid and other in gallery and
                          entity_paths[iid].keys() & entity_paths[other].keys() and str(other) in creatures}
            target = next(iter(candidates)) if len(candidates) == 1 else None
            obj.update(relatedExhibitionId=target,
                       relatedExhibitionRoute=f'/creatures/{target}/' if target else None)
            obj.setdefault('clientEvidence', {})['variant'] = dict(sharedEntities=sorted(entity_paths[iid]),
                                                                 candidates=sorted(candidates))
            if target is not None:
                shared = entity_paths[iid].keys() & entity_paths[target].keys()
                joined = [r for owner in (iid, target) for r in metadata[owner]
                          if {iid, target} <= icon_groups[text(r, 4), text(r, 5)]]
                refs['relatedExhibitionId'] = (
                    [evidence(334, r, (0, 4, 5), '关联') for r in joined] +
                    [evidence(209, entity_paths[owner][path], (0, 4), '关联')
                     for owner in (iid, target) for path in sorted(shared)] +
                    [evidence(189, gallery[target], (0,), '关联')])
    garden = outputs.get('gardening.json')
    if garden is None:
        return
    gathered = index(garden.setdefault('gathering', []))
    # Mineral-tagged natural resources may use the more specific 宝石基石 tag.
    for iid, row in items.items():
        tag = text(row, 6)
        if (str(iid) not in gathered and tag == '宝石基石' and
                any(re.search(r'矿石.*(?:敲|采|挖)|(?:敲|采|挖).*矿石', r.get('来源原文', '')) for r in direct[str(iid)])):
            obj = dict(item_data(iid), category='矿产', clientEvidence=dict(item=evidence(327, row), sources=direct[str(iid)]))
            garden['gathering'].append(obj)
    source_rows = src.grouped_csv('sources/物品来源.csv', '物品ID')
    paths = src.csv('ecology/seed-growth.csv')
    for obj in garden.get('chains', []):
        source = next((r for r in paths if str(obj['seedId']) == r['种子编号'] and obj['chain'] == r['名称链（含种子）']), None)
        if source:
            ids = integers(source['完整编号链'], ' → ')
            names = source['名称链（含种子）'].split(' → ')
            refs = [evidence(343, src.by_id(343).get(ids[0]), (0, 1, 2))]
            refs += [evidence(723, src.by_id(723).get(i), (0, 1, 2)) for i in ids[1:-1]]
            if source.get('关联花材编号') and ids:
                harvest = src.by_id(245).get(ids[-1])
                if harvest:
                    refs.append(evidence(245, harvest, (0, 1, 2)))
            obj.update(stages=[dict(id=i, name=n) for i, n in zip(ids, names)], initialEffect=source['效果枚举'],
                       flowerMaterialId=int(source['关联花材编号']) if source.get('关联花材编号') else None,
                       clientEvidence=refs)
    for obj in garden.get('flowers', []):
        row = src.by_id(245).get(obj['plantId'])
        if row:
            related = [v for v in (obj['plantId'], obj.get('materialId'), obj.get('budId')) if v is not None]
            obj['materialSources'] = source_rows[str(obj.get('materialId'))]
            obj['harvestEvidence'] = dict(plant_id=obj['plantId'], material_id=obj.get('materialId'), bud_id=obj.get('budId'),
                                         field_2_raw=field(row, 2), evidence=evidence(245, row),
                                         sources_by_item={str(i): source_rows[str(i)] for i in related},
                                         harvest_text=[], plant_text=[])
    # Find task prose by the configured flower names. Color prefixes describe
    # variants of one species; they are not IDs or localization row positions.
    flower_tokens = {}
    for obj in garden.get('flowers', []):
        name = obj.get('plantName', '')
        family = re.sub(r'^(?:白色|红色|黄色|蓝色|紫色|粉色|橙色|黑色|白|红|黄|蓝|紫|粉|橙|黑)', '', name)
        family = re.sub(r'(?:植株|花株|花种|种子)$', '', family)
        if len(family) >= 2:
            flower_tokens[obj['plantId']] = (name, family)
    flower_prose = []
    families = set(family for _, family in flower_tokens.values())
    for row in src.jsonl(src.root / 'library/ed.jsonl.gz'):
        body = row.get('zh-Hans') or ''
        if any(family in body for family in families) and re.search(r'采摘|收获|采集|采下|摘下|剪下|花材|植株|花种', body):
            flower_prose.append(row)
    for obj in garden.get('flowers', []):
        harvest = obj.get('harvestEvidence')
        names = flower_tokens.get(obj['plantId'])
        if harvest is not None and names:
            name, family = names
            for row in flower_prose:
                body = row['zh-Hans']
                if family in body:
                    target = 'harvest_text' if re.search(r'采摘|收获|采集|采下|摘下|剪下|花材', body) else 'plant_text'
                    if target == 'harvest_text' or name in body:
                        harvest[target].append(dict(key=row['key'], row_offset=row.get('row_offset'), text=body,
                                                    scope='名称匹配的客户端原文', source='data_src/library/ed.jsonl.gz'))
    cycles = index(src.csv('gardening/作物种植周期.csv'), '种子编号')
    variants = src.grouped_csv('gardening/果株收获与变异.csv', '种子编号')
    used = set()
    for obj in garden.get('crops', []):
        row = cycles.get(str(obj['seedId']))
        if row:
            obj.update(stageIds=integers(row.get('槽147字段4苗编号（原序）')), cycleEnum=row.get('周期枚举原文'),
                       clientEvidence=evidence(147, src.by_id(147).get(obj['seedId'])))
        for branch in obj.get('variants', []):
            used.add(branch['plantId'])
            source = next((r for r in variants[str(obj['seedId'])] if int(r['果株编号']) == branch['plantId'] and
                           int(r['果实编号']) == branch['fruitId']), None)
            if source:
                branch.update(formEnum=source['形态枚举'], rankEnum=source['品质枚举'],
                              clientEvidence=dict(harvest=evidence(140, src.by_id(140).get(branch['plantId'])),
                                                  mutation=evidence(144, src.by_id(144).get(branch['plantId']))))
    garden['harvestOnly'] = [dict(plant_id=field(r, 0), fruit_id=field(r, 1), evidence=evidence(140, r))
                             for r in src.rows(140) if field(r, 0) not in used]
    garden['sourceTexts'] = [dict(topic=r['主题'], key=int(r['键']), index=int(r['槽1字典行']), offset=int(r['行偏移']),
                                text=r['简中原文'], site_omitted_template='%s' in r['简中原文'])
                            for r in src.csv('gardening/种植与花色培育原文.csv')]


def _characters(outputs, src, item_data, clean):
    from derive_neighbor_rewards import attach_rewards

    neighbors = index(outputs.get('neighbors.json', []), 'npcId')
    if 'neighbors.json' in outputs:
        attach_rewards(src, neighbors.values(), outputs.get('furniture.json', {}))
    grouped = defaultdict(lambda: defaultdict(list))
    paths = index([r for r in src.csv('story/章节任务步骤路径.csv') if r.get('记录类型') == 'Task'], '路径编号')
    for slot, label in ((44, 'model'), (428, 'profile')):
        for row in src.rows(slot):
            nid = field(row, 0)
            if str(nid) in neighbors:
                grouped[str(nid)]['profile'].append(dict(kind='profile', npc_id=nid, source=evidence(slot, row),
                                                        **{label: dict(source=evidence(slot, row), raw_row=row)}))
                if slot == 428:
                    for number, key in ((8, 'avatar'), (7, 'portrait'), (6, 'affinityImage')):
                        matches = src.media(text(row, number))
                        if matches:
                            neighbors[str(nid)][key] = matches[0]['url']
    orders = src.by_id(435)
    slots = ((426, 'speech', 4), (430, 'food_crop_comment', 1), (431, 'task_parameter', 0),
             (432, 'outfit', 0), (433, 'decor_image_reference', 0), (438, 'house_doorplate', 0),
             (439, 'gift_preference', 0), (442, 'affinity_task', 0), (464, 'house_configuration', 2),
             (474, 'npc_parameter_474', 0), (681, 'story', 0))
    for slot, kind, npc_field in slots:
        for row in src.rows(slot):
            nid = field(row, npc_field)
            if str(nid) not in neighbors:
                continue
            record = dict(kind=kind, npc_id=nid, source=evidence(slot, row, confidence='原文' if slot in (426, 430) else '配置'), raw_row=row)
            if slot == 426:
                record['fields'] = [dict(field=n, text_raw=text(row, n), site_normalized=clean(text(row, n))) for n in (6, 7) if text(row, n)]
            if slot == 430:
                record['comments'] = {str(n): dict(token=text(row, n), localization=(src.language or {}).get(symbolic_key(text(row, n)), {})) for n in (2, 4, 6)}
            if slot == 431:
                token = text(row, 3)
                record.update(task_reference=paths.get(text(row, 5)),
                              item_for_field2_code2=item_data(int(token)) if field(row, 2) == 2 and token.isdecimal() else None)
            if slot == 432:
                record['outfit_ids_by_field'] = {str(n): [dict(token=token, item_exact_id=item_data(int(token)) if token.isdecimal() else None)
                                                         for token in text(row, n).split(';') if token] for n in (2, 3, 4, 5)}
            if slot == 439:
                ids = integers(text(row, 3), ';')
                bucket = 'dislike' if field(row, 1) == 4 else 'like'
                owner = neighbors[str(nid)]
                prefs = owner.setdefault('prefs', {}).setdefault(bucket, [])
                if text(row, 2) == '好感' and not ids:
                    owner['prefs']['neutralNote'] = '偏好档「好感」的 10 行未配置具名物品'
                    owner['prefs']['neutralNoteEvidence'] = evidence(439, row, (1, 2, 3), '配置')
                present = {p['id'] for p in prefs}
                for iid in ids:
                    if iid not in present:
                        data = item_data(iid)
                        prefs.append(dict(id=iid, name=data['name'], icon=data['icon']))
                        present.add(iid)
                record['preference_export'] = dict(level_code=field(row, 1), items=[item_data(iid) for iid in ids])
            if slot == 442:
                condition = json.loads(text(row, 3)) if text(row, 3) else None
                record.update(condition=condition, task_references=[dict(json_path=p, task_reference=paths.get(str(t))) for p, t in task_references(condition)])
            if slot == 474 and field(row, 2) == 100 and field(row, 3) == 3:
                record.update(kind='special_ability', ability=dict(token=text(row, 4), localization=(src.language or {}).get(symbolic_key(text(row, 4)), {})),
                              unlock=src.translation(row, 5), task_reference=paths.get(text(row, 8)))
            grouped[str(nid)][record['kind']].append(record)
    for slot, kind in ((435, 'decor_order'), (434, 'decor_rating'), (436, 'decor_requirement')):
        for row in src.rows(slot):
            owner = row if slot == 435 else orders.get(field(row, 0))
            nid = field(owner, 6)
            if str(nid) in neighbors:
                record = dict(kind=kind, npc_id=nid, source=evidence(slot, row), raw_row=row)
                if slot == 435:
                    record['conditions'] = {str(n): json.loads(text(row, n)) if text(row, n) else None for n in (9, 10)}
                elif slot == 434:
                    record.update(satisfaction_localization=src.translation(row, 7), response_localization=src.translation(row, 8),
                                  rewards=[dict(source=dict(source=evidence(575, reward), raw_row=reward), item=item_data(field(reward, 2)))
                                           for reward in src.rows(575) if field(reward, 0) == field(row, 5)])
                    loc = record['satisfaction_localization']
                    numbers = re.findall(r'\d+', (loc or {}).get('zh') or '')
                    threshold = field(row, 3)
                    if threshold is not None and len(numbers) == 1 and int(numbers[0]) != threshold:
                        record['conflicts'] = [dict(配置=threshold, 文案=int(numbers[0]), confidence='冲突',
                            evidenceA=evidence(slot, row, (3,), '配置'),
                            evidenceB=dict(evidence(slot, row, (7,), '原文'), localization=loc))]
                elif slot == 436:
                    template, token = src.loc(row, 13), text(row, 7)
                    record['item_if_name_template'] = item_data(int(token)) if '{name}' in template and token.isdecimal() else None
                grouped[str(nid)][kind].append(record)
    for nid, groups in grouped.items():
        obj = neighbors[nid]
        obj['clientDetails'] = groups
        obj['quotes'] = unique(obj.get('quotes', []) + [v['site_normalized'] for r in groups.get('speech', []) for v in r['fields'] if v['site_normalized']])
        obj['quoteCount'] = len(obj['quotes'])
        obj['specialAbilities'] = [dict(text=r['ability']['localization'].get('zh-Hans', ''), unlock=r['unlock'], task=r['task_reference'], evidence=r['source']) for r in groups.get('special_ability', [])]
        obj['foodCropComments'] = [dict(field=n, text=v['localization'].get('zh-Hans', ''), evidence=r['source']) for r in groups.get('food_crop_comment', []) for n, v in r['comments'].items() if v['localization']]


def _world(outputs, src, item_data, clean):
    from derive_island_creatures import attach_creatures

    world = outputs.get('world.json', {})
    scenes = {r['id']: r for r in src.jsonl(src.root / 'raw/island-scenes.jsonl')}
    for key, slot in (('islands', 667), ('activities', 16)):
        rows = src.by_id(slot)
        for obj in world.get(key, []):
            row = rows.get(obj['id'])
            if not row:
                continue
            obj['evidence'], obj['images'] = evidence(slot, row), src.images(row)
            if slot == 667:
                obj.update(sceneId=field(row, 16), nameEn=src.loc(row, 1, 'en'), themeRaw=text(row, 25),
                           itemIdsByField={str(n): [dict(itemId=i, name=item_data(i)['name']) for i in integers(text(row, n))] for n in (26, 27)},
                           entityPathsByField={str(n): text(row, n) for n in (5, 8, 11, 14) if text(row, n)})
                scene = scenes.get(obj['sceneId'])
                obj['sceneInternalName'] = scene['name'] if scene else None
                obj['sceneInternalNameEvidence'] = [evidence(slot, row, (16,), '配置' if scene else '未解')]
                if scene:
                    obj['sceneInternalNameEvidence'].append(scene['evidence'])
            else:
                pairs = [integers(p) for p in text(row, 12).split(';') if p]
                obj.update(panelPath=text(row, 7), ctaText=src.loc(row, 16) or None, titleEn=src.loc(row, 1, 'en'),
                           descriptionEn=src.loc(row, 2, 'en'), itemPairsField12=[dict(itemId=p[0], value=p[1], name=item_data(p[0])['name']) for p in pairs if len(p) == 2])
    attach_creatures(world.get('islands', []), src.csv('ecology/habitats.csv'))
    season = world.get('season')
    raw_seasons = src.rows(693)
    if season and raw_seasons:
        row = raw_seasons[0]
        season.update(configuredStartRaw=text(row, 23), configuredEndRaw=text(row, 24), configuredTimezone=None,
                      evidence=evidence(693, row), images=src.images(row),
                      volumes=[dict(id=field(r, 0), name=src.loc(r, 1).strip(), summary=src.loc(r, 2), nameEn=src.loc(r, 1, 'en'), summaryEn=src.loc(r, 2, 'en'), chapterIds=integers(text(r, 3)), source=evidence(699, r, confidence='原文')) for r in src.rows(699)])
        task_rows = src.grouped_csv('story/奇季章节任务编号.csv', '章节编号')
        chapters = src.by_id(700)
        for obj in season.get('chapters', []):
            row = chapters.get(obj['id'])
            if row:
                obj.update(evidence=evidence(700, row, confidence='原文'), titleEn=src.loc(row, 4, 'en'), summaryEn=src.loc(row, 5, 'en'),
                           tasks=[dict(order=int(r['清单序号']), id=int(r['任务编号']), path=r['任务路径'], pathSource=r['路径出处']) for r in task_rows[str(obj['id'])]])
                for number, key in ((6, 'cardImage'), (7, 'photoImage')):
                    matches = src.media(text(row, number))
                    if matches:
                        obj[key] = matches[0]['url']
    for group_number, group in enumerate(world.get('tvShopping', []), 1):
        channel, _, tab = group['channel'].partition(' · ')
        group['paths'] = [r for r in src.csv('sources/电视购物页面商品.csv') if
                          (r.get('频道名') or '络米购物') + ' · ' + (r.get('页签名') or r.get('页面名') or '精选') == group['channel']]
        product_groups = defaultdict(list)
        for path in group['paths']:
            product_groups[int(path['物品ID'])].append(path['商品组编号'])
        occurrences = Counter()
        for item in group['items']:
            iid = item['id']
            pos = occurrences[iid]
            occurrences[iid] += 1
            groups = product_groups[iid]
            number = groups[pos] if pos < len(groups) else f'page{group_number}-{pos + 1}'
            item['anchor'] = f'tv-{number}-{channel}-{tab}-{iid}'
    guides = {(g['cat'], g['question']): g for g in outputs.get('guides.json', [])}
    grouped = defaultdict(list)
    for row in src.rows(725):
        grouped[src.loc(row, 2) or '基础功能', src.loc(row, 7), field(row, 10) or 1].append(row)
    for (category, question, seq), rows in grouped.items():
        guide = guides.get((category, question))
        if guide is None:
            continue
        page = next((p for p in guide['pages'] if p['seq'] == seq), None)
        if page is None:
            continue
        sources, selected = [], set()
        for row in sorted(rows, key=lambda r: field(r, 1) or 0):
            mode = {1: 'pc', 2: 'touch'}.get(field(row, 15))
            body = src.loc(row, 12)
            test = '[test]' in body.lower()
            assets = src.images(row)
            sources.append(dict(id=field(row, 1), source=evidence(725, row, confidence='原文' if body else '配置'), platformField15=field(row, 15),
                                platform=mode, test=test, bodyRaw=body, bodyRawEn=src.loc(row, 12, 'en'),
                                siteStyleText={m: clean(body, m) for m in ('pc', 'touch')}, assets=assets))
            if mode and not test and mode not in selected and clean(body, mode):
                page[mode] = clean(body, mode)
                selected.add(mode)
                for number, target in ((3, 'categoryIcon'), (8, 'entryIcon')):
                    matches = src.media(text(row, number))
                    if matches:
                        fill(guide, target, matches[0]['url'])
                matches = src.media(text(row, 13)) or src.media(text(row, 14))
                if matches:
                    page['imgPc' if mode == 'pc' else 'imgTouch'] = matches[0]['url']
        page['clientSources'] = sources


def task_references(node, path='$'):
    if isinstance(node, list):
        for i, child in enumerate(node):
            yield from task_references(child, f'{path}[{i}]')
    elif isinstance(node, dict):
        for key, child in node.items():
            location = f'{path}.{key}'
            if key == 'taskId' and isinstance(child, int):
                yield location, child
            elif key == 'taskIds' and isinstance(child, list):
                for i, task in enumerate(child):
                    yield f'{location}[{i}]', task
            else:
                yield from task_references(child, location)


def matching_assignment(slots, remaining):
    if not slots:
        return {} if not +remaining else None
    position, quantity, choices = slots[0]
    for iid in choices:
        if remaining[iid] >= quantity:
            remaining[iid] -= quantity
            child = matching_assignment(slots[1:], remaining)
            remaining[iid] += quantity
            if child is not None:
                return {position: iid, **child}
    return None


def _material_details(outputs, src, items, metadata):
    ecology = {r['id'] for r in outputs.get('creatures.json', [])}
    exhibition = src.by_id(189)
    for key, obj in outputs.get('materials.json', {}).items():
        iid = int(key)
        item = items.get(iid)
        if iid in (30115, 30299, 30300, 152052):
            for row in metadata[iid]:
                desc = src.loc(row, 27)
                if desc:
                    obj.update(sourceDesc=desc.splitlines()[0], evidence=[evidence(334, row, (27,), '原文')])
                    break
        elif (1141000 <= iid <= 1141015 and '食材_鱼' in text(item, 15).split(',')
              and iid not in ecology and iid not in exhibition):
            obj.update(status='候选', note='客户端有物品与食材_鱼标签；无同号生态/展陈记录',
                       evidence=[evidence(327, item, (0, 1, 15), '关联')])
        elif iid in (30032, 30207) and not obj.get('source'):
            obj.update(status='未核实', evidence=[evidence(327, item, (0, 1), '未解')] if item else [])


def _buff_components(buff, components):
    result = []
    for iid in (buff or {}).get('componentIds', []):
        row = components.get(iid)
        op, value = (5, 6) if field(row, 1) == 1 else (3, 4)
        result.append(dict(id=iid, type=text(row, op), value=text(row, value),
                           evidence=evidence(75, row, (0, op, value), '配置') if row else
                           evidence(73, buff, (16,), '未解')))
    return result


def _cooking_notes(src, buffs, components):
    notes = []
    for row in src.rows(121):
        if text(row, 1) != 'COOK_EAT_EFFECT_TYPE_PERFECT':
            continue
        buff_id = field(row, 2)
        buff = buffs.get(buff_id)
        refs = [evidence(121, row, (1, 2, 3), '配置' if buff else '未解')]
        if buff:
            refs.append(evidence(73, buff, (0, 16, 20), '配置' if 'componentIds' in buff else '未解'))
        templates = []
        for key in COOKING_TEMPLATE_KEYS:
            entry = (src.language or {}).get(key)
            templates.append(dict(key=key, text=entry.get('zh-Hans') if entry else None,
                                  evidence=dict(path='data_src/library/ed.jsonl.gz', package='ed.obb', slot=1,
                                                field='zh-Hans', row=entry.get('index') if entry else None,
                                                offset=entry.get('row_offset') if entry else None,
                                                confidence='原文' if entry else '未解')))
        notes.append(dict(type=text(row, 1), dishTagsRaw=text(row, 3), buffId=buff_id,
                          componentRefRaw=field(buff, 16), components=_buff_components(buff, components),
                          templates=templates, note=src.loc(buff, 20), confidence='配置', evidence=refs))
    return notes


def _codex_homepage(entries, report):
    profile = json.loads(CODEX_HOMEPAGE_PROFILE.read_bytes())
    if (str(report.get('client_source', {}).get('data_revision')) != str(profile['dataRevision'])
            or report.get('source_sha256', {}).get('ed.obb') != profile['edSha256']):
        return
    exclusions = {}
    for reason, ids in profile['exclusions'].items():
        for iid in ids:
            if iid in exclusions:
                raise ValueError(f'拾光首页模型重复排除 {iid}')
            exclusions[iid] = reason
    entry_ids = {item['id'] for item in entries}
    kept = Counter(item['category'] for item in entries if item['id'] not in exclusions)
    if (len(entry_ids) != len(entries) or len(entries) != profile['staticCount']
            or exclusions.keys() - entry_ids or kept != profile['homepageCounts']):
        raise ValueError('拾光首页模型与该版图鉴条目不符')
    for item in entries:
        if reason := exclusions.get(item['id']):
            item['homepageExclusion'] = reason


def _display_rank(item, key, rows, *, max_rank=3):
    if len(rows) != 1:
        return
    row = rows[0]
    rank = field(row, 15, 0)
    if type(rank) is int and 0 <= rank <= max_rank:
        item[key] = rank
        item[f'{key}Evidence'] = evidence(334, row, (0, 15), '配置')


def _recipe_base_stamina(recipes, src, metadata):
    report_path = src.root / 'client-report.json'
    if not recipes or not report_path.is_file():
        return
    report = json.loads(report_path.read_bytes())
    data_revision = report.get('client_source', {}).get('data_revision')
    # D1749617 is the revision whose UI and configuration field were cross-checked.
    if str(data_revision) != '1749617':
        return

    raw_recipes = src.by_id(125)
    for recipe in recipes:
        rid, product_id = recipe['id'], recipe['productId']
        if field(raw_recipes.get(rid), 4) != product_id:
            raise ValueError(f'菜谱 {rid} 与成品 {product_id} 的配置关联不符')
        rows = [row for row in metadata.get(product_id, []) if field(row, 8) is not None]
        if len(rows) != 1 or type(field(rows[0], 8)) is not int or field(rows[0], 8) <= 0:
            raise ValueError(f'成品 {product_id} 缺少唯一的正数基础力气配置')
        row = rows[0]
        recipe['baseStamina'] = dict(points=field(row, 8), dataRevision=int(data_revision),
                                     evidence=evidence(334, row, (0, 8), '配置'))


def _recipes(outputs, src, rewards):
    raw125, raw522 = src.by_id(125), src.by_id(522)
    items, tiers, names = src.by_id(327), src.by_id(124), src.by_id(127)
    buffs, components = src.by_id(73), src.by_id(75)
    outputs['cooking-notes.json'] = _cooking_notes(src, buffs, components)
    lookup = index(src.csv('lookup/菜谱获取与做法.csv'), '配方配置编号')
    choices = outputs.get('recipe-ingredients.json', {})
    choices['_status'] = {expr: '正常' if options else '未核实' for expr, options in choices.items()
                          if expr != '_status'}
    for obj in outputs.get('cooking.json', []):
        row = raw125.get(obj['id'])
        if row is None:
            continue
        obj.update(shareRecipeId=field(row, 3), rewardGroups=rewards[str(obj['id'])],
                   rewardGroupsText=lookup.get(str(obj['id']), {}).get('菜谱所在奖励组', ''),
                   clientEvidence=evidence(125, row, (1, 2, 3, 4, 6, 8, 18), '配置'))
        product = items.get(field(row, 4))
        tags = list(filter(None, text(product, 7).split(',')))
        meat_veg = {'荤素菜', '素菜', '荤菜'}
        tier = tiers.get(field(row, 2))
        refs = [evidence(125, row, (2, 4, 18), '配置' if product and tier else '未解')]
        if product:
            refs.append(evidence(327, product, (1, 6, 7, 8), '原文'))
        if tier:
            refs.append(evidence(124, tier, (0, 1), '原文'))
        obj.update(dishTags=[tag for tag in tags if tag not in meat_veg],
                   dishTagsMeatVeg=[tag for tag in tags if tag in meat_veg],
                   regionFlavor=text(product, 8), isMiracle='奇迹菜' in text(product, 6),
                   taste=text(row, 18), clientTier=field(row, 2), clientTierCn=src.loc(tier, 1),
                   effects=[], evidence=refs)
        base_name = src.loc(product, 1)
        variants = defaultdict(list)
        for slot, source, name in ((125, row, src.loc(row, 1)),
                                   (127, names.get(obj['id']), text(names.get(obj['id']), 1))):
            if name and base_name and name != base_name:
                variants[name].append(evidence(slot, source, (1,), '原文'))
        obj['nameVariants'] = [dict(name=name, evidence=refs) for name, refs in variants.items()]
        share_id = field(row, 3)
        if share_id:
            share = items.get(share_id)
            name = src.loc(share, 1)
            share_refs = [evidence(125, row, (3,), '关联' if name else '未解')]
            if share:
                share_refs.append(evidence(327, share, (1,), '原文' if name else '未解'))
            obj['shareRecipe'] = dict(id=share_id, name=name, evidence=share_refs)
        for n in (6, 8):
            raw_id = text(row, n) or field(row, n)
            if raw_id is None:
                continue
            buff_id = int(raw_id) if str(raw_id).isdecimal() else raw_id
            buff = buffs.get(buff_id)
            name = src.loc(buff, 1)
            desc = src.loc(buff, 19)
            parts = name.rsplit(' ', 1)
            effect_refs = [evidence(125, row, (n,), '关联' if buff else '未解')]
            if buff:
                effect_refs.append(evidence(73, buff, (0, 1, 16, 19), '原文' if name and desc else '未解'))
            obj['effects'].append(dict(buffId=buff_id, tier=parts[1] if len(parts) == 2 else None,
                                       slotField=str(n), name=name, desc=desc, evidence=effect_refs,
                                       components=_buff_components(buff, components)))
        exact = Counter()
        for r in obj.get('exact', []):
            exact[r['itemId']] += r['qty']
        slots, fixed = [], Counter()
        for condition in obj.get('conds', []):
            iid, qty = condition.get('itemId'), condition['qty']
            expr_field = 23 + (condition['slot'] - 1) * 5
            if iid is None and condition['cond'] and text(row, expr_field) == condition['cond']:
                resolved = choices.get(condition['cond'])
                condition['evidence'] = evidence(125, row, (expr_field,), '配置' if resolved else '未解')
            options = [iid] if iid is not None else [c['itemId'] for c in choices.get(condition['cond'], [])]
            slots.append((condition['slot'], qty, options))
            if iid is not None:
                fixed[iid] += qty
        exact_raw = raw522.get(obj.get('productId'))
        obj['exactConfig'] = dict(slotQuantitySum=sum(r[1] for r in slots) if exact_raw else None,
                                 listQuantitySum=sum(exact.values()) if exact_raw else None,
                                 missingFixedQuantity=dict(fixed-exact) if exact_raw else None,
                                 assignmentBySlot=matching_assignment(sorted(slots, key=lambda r: len(r[2])), exact.copy()) if exact_raw else None,
                                 raw522=exact_raw)
    evidence_keys = {'direct_detail_hint': ('sources/物品来源.csv', '物品ID'),
                     'shop_listing': ('sources/商店商品.csv', '物品ID'),
                     'tv_listing': ('sources/电视购物页面商品.csv', '物品ID'),
                     'reward_group_membership': ('sources/奖励组明细.csv', '物品ID'),
                     'container_reward_membership': ('relations/可开启道具与奖池物品.csv', '奖励物品ID'),
                     'ecology': ('relations/生物图鉴正式地区.csv', '物品编号'),
                     'seed_to_flower': ('ecology/seed-growth.csv', '关联花材编号'),
                     'crop_harvest': ('gardening/果株收获与变异.csv', '果实编号'),
                     'flower_harvest': ('gardening/花株与花材.csv', '花材编号')}
    grouped = {label: src.grouped_csv(name, key) for label, (name, key) in evidence_keys.items()}
    for iid, obj in outputs.get('materials.json', {}).items():
        obj['sourceEvidence'] = {label: rows[str(iid)] for label, rows in grouped.items() if rows[str(iid)]}
        obj['harvestRelations'] = obj['sourceEvidence'].get('flower_harvest', [])
    categories = src.grouped_csv('relations/成就分类本地化.csv', '成就编号')
    raw_categories = {field(r, 4): r for r in src.rows(355)}
    tiers = {(field(r, 0), field(r, 3)): r for r in src.rows(349)}
    for obj in outputs.get('achievements.json', []):
        obj.update(categoryEvidence=categories[str(obj['id'])], categoryKnown=obj['id'] in raw_categories)
        for tier in obj['tiers']:
            raw = tiers.get((obj['id'], tier['tier']))
            if raw:
                tier.update(rawRewardValue=field(raw, 6), evidence=dict(evidence(349, raw, (6,), '配置'), field=6))
