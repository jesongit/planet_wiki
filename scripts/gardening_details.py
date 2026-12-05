"""Project horticulture configuration and quoted client text with source pointers."""
from collections import defaultdict
import json
from pathlib import Path

from client_data import evidence, field, text


def _row(slot, raw):
    fields = raw['fields']
    return dict(id=field(raw, 0), fields=fields, confidence='配置',
                evidence=[evidence(slot, raw, map(int, fields), '配置')])


def _crop_rows(crops, src):
    conditions = []
    for raw in src.rows(142):
        row = _row(142, raw)
        row['enums'] = {str(n): text(raw, n) for n in (1, 2, 3, 4, 13) if text(raw, n)}
        row['scores'] = {k: v if v < 2**31 else v - 2**32 for k, v in raw['fields'].items()
                         if 5 <= int(k) <= 12}
        conditions.append(row)
    unnamed = [_row(145, raw) for raw in src.rows(145)]
    for slot, key, seed_field in ((141, 'yieldTiers', 1), (143, 'pestTiers', 0), (152, 'qualityTiers', 1)):
        groups = defaultdict(list)
        for raw in src.rows(slot):
            row = _row(slot, raw)
            if slot == 141:
                row.update(tier=field(raw, 2), values=raw['yieldVector'])
            elif slot == 143:
                row['values'] = text(raw, 1)
            else:
                row.update(tier=field(raw, 2), values=[field(raw, n) for n in range(3, 8)])
            groups[field(raw, seed_field)].append(row)
        for crop in crops:
            crop[key] = groups[crop['seedId']]
    # Neither source table contains a seed key. These rows have global scope.
    for crop in crops:
        crop.update(conditionRows=conditions, unnamedRows=unnamed)


def _codex_growth(crops, src):
    report_path = src.root / 'client-report.json'
    if not crops or not report_path.is_file():
        return
    report = json.loads(report_path.read_bytes())
    revision = report.get('client_source', {}).get('data_revision')
    if str(revision) != '1749617':
        return

    raw_crops = src.by_id(147)
    for crop in crops:
        row = raw_crops.get(crop['seedId'])
        rounds = field(row, 5)
        if type(rounds) is not int or rounds <= 0:
            continue
        vectors = ((6, 'nonFirstRoundSeedlingIds'), (4, 'stageSeedlingIds'))
        for number, key in vectors:
            if field(row, number) is None:
                continue
            stages = row.get(key)
            if not isinstance(stages, list):
                # Older raw exports retain only the pointer word, not the vector.
                break
            if stages:
                crop['codexGrowth'] = dict(maturityDays=len(stages), harvestRounds=rounds,
                                           dataRevision=int(revision), evidence=evidence(147, row, (0, 5, number), '配置'))
                break


def _quote(language, key, confidence='原文'):
    row = language[key]
    return dict(key=key, text=row['zh-Hans'], path='data_src/library/ed.jsonl.gz',
                package='ed.obb', slot=1, row=row['index'], offset=row['row_offset'],
                field=1, confidence=confidence)


def _fertilizers(src, language, guides):
    scores = {text(r, 4): r for r in src.rows(142)}
    items = src.by_id(327)
    descriptions = {field(r, 0): r for r in src.rows(334) if src.loc(r, 27)}
    result = []
    for raw in src.rows(232):
        iid = field(raw, 0)
        score = scores['PLANT_FERTILIZED_' + text(raw, 1)]
        score_field, = (n for n in (5, 6) if field(score, n) is not None)
        desc = descriptions[iid]
        conflicts = []
        for a, b in ((3660953469, 1862918956), (field(guides[113], 12), field(guides[305], 12))):
            conflicts.append(dict(a=_quote(language, a, '冲突'), b=_quote(language, b, '冲突'),
                                  confidence='冲突'))
        conflicts[1].update(evidence=[evidence(725, guides[i], (1, 12), '冲突') for i in (113, 305)])
        result.append(dict(itemId=iid, name=src.loc(items[iid], 1), desc=src.loc(desc, 27),
                           scoreRow=field(score, 0), scoreValue=field(score, score_field),
                           slot232F2=field(raw, 2), conflicts=conflicts,
                           evidence=[evidence(327, items[iid], (1,), '原文'), evidence(334, desc, (27,), '原文'),
                                     evidence(232, raw, (0, 1, 2), '配置'),
                                     evidence(142, score, (0, 4, score_field), '配置')]))
    return result


def apply(outputs, src, data_src_dir):
    items = src.by_id(327)
    for obj in outputs.get('furniture.json', {}).get('items', []):
        if obj.get('nameFromCard'):
            obj['clientEvidence']['nameFromCard'] = evidence(327, items[obj['cardId']], (1,), '原文')

    garden = outputs.get('gardening.json')
    if garden is None:
        return
    guides = {field(r, 1): r for r in src.rows(725) if field(r, 1) in (113, 305)}
    harvest_keys = {50146: 3011631962, 50148: 3293829209}
    task_key = 2648741768
    language = src.load_language({3660953469, 1862918956, task_key, *harvest_keys.values(),
                                  *(field(r, 12) for r in guides.values())})
    garden['fertilizers'] = _fertilizers(src, language, guides)
    crops = garden.get('crops', [])
    _crop_rows(crops, src)
    _codex_growth(crops, src)

    watering = dict(evidence=[], confidence='配置', note='非随机抽取分母')
    for slot, key in ((246, 'visitors'), (247, 'neighbors')):
        rows = sorted(src.rows(slot), key=lambda r: field(r, 0))
        watering[key] = [field(r, 1) for r in rows]
        watering['evidence'].extend(evidence(slot, r, (0, 1), '配置') for r in rows)
    watering['visitorDisplayDenominator'] = len(watering['visitors'])
    garden['wateringTiers'] = watering

    tags = {iid: tag for tag in src.jsonl(Path(data_src_dir) / 'gardening/hybrid-flower-tag.jsonl')
            for iid in tag['members']}
    plants = src.by_id(245)
    for flower in garden.get('flowers', []):
        iid = flower['plantId']
        if iid in tags and iid in plants:
            flower.update(hybridTag=tags[iid]['tag'], hybridTagEvidence=[
                tags[iid]['evidence'], evidence(245, plants[iid], (0,), '关联')])
        for name, key in (('harvestNote', harvest_keys.get(iid)), ('taskNote', task_key if iid == 50148 else None)):
            if key in language:
                quote = _quote(language, key)
                flower[name] = quote['text']
                flower[name + 'Evidence'] = [quote]

    for record in garden.get('sourceTexts', []):
        if '%s' in record['text']:
            record['template'] = True
