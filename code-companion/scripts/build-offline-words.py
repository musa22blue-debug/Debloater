#!/usr/bin/env python3
"""Build the offline word bank for Refine Local 3.

Sources:
  * Wordset meanings, built on Princeton WordNet and edited by volunteers:
    https://github.com/wordset/wordset-dictionary (CC BY-SA 4.0)
  * The 10,000 most common English words, from the Google Trillion Word Corpus:
    https://github.com/first20hours/google-10000-english

The script keeps the most common words, up to three clear senses for each, and
writes two files: js/data/offline-common.js (small recognition list, loaded at
startup) and js/data/offline-words.js (the 1 MB definitions, loaded only when
Refine AI opens). Nothing here runs in the app; the generated modules are data.
"""
from __future__ import annotations

import csv
import io
import json
import math
import re
import sys
import tempfile
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "js" / "data" / "offline-words.js"
COMMON_OUT = ROOT / "js" / "data" / "offline-common.js"
COMMON_URL = "https://raw.githubusercontent.com/first20hours/google-10000-english/master/google-10000-english-no-swears.txt"
WORDSET_URL = "https://datahub.io/core/wordset/_r/-/data/meanings.csv"
FREQUENCY_URL = "https://norvig.com/ngrams/count_1w.txt"
MAX_WORDS = 4000
MAX_SENSES = 3
# Useful words below the top of the frequency list. Wordset usually has them.
EXTRA_WORDS = """
volcano glacier desert ocean mountain river island forest castle museum guitar piano
football basketball cricket recipe pizza coffee tea milk bread apple banana potato
tomato carrot chicken rice soup cake chocolate winter summer spring autumn cloud
rain snow storm thunder lightning rainbow planet star galaxy moon sun comet
dinosaur elephant tiger lion monkey dolphin whale shark eagle butterfly spider honey
pyramid bridge train airplane bicycle doctor nurse teacher student farmer chef
police soldier lawyer engineer scientist artist musician actor singer dancer writer
poet novel poem song movie theatre festival holiday birthday wedding
pint obfuscate duplicate quokka
""".split()
# A few words that the Wordset data does not carry, or that need a plain sense.
CURATED = {
    "quokka": [{"p": "noun", "d": "a small, friendly marsupial from Western Australia, often called the happiest animal"}],
    "volcano": [{"p": "noun", "d": "a mountain or opening in the ground that can send out hot rock, ash and gas"}],
    "pint": [{"p": "noun", "d": "a unit of liquid measure, about 0.47 litres in the United States and 0.57 litres in Britain"}],
    "computer": [{"p": "noun", "d": "an electronic machine that stores and works on data by following instructions"}],
    "grade": [{"p": "noun", "d": "a mark or score that shows how well a piece of work was done"}],
}
FREQUENCY_LIMIT = 60000
ALLOWED_POS = {"noun", "verb", "adjective", "adverb"}
# Articles, pronouns, prepositions, conjunctions and auxiliaries do not need a
# dictionary answer. Keep useful short nouns such as "day", "water" and "time".
FUNCTION_WORDS = set("""
a an the and or but if then than so because as of to in on at by for from with
without into onto over under about above below between through during before after
i you he she it we they me him her us them my your his its our their mine yours
this that these those who whom whose which what when where why how
is are was were be been being am do does did have has had can could may might must
shall should will would not no nor yes all any both each few more most other some
such only own same very just too also there here
""".split())


def download(url: str) -> bytes:
    request = urllib.request.Request(url, headers={"User-Agent": "Code Companion offline words builder"})
    with urllib.request.urlopen(request, timeout=120) as response:
        return response.read()


def cached(url: str, name: str) -> bytes:
    path = Path(tempfile.gettempdir()) / name
    if path.exists() and path.stat().st_size > 1000:
        return path.read_bytes()
    data = download(url)
    path.write_bytes(data)
    return data


def clean(text: str) -> str:
    value = re.sub(r"\s+", " ", str(text or "")).strip()
    value = value.replace("``", '"').replace("''", '"')
    return value


def short(text: str, limit: int) -> str:
    value = clean(text)
    if len(value) <= limit:
        return value
    cut = value[: limit - 1].rsplit(" ", 1)[0]
    return f"{cut}…"


def sense_score(definition: str, ranks: dict[str, int]) -> float:
    """Prefer the sense built from the most common English words."""
    words = re.findall(r"[a-z']+", definition.lower())
    if not words:
        return 99.0
    values = [math.log10(ranks.get(word, FREQUENCY_LIMIT) + 10) for word in words]
    return sum(values) / len(values)


def main() -> int:
    common_bytes = cached(COMMON_URL, "google-10000-english-no-swears.txt")
    words = [line.strip().lower() for line in common_bytes.decode("utf-8").splitlines() if re.fullmatch(r"[a-z]{2,}", line.strip())]
    common = list(dict.fromkeys(words))[:10000]
    extras = [word for word in EXTRA_WORDS if re.fullmatch(r"[a-z]{2,}", word)]
    common = common + [word for word in extras if word not in common]
    wanted = [word for word in common if word not in FUNCTION_WORDS]
    common_set = set(common)
    extra_set = set(extras)

    frequency_bytes = cached(FREQUENCY_URL, "count_1w.txt")
    ranks: dict[str, int] = {}
    for index, line in enumerate(frequency_bytes.decode("utf-8").splitlines()[:FREQUENCY_LIMIT], start=1):
        word = line.split("\t", 1)[0].strip().lower()
        if word and word not in ranks:
            ranks[word] = index
    for word in extras:
        ranks.setdefault(word, FREQUENCY_LIMIT)

    meanings: dict[str, list[dict[str, str]]] = {}
    data = cached(WORDSET_URL, "wordset-meanings.csv")
    for row in csv.DictReader(io.StringIO(data.decode("utf-8"))):
        word = clean(row.get("word", "")).lower()
        if word not in common_set:
            continue
        pos = clean(row.get("part_of_speech", "")).lower()
        definition = clean(row.get("definition", ""))
        if pos not in ALLOWED_POS or not (16 <= len(definition) <= 260):
            continue
        meanings.setdefault(word, []).append({
            "order": int(row.get("meaning_order") or 0),
            "pos": pos,
            "definition": definition,
            "example": short(row.get("example", ""), 140),
        })

    entries: dict[str, list[dict[str, str]]] = {}
    # Put the curated extras first, so a 4,000-word cap cannot drop them.
    order = extras + [word for word in wanted if word not in extra_set]
    for word in order:
        rows = sorted(meanings.get(word, []), key=lambda item: (sense_score(item["definition"], ranks), item["order"]))
        senses: list[dict[str, str]] = []
        seen: set[str] = set()
        for row in rows:
            key = row["definition"].lower()
            if key in seen:
                continue
            seen.add(key)
            sense = {"p": row["pos"], "d": short(row["definition"], 220)}
            if row["example"]:
                sense["e"] = short(row["example"], 140)
            senses.append(sense)
            if len(senses) >= MAX_SENSES:
                break
        # A few plain, modern senses come first: Wordset can put an odd or
        # technical sense at the top ("computer" as a person who calculates).
        merged = [dict(sense) for sense in CURATED.get(word, [])]
        for sense in senses:
            if len(merged) >= MAX_SENSES:
                break
            if not any(existing["d"].lower() == sense["d"].lower() for existing in merged):
                merged.append(sense)
        if merged:
            entries[word] = merged[:MAX_SENSES]
        if len(entries) >= MAX_WORDS:
            break

    payload = json.dumps(entries, ensure_ascii=False, indent=0, separators=(",", ":"))
    common_payload = " ".join(common)
    out = f"""// Offline general English for Refine Local 3. Generated by
// scripts/build-offline-words.py. Do not edit by hand.
//
// Definitions: Wordset (https://github.com/wordset/wordset-dictionary),
// built on Princeton WordNet and edited by volunteers, CC BY-SA 4.0
// (https://creativecommons.org/licenses/by-sa/4.0/).
// Changes: definitions are shortened, senses are reordered by word frequency,
// and a few plain senses are added.
// Word frequency list: Google Trillion Word Corpus via
// https://github.com/first20hours/google-10000-english; see its LICENSE.md.
//
// This file is data, not a lesson. It is loaded only when Refine AI opens.
// Course answers always win first; these entries are shown only when no course
// passage matches, and are labelled "General English, offline".

export const OFFLINE_WORDS = Object.freeze({payload});

export const OFFLINE_WORD_COUNT = Object.keys(OFFLINE_WORDS).length;
"""
    OUT.write_text(out, encoding="utf-8", newline="\n")
    common_out = f"""// Common English word recognition for Refine Local 3. Generated by
// scripts/build-offline-words.py. Do not edit by hand.
//
// This small list loads at startup so the typo and unknown-word guards work
// before the 4,000-definition word bank loads on Refine AI open. Source: the
// Google Trillion Word Corpus via first20hours/google-10000-english; see its
// LICENSE.md. Additional common nouns come from the curated extra list.

export const OFFLINE_COMMON = Object.freeze("{common_payload}".split(" "));
"""
    COMMON_OUT.write_text(common_out, encoding="utf-8", newline="\n")
    print(f"wrote {OUT} · {len(entries)} words · {OUT.stat().st_size:,} bytes")
    print(f"wrote {COMMON_OUT} · {len(common)} words · {COMMON_OUT.stat().st_size:,} bytes")
    return 0


if __name__ == "__main__":
    sys.exit(main())
