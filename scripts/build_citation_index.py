#!/usr/bin/env python3
"""
Builds and populates the pre-indexed `VerseCitations` table inside
`database/prabhupada_corpus.db` so any verse can instantaneously list every
purport, translation, and chapter across all 48 volumes that quotes or cites it.

Re-runnable and idempotent: drops and rebuilds `VerseCitations` cleanly.
"""

from __future__ import annotations

import re
import sqlite3
from pathlib import Path

DB_PATH = Path(__file__).resolve().parent.parent / "database" / "prabhupada_corpus.db"

# Keep in sync with frontend/src/components/reader/citations.ts
BOOK_NAMES = "|".join([
    r"CC\.?\s+(?:Ādi|Adi|Madhya|Antya)(?:-l[iī]l[aā])?,?",
    r"CC\.?,?",
    r"Caitanya-carit[aā]m[rṛ]ta,?\s*[(\[]?\s*(?:Ādi|Adi|Madhya|Antya)(?:-l[iī]l[aā])?,?",
    r"Bhagavad(?:\s*-|\s+-\s*)g[iī]t[aā](?:\s+As\s+It\s+Is)?,?",
    r"Bg\.?,?",
    r"Śrīmad\s*-\s*Bhāgavatam,?",
    r"Srimad\s*-\s*Bhagavatam,?",
    r"Śrīmad\s+Bhāgavatam,?",
    r"Srimad\s+Bhagavatam,?",
    r"Bhāgavatam,?",
    r"SB\.?,?",
    r"ŚB\.?,?",
    r"(?:Śrī\s+|Sri\s+)?[ĪI][śs]opani[ṣs]ad,?",
    r"[ĪI][śs]o\.?,?",
    r"(?:The\s+)?Nectar\s+of\s+Instruction,?",
    r"NOI\.?,?",
    r"Brs\.?,?",
    r"Bhakti-ras[aā]m[rṛ]ta-sindhu,?",
    r"(?:The\s+)?Nectar\s+of\s+Devotion,?",
    r"NOD\.?,?",
    r"N[aā]rada-bhakti-s[ūu]tra,?",
    r"NBS\.?,?",
    r"Teachings\s+of\s+Lord\s+Caitanya,?",
    r"TLC\.?,?",
    r"(?:Śrī\s+|Sri\s+)?Brahma-sa[mṁ]hit[aā],?",
    r"Bs\.?,?",
    r"SPS\.?,?",
    r"(?:Śrīla|Srila)\s+Prabhup[aā]da\s+[ŚS]lokas,?",
    r"Kṛṣṇa,?\s+the\s+Supreme\s+Personality\s+of\s+Godhead,?",
    r"K[ṛr][ṣs][ṇn]a\s+Book,?",
    r"Krishna\s+Book,?",
    r"KB\.?,?",
    r"B[ṛr]had\s*-\s*bh[aā]gavat[aā]m[ṛr]ta,?",
    r"B[ṛr]had\s+bh[aā]gavat[aā]m[ṛr]ta,?",
    r"BB\.?,?",
    r"(?:Śrīla\s+|Srila\s+)?Prabhup[aā]da\s*-\s*l[iī]l[aā]m[ṛr]ta,?",
    r"(?:Śrīla\s+|Srila\s+)?Prabhup[aā]da\s+l[iī]l[aā]m[ṛr]ta,?",
    r"SPL\.?,?",
    r"Teachings\s+of\s+Lord\s+Kapila(?:\s*,\s*the\s+Son\s+of\s+Devah[ūu]ti)?,?",
    r"TLK\.?,?",
    r"Teachings\s+of\s+Queen\s+Kunt[iī],?",
    r"TQK\.?,?",
    r"Mukunda\s*-\s*m[aā]l[aā](?:\s*-\s*stotra)?,?",
    r"Mukunda\s+m[aā]l[aā](?:\s+stotra)?,?",
    r"MM\.?,?",
])

CITATION_RE = re.compile(
    rf"(?<![^\W\d_])(?:@)?({BOOK_NAMES})\s*[(\[]?\s*"
    r"(?:(Invocation|Introduction)|(?:Chapter\s+|Ch\.?\s+|Mantra\s+|Text\s+|Verse\s+|S[ūu]tra\s+)?(\d+)"
    r"(?:\s*[.:]\s*(\d+))?(?:\s*[.:]\s*(\d+))?(?:\s*[-–]\s*(\d+))?)\s*[)\]]?",
    re.IGNORECASE,
)

# Captures secondary chained citations inside the same reference group, e.g.
# "Bṛhad-bhāgavatāmṛta (1.3.45 and 2.3.139)" or "Bg. 2.13, 2.20"
CHAINED_NUM_RE = re.compile(
    r"^(?:\s*(?:,|;|and)\s*)(\d+)\s*[.:]\s*(\d+)(?:\s*[.:]\s*(\d+))?(?:\s*[-–]\s*(\d+))?",
    re.IGNORECASE,
)

BARE_BRACKET_REF_RE = re.compile(
    r"([(\[])\s*(\d+)\.(\d+)(?:\.(\d+))?(?:[-–](\d+))?\s*([)\]])"
)

GITA_CONTEXT_RE = re.compile(r"bhagavad\s*-\s*g[iī]t[aā]|\bg[iī]t[aā]\b|\bbg\b", re.IGNORECASE)


def build_key(book_key: str, chapter_path: str, verse_suffix: str | None = None) -> str:
    prefix = "ĀDI" if book_key == "DI" else book_key
    if verse_suffix:
        return f"{prefix}-{chapter_path}-{verse_suffix}"
    return f"{prefix}-{chapter_path}"


def expand_target_keys(
    book_key: str,
    chapter_path: str,
    start_str: str,
    end_str: str | None,
) -> list[str]:
    if not end_str:
        return [build_key(book_key, chapter_path, start_str)]
    try:
        s_num = int(start_str)
        e_num = int(end_str)
    except ValueError:
        return [build_key(book_key, chapter_path, start_str)]
    if e_num >= s_num and (e_num - s_num) <= 25:
        keys = [build_key(book_key, chapter_path, f"{start_str}-{end_str}")]
        for v in range(s_num, e_num + 1):
            keys.append(build_key(book_key, chapter_path, str(v)))
        return keys
    return [build_key(book_key, chapter_path, start_str)]


def resolve_tokens(
    book_token: str,
    special_word: str | None,
    n1: str | None,
    n2: str | None,
    n3: str | None,
    n4: str | None,
) -> tuple[str, list[str]] | None:
    """Returns (canonical_book_family, candidate_record_keys) or None."""
    bt = re.sub(r"\s+", " ", book_token.strip().lower().rstrip(","))

    if bt.startswith(("iso", "īśo")) or "isopanisad" in bt or "īśopaniṣad" in bt:
        if special_word:
            up = special_word.upper()
            return ("ISO", [f"ISO-(NONE)-{up}"])
        if not n1:
            return None
        if n4:
            try:
                s, e = int(n1), int(n4)
                if e >= s and e - s <= 18:
                    return ("ISO", [f"ISO-(NONE)-MANTRA-{v}" for v in range(s, e + 1)])
            except ValueError:
                pass
        return ("ISO", [f"ISO-(NONE)-MANTRA-{n1}"])

    if not n1:
        return None

    if bt.startswith("cc") or "caitanya-carit" in bt:
        if "madhya" in bt:
            bk = "MADHYA"
        elif "antya" in bt:
            bk = "ANTYA"
        elif "adi" in bt or "ādi" in bt:
            bk = "DI"
        else:
            bk = "MADHYA"
        if not n2:
            return None
        return (bk, expand_target_keys(bk, n1, n2, n4))

    if bt.startswith("bg") or "bhagavad" in bt:
        if not n2:
            return None
        return ("BG", expand_target_keys("BG", n1, n2, n4))

    if bt.startswith(("sb", "śb")) or "bhāgavatam" in bt or "bhagavatam" in bt:
        if "bṛhad" in bt or "brhad" in bt:
            pass
        else:
            if not n2 or not n3:
                return None
            return ("SB", expand_target_keys("SB", f"{n1}.{n2}", n3, n4))

    if "bṛhad" in bt or "brhad" in bt or bt.startswith("bb"):
        if not n2 or not n3:
            return None
        return ("BB", expand_target_keys("BB", f"{n1}.{n2}", n3, n4))

    if bt.startswith("bs") or "brahma-sa" in bt:
        if not n2:
            return None
        return ("BS", expand_target_keys("BS", n1, n2, n4))

    if bt.startswith("sps") or "prabhupada slokas" in bt or "prabhupāda ślokas" in bt:
        if not n2:
            return None
        return ("SPS", [f"SPS-{n1}.{n2}"])

    if bt.startswith("noi") or "nectar of instruction" in bt:
        if n4:
            try:
                s, e = int(n1), int(n4)
                if e >= s and e - s <= 11:
                    return ("NOI", [f"NOI-(NONE)-VERSE-{v}" for v in range(s, e + 1)])
            except ValueError:
                pass
        return ("NOI", [f"NOI-(NONE)-VERSE-{n1}"])

    if bt.startswith(("nod", "brs")) or "nectar of devotion" in bt or "bhakti-ras" in bt:
        ch = n2 if n2 else n1
        return ("NOD", [f"NOD-{ch}"])

    if bt.startswith("nbs") or "narada-bhakti" in bt or "nārada-bhakti" in bt:
        try:
            sutra_num = int(n1)
        except ValueError:
            return None
        if sutra_num <= 14:
            ch = "1"
        elif sutra_num <= 24:
            ch = "2"
        elif sutra_num <= 50:
            ch = "3"
        elif sutra_num <= 73:
            ch = "4"
        else:
            ch = "5"
        return ("NBS", [f"NBS-{ch}"])

    if bt.startswith("tlc") or "teachings of lord caitanya" in bt:
        return ("TLC", [f"TLC-{n1}"])

    if bt.startswith("kb") or "kṛṣṇa book" in bt or "krishna book" in bt or "supreme personality of godhead" in bt:
        return ("KB", [f"KB-{n1}"])

    if bt.startswith("spl") or "prabhupāda-līlāmṛta" in bt or "prabhupada-lilamrta" in bt or "prabhupada lilamrta" in bt or "prabhupāda līlāmṛta" in bt:
        return ("SPL", [f"SPL-{n1}"])

    if bt.startswith("tlk") or "teachings of lord kapila" in bt:
        return ("TLK", [f"TLK-{n1}"])

    if bt.startswith("tqk") or "teachings of queen kunt" in bt:
        return ("TQK", [f"TQK-{n1}"])

    if bt.startswith("mm") or "mukunda" in bt:
        if n4:
            try:
                s, e = int(n1), int(n4)
                if e >= s and e - s <= 20:
                    return ("MM", [f"MM-(NONE)-{n1}-{n4}"] + [f"MM-(NONE)-{v}" for v in range(s, e + 1)])
            except ValueError:
                pass
        return ("MM", [f"MM-(NONE)-{n1}"])

    return None


def make_snippet(text: str, start: int, end: int) -> str:
    # Collapse whitespace locally around match for clean single-line snippet
    left_raw = max(0, start - 95)
    right_raw = min(len(text), end + 115)
    chunk = text[left_raw:right_raw]

    if left_raw > 0:
        sp = chunk.find(" ")
        if 0 <= sp < 25:
            chunk = chunk[sp + 1 :]
        chunk = "…" + chunk
    if right_raw < len(text):
        sp = chunk.rfind(" ")
        if sp > len(chunk) - 25:
            chunk = chunk[:sp]
        chunk = chunk + "…"

    return re.sub(r"\s+", " ", chunk).strip()


def main() -> None:
    conn = sqlite3.connect(str(DB_PATH))
    cur = conn.cursor()

    # Load all existing RecordKeys + combined-range mapping (e.g. BG-12-6 -> BG-12-6-7)
    all_keys: set[str] = set()
    range_map: dict[str, str] = {}
    range_re = re.compile(r"^(.+?)-(\d+)[A-Za-z]?-(\d+)[A-Za-z]?$")
    for (rk,) in cur.execute("SELECT RecordKey FROM Records").fetchall():
        all_keys.add(rk)
        m = range_re.match(rk)
        if m:
            prefix, s_str, e_str = m.group(1), m.group(2), m.group(3)
            # Exclude prefix ending in -(NONE) where range might be MM-(NONE)-1-2 -> MM-(NONE)-1 etc.
            s_val, e_val = int(s_str), int(e_str)
            if e_val > s_val and (e_val - s_val) <= 25:
                for v in range(s_val, e_val + 1):
                    range_map.setdefault(f"{prefix}-{v}", rk)

    def canonicalize(candidate: str) -> str | None:
        if candidate in all_keys:
            return candidate
        return range_map.get(candidate)

    book_orders = {
        bk: order
        for bk, order in cur.execute("SELECT BookKey, CanonicalOrder FROM Books").fetchall()
    }

    rows = cur.execute(
        "SELECT RecordKey, BookKey, Sequence, Reference, Title, Translation, Purports FROM Records"
    ).fetchall()

    # Deduplicated edges keyed by (TargetRecordKey, SourceRecordKey)
    edges: dict[tuple[str, str], tuple[str, str | None, str | None, str, str, str, int, int, int]] = {}

    def record_edge(
        target_rk: str,
        source_rk: str,
        source_bk: str,
        source_ref: str | None,
        source_title: str | None,
        field: str,
        raw_cit: str,
        snippet: str,
        order: int,
        seq: int,
    ) -> None:
        if target_rk == source_rk:
            return
        key = (target_rk, source_rk)
        if key in edges:
            prev = edges[key]
            edges[key] = (
                prev[0], prev[1], prev[2], prev[3], prev[4], prev[5],
                prev[6], prev[7], prev[8] + 1
            )
        else:
            edges[key] = (
                source_bk, source_ref, source_title, field, raw_cit, snippet,
                order, seq, 1
            )

    for source_rk, source_bk, seq, source_ref, source_title, translation, purports in rows:
        order = book_orders.get(source_bk, 999999)
        for field_name, raw_text in (("translation", translation), ("purport", purports)):
            if not raw_text:
                continue

            matched_spans: list[tuple[int, int]] = []

            for m in CITATION_RE.finditer(raw_text):
                book_tok, special_word, n1, n2, n3, n4 = m.groups()
                resolved = resolve_tokens(book_tok, special_word, n1, n2, n3, n4)
                if not resolved:
                    continue
                family, candidates = resolved
                raw_cit = m.group(0).strip()
                snippet = make_snippet(raw_text, m.start(), m.end())
                found_any = False
                for cand in candidates:
                    canon = canonicalize(cand)
                    if canon:
                        record_edge(
                            canon, source_rk, source_bk, source_ref, source_title,
                            field_name, raw_cit, snippet, order, seq
                        )
                        found_any = True
                if found_any:
                    matched_spans.append((m.start(), m.end()))

                # Check immediately trailing chained numbers like "(1.3.45 and 2.3.139)" or "2.13, 2.20"
                pos = m.end()
                while True:
                    cm = CHAINED_NUM_RE.match(raw_text, pos)
                    if not cm:
                        break
                    cn1, cn2, cn3, cn4 = cm.groups()
                    c_res = resolve_tokens(book_tok, None, cn1, cn2, cn3, cn4)
                    if not c_res:
                        break
                    _, c_cands = c_res
                    c_raw = cm.group(0).strip(" ,;")
                    c_snip = make_snippet(raw_text, cm.start(), cm.end())
                    c_found = False
                    for ccand in c_cands:
                        ccanon = canonicalize(ccand)
                        if ccanon:
                            record_edge(
                                ccanon, source_rk, source_bk, source_ref, source_title,
                                field_name, f"{book_tok.strip()} {c_raw}", c_snip, order, seq
                            )
                            c_found = True
                    if not c_found:
                        break
                    matched_spans.append((cm.start(), cm.end()))
                    pos = cm.end()

            has_gita_ctx = bool(GITA_CONTEXT_RE.search(raw_text))
            for bm in BARE_BRACKET_REF_RE.finditer(raw_text):
                b_start, b_end = bm.start(), bm.end()
                if any(b_start < e and b_end > s for s, e in matched_spans):
                    continue
                _, n1, n2, n3, n4, _ = bm.groups()
                c1, c2 = int(n1), int(n2)
                cands: list[str] = []
                if n3 and 1 <= c1 <= 12 and 1 <= c2 <= 90:
                    cands = expand_target_keys("SB", f"{n1}.{n2}", n3, n4)
                elif (not n3) and has_gita_ctx and 1 <= c1 <= 18 and 1 <= c2 <= 78:
                    cands = expand_target_keys("BG", n1, n2, n4)
                if not cands:
                    continue
                raw_cit = bm.group(0)
                snippet = make_snippet(raw_text, b_start, b_end)
                for cand in cands:
                    canon = canonicalize(cand)
                    if canon:
                        record_edge(
                            canon, source_rk, source_bk, source_ref, source_title,
                            field_name, raw_cit, snippet, order, seq
                        )

    cur.execute("DROP TABLE IF EXISTS VerseCitations")
    cur.execute(
        """
        CREATE TABLE VerseCitations (
            Id INTEGER PRIMARY KEY AUTOINCREMENT,
            TargetRecordKey TEXT NOT NULL,
            SourceRecordKey TEXT NOT NULL,
            SourceBookKey TEXT NOT NULL,
            SourceReference TEXT,
            SourceTitle TEXT,
            Field TEXT NOT NULL,
            RawCitation TEXT NOT NULL,
            Snippet TEXT NOT NULL,
            SourceCanonicalOrder INTEGER NOT NULL,
            SourceSequence INTEGER NOT NULL,
            MentionCount INTEGER NOT NULL DEFAULT 1
        )
        """
    )

    cur.executemany(
        """
        INSERT INTO VerseCitations (
            TargetRecordKey, SourceRecordKey, SourceBookKey, SourceReference, SourceTitle,
            Field, RawCitation, Snippet, SourceCanonicalOrder, SourceSequence, MentionCount
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        [
            (target_rk, source_rk, *vals)
            for (target_rk, source_rk), vals in edges.items()
        ],
    )

    cur.execute(
        "CREATE INDEX idx_verse_citations_target ON VerseCitations (TargetRecordKey, SourceCanonicalOrder, SourceSequence)"
    )
    cur.execute(
        "CREATE INDEX idx_verse_citations_source ON VerseCitations (SourceRecordKey)"
    )

    conn.commit()

    total_rows = cur.execute("SELECT COUNT(*) FROM VerseCitations").fetchone()[0]
    distinct_targets = cur.execute("SELECT COUNT(DISTINCT TargetRecordKey) FROM VerseCitations").fetchone()[0]
    print(f"Built VerseCitations: {total_rows} cross-reference links targeting {distinct_targets} distinct records.")

    for sample_key in ("BG-18-66", "SB-1.2-6", "BS-5-1", "BG-2-13", "NOD-2", "MM-(NONE)-33"):
        cnt = cur.execute("SELECT COUNT(*) FROM VerseCitations WHERE TargetRecordKey=?", (sample_key,)).fetchone()[0]
        print(f"  {sample_key}: {cnt} quoting records")

    print("\nTop 12 most-quoted records:")
    for rk, cnt in cur.execute(
        "SELECT TargetRecordKey, COUNT(*) AS c FROM VerseCitations GROUP BY TargetRecordKey ORDER BY c DESC LIMIT 12"
    ).fetchall():
        print(f"  {rk}: {cnt}")

    conn.close()


if __name__ == "__main__":
    main()
