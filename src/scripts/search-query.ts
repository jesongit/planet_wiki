import Pinyin from "tiny-pinyin";

const cachedInitials = new Map<string, string>();

function pinyinInitials(name: string, initialsByName: Map<string, string>) {
  let initials = initialsByName.get(name);
  if (initials === undefined) {
    initials = Pinyin.parse(name)
      .map(({ type, target }) => type === 2 ? target[0] : target)
      .join("")
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, "");
    initialsByName.set(name, initials);
  }
  return initials;
}

function prepareNameQuery(value: string, initialsByName: Map<string, string>) {
  const text = value.trim().toLowerCase();
  const initials = text.replace(/\s+/g, "");
  const byInitials = /^(?=.*[a-z])[a-z0-9]+$/.test(initials);
  return {
    text,
    matchesName: (name: string) => name.toLowerCase().includes(text),
    matchesInitials: (name: string) => byInitials && pinyinInitials(name, initialsByName).includes(initials),
  };
}

export function nameSearchQuery(value: string) {
  const { text, matchesName, matchesInitials } = prepareNameQuery(value, cachedInitials);
  return { text, matches: (name: string) => matchesName(name) || matchesInitials(name) };
}

export function searchQuery(value: string, initialsByName = cachedInitials) {
  const { text, matchesName, matchesInitials } = prepareNameQuery(value, initialsByName);
  const explicitId = /^(?:id\s*[:：]|[#＃])\s*/.exec(text);
  const id = explicitId ? text.slice(explicitId[0].length) : text;
  const numericId = /^\d+$/.test(id) ? id.replace(/^0+(?=\d)/, "") : undefined;
  const idOnly = Boolean(explicitId) || numericId !== undefined;

  function rank(name: string, extra = "", ids: string | number = "") {
    if (id && String(ids).toLowerCase().split(/\s+/).some((token) =>
      token === id || (numericId !== undefined && token.replace(/^0+(?=\d)/, "") === numericId),
    )) return 2;
    if (idOnly) return -1;
    if (matchesName(name)) return 1;
    if (extra.includes(text) || matchesInitials(name)) return 0;
    return -1;
  }

  return {
    text,
    rank,
    matches: (name: string, extra?: string, ids?: string | number) => rank(name, extra, ids) >= 0,
  };
}
