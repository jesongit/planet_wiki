import Pinyin from "tiny-pinyin";

const initialsByName = new Map<string, string>();

function pinyinInitials(name: string) {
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

export function searchQuery(value: string) {
  const text = value.trim().toLowerCase();
  const initials = text.replace(/\s+/g, "");
  const byInitials = /^(?=.*[a-z])[a-z0-9]+$/.test(initials);
  return {
    text,
    matches(name: string, extra = "", ids: string | number = "") {
      return String(ids).toLowerCase().includes(text)
        || name.toLowerCase().includes(text)
        || extra.includes(text)
        || (byInitials && pinyinInitials(name).includes(initials));
    },
  };
}
