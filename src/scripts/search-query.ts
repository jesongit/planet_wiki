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

export function searchQuery(value: string, initialsByName = cachedInitials) {
  const text = value.trim().toLowerCase();
  const explicitId = /^(?:id\s*[:：]|[#＃])\s*/.exec(text);
  const id = explicitId ? text.slice(explicitId[0].length) : text;
  const numericId = /^\d+$/.test(id) ? id.replace(/^0+(?=\d)/, "") : undefined;
  const idOnly = Boolean(explicitId) || numericId !== undefined;
  const initials = text.replace(/\s+/g, "");
  const byInitials = /^(?=.*[a-z])[a-z0-9]+$/.test(initials);

  function rank(name: string, extra = "", ids: string | number = "") {
    if (id && String(ids).toLowerCase().split(/\s+/).some((token) =>
      token === id || (numericId !== undefined && token.replace(/^0+(?=\d)/, "") === numericId),
    )) return 2;
    if (idOnly) return -1;
    if (name.toLowerCase().includes(text)) return 1;
    if (extra.includes(text) || (byInitials && pinyinInitials(name, initialsByName).includes(initials))) return 0;
    return -1;
  }

  return {
    text,
    rank,
    matches: (name: string, extra?: string, ids?: string | number) => rank(name, extra, ids) >= 0,
  };
}
