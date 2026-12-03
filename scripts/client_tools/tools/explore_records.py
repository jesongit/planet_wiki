"""Export build 1661945 NPC preference rows from the published offline tables."""

import argparse
import gzip
import json
import re
from pathlib import Path

PROJECT = Path(__file__).resolve().parents[1]
OUTPUT = PROJECT / "expansion/records/npc_item_preferences.jsonl"
LEVELS = {1: "喜爱", 2: "好感", 4: "反感"}


def rows(slot):
    with gzip.open(
        PROJECT / f"data/raw/ed-{slot}.jsonl.gz", "rt", encoding="utf-8"
    ) as source:
        yield from map(json.loads, source)


def source_ref(slot, row):
    return {"table": f"ed-{slot}", "row_index": row["i"], "row_offset": row["offset"]}


def named_rows(slot):
    result = {}
    for row in rows(slot):
        key = row["fields"]["0"]
        if key in result:
            raise ValueError(f"Duplicate ed-{slot} field 0: {key}")
        label = row.get("localization", {}).get("1", {})
        result[key] = {
            "id": key,
            "name_zh": label.get("zh"),
            "name_en": label.get("en"),
            "source": dict(
                source_ref(slot, row),
                id_field=0,
                name_field=1,
                localization_key=label.get("key"),
                localization_offset=label.get("offset"),
            ),
        }
    return result


def id_list(value):
    if value is None:
        return []
    if not re.fullmatch(r"[1-9][0-9]*(?:;[1-9][0-9]*)*;?", value):
        raise ValueError(f"Unexpected list syntax: {value!r}")
    return [int(x) for x in value.rstrip(";").split(";")]


def records():
    items, npcs = named_rows(327), named_rows(44)
    seen = set()
    for row in rows(439):
        f = row["fields"]
        strings = {**row.get("textCandidates", {}), **row.get("text", {})}
        npc_id, level = f["0"], f["1"]
        key = (npc_id, level)
        if key in seen or LEVELS[level] != strings["2"]:
            raise ValueError(f"Unexpected preference row {key}")
        seen.add(key)
        for field in ("3", "4"):
            if (field in f) != (field in strings):
                raise ValueError(f"Undecoded list in {key}, field {field}")
        item_list, other_list = strings.get("3"), strings.get("4")
        members = [items[i] for i in id_list(item_list)]
        if not npcs[npc_id]["name_zh"] or any(not i["name_zh"] for i in members):
            raise ValueError(f"Missing name in {key}")
        yield {
            "id": f"npc-preference:{npc_id}:{level}",
            "npc": npcs[npc_id],
            "level_code": level,
            "level_label_zh": strings["2"],
            "items": members,
            "item_ids_raw": item_list,
            "field4_raw": other_list,
            "unresolved_field4_ids": id_list(other_list),
            "source": dict(
                source_ref(439, row),
                npc_field=0,
                level_field=1,
                label_field=2,
                item_list_field=3,
                unresolved_list_field=4,
            ),
        }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--check",
        action="store_true",
        help="Compare existing JSONL against a fresh export",
    )
    global PROJECT, OUTPUT
    parser.add_argument(
        "--dataset", type=Path, default=PROJECT, help="Root containing data/raw/"
    )
    parser.add_argument(
        "--output",
        type=Path,
        default=OUTPUT,
        help="Output JSONL or existing file for --check",
    )
    args = parser.parse_args()
    PROJECT, OUTPUT = args.dataset, args.output
    result = sorted(records(), key=lambda r: (r["npc"]["id"], r["level_code"]))
    data = "".join(
        json.dumps(r, ensure_ascii=False, separators=(",", ":")) + "\n" for r in result
    ).encode("utf-8")
    if args.check:
        if OUTPUT.read_bytes() != data:
            parser.exit(1, "Stored JSONL differs from raw tables\n")
    else:
        OUTPUT.parent.mkdir(parents=True, exist_ok=True)
        OUTPUT.write_bytes(data)
    print(
        f"{len(result)} preference rows, {sum(len(r['items']) for r in result)} explicit item links"
    )


if __name__ == "__main__":
    main()
