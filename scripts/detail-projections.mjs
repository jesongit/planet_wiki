// 版本化详情和列表共用这些字段。只裁剪客户端证据和未展示的配置，保留原顺序与缺省值。
function pick(row, keys) {
  if (row == null) return row;
  return Object.fromEntries(keys.filter(key => Object.hasOwn(row, key)).map(key => [key, row[key]]));
}

export function compactCreatures(rows) {
  return rows.map(row => ({
    ...pick(row, [
      'id', 'name', 'en', 'cat', 'icon', 'iconBig', 'desc', 'region', 'habitat', 'time', 'weather', 'season',
      'method', 'source', 'gallery', 'galleryReferencedItemId', 'exhibitionSource', 'exhibitionText',
      'exhibitionReused', 'relatedExhibitionId', 'inHomepageCodex', 'codexFacts', 'fishPrice', 'hasUses', 'hasAppraisal',
    ]),
    creatureDisplayNumber: pick(row.creatureDisplayNumber, ['number', 'dataRevision']),
    codexSizeRange: pick(row.codexSizeRange, ['minCm', 'maxCm', 'dataRevision']),
    codexHabitat: pick(row.codexHabitat, ['zh', 'configCandidate', 'dataRevision']),
    codexStarScores: pick(row.codexStarScores, ['totals', 'rank', 'dataRevision']),
    codex: row.codex && {
      description: pick(row.codex.description, ['zh']),
      scientific_name_text: pick(row.codex.scientific_name_text, ['zh']),
      itemDescription: row.codex.itemDescription,
    },
  }));
}

const textOnly = entry => ({ text: entry.text });
const gift = entry => pick(entry, ['id', 'name', 'icon', 'href']);

export function compactNeighbors(rows) {
  return rows.map(row => ({
    ...pick(row, [
      'npcId', 'name', 'en', 'avatar', 'encounterArea', 'encounterIsland', 'quotes', 'affinity',
      'decorImage', 'stories', 'storyImages', 'giftSource', 'letterCount',
    ]),
    letters: row.letters?.map(letter => pick(letter, ['id', 'title', 'body'])),
    birthday: pick(row.birthday, ['month', 'day']),
    prefs: { like: row.prefs.like.map(gift), dislike: row.prefs.dislike.map(gift) },
    rewards: row.rewards.map(reward => pick(reward, ['itemId', 'itemName', 'kind', 'sourceText', 'icon', 'href'])),
    decor: row.decor.map(order => ({
      ...pick(order, ['id', 'title', 'diff', 'request', 'hint']),
      reqs: order.reqs?.map(textOnly),
    })),
    specialAbilities: row.specialAbilities?.map(textOnly),
    foodCropComments: row.foodCropComments?.map(textOnly),
    hasGiftPreference: row.hasGiftPreference ?? Boolean(row.clientDetails?.gift_preference?.length),
  }));
}
