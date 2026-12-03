"""Group weather-limited creatures by their recorded encounter conditions."""
from collections import defaultdict


def weather_routes(creatures):
    fields = ('weather', 'season', 'habitat', 'time', 'region')
    by_condition = defaultdict(list)
    for creature in creatures:
        if creature['weather'] != '任意天气':
            conditions = tuple(creature[field] for field in fields)
            by_condition[conditions].append(creature['id'])

    groups = []
    for conditions, ids in sorted(by_condition.items()):
        creature_ids = sorted(ids)
        groups.append(dict(zip(fields, conditions), creatureIds=creature_ids,
                           derivedFrom=[f'creatures.json#id={i}' for i in creature_ids]))
    return {'groups': groups}
