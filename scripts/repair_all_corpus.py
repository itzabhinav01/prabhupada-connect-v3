import sys
import io
import os
import shutil
import sqlite3
import re
from datetime import datetime

sys.stdout.reconfigure(encoding='utf-8')

def count_syllables_in_word(w):
    w = re.sub(r'[^a-zA-Zāīūṛḹḷḹeaiouauṃḥ]', '', w.lower())
    if not w: return 0
    vowels = re.findall(r'[aiueoāīūṛḹḷḹ]|ai|au', w)
    return max(1, len(vowels))

def count_syllables_in_line(line):
    words = line.split()
    return sum(count_syllables_in_word(w) for w in words)

def heal_verse_lines(raw_lines):
    lines = [l.strip() for l in raw_lines if l.strip()]
    if not lines: return []

    trailing_citation = None
    if len(lines) > 1 and re.match(r'^(?:\[|\()(?:Bg|SB|Cc|Bs|ŚU|Gītā|Brs|NoI|Iso|\d).*?(?:\]|\))$', lines[-1], re.IGNORECASE):
        trailing_citation = lines.pop()

    # Heal stray diacritics / broken single-letter lines
    merged = []
    i = 0
    while i < len(lines):
        line = lines[i]
        if i + 1 < len(lines):
            nxt = lines[i + 1]
            if re.match(r'^[ḥṁṃm](\s|$)', nxt):
                merged.append(line + nxt)
                i += 2
                continue
        merged.append(line)
        i += 1
    lines = merged

    # If > 4 lines, find and merge fragments
    if len(lines) > 4:
        merged = []
        i = 0
        while i < len(lines):
            cur = lines[i]
            if i + 1 < len(lines):
                nxt = lines[i + 1]
                s1 = count_syllables_in_line(cur)
                s2 = count_syllables_in_line(nxt)
                if (s1 < 7 and s2 < 7 and 6 <= s1 + s2 <= 14):
                    merged.append(f"{cur} {nxt}")
                    i += 2
                    continue
                elif (s2 <= 3 or len(nxt.split()) == 1) and s1 < 8 and s1 + s2 <= 12:
                    merged.append(f"{cur} {nxt}")
                    i += 2
                    continue
                elif (s1 <= 3 or len(cur.split()) == 1) and s2 < 8 and s1 + s2 <= 12:
                    merged.append(f"{cur} {nxt}")
                    i += 2
                    continue
            merged.append(cur)
            i += 1
        lines = merged

    if trailing_citation:
        lines.append(trailing_citation)

    return lines

def repair_database(db_path):
    if not os.path.exists(db_path):
        print(f"Database not found: {db_path}, skipping.")
        return

    print("====================================================================")
    print(f"REPAIRING CORPUS DATABASE: {db_path}")
    print("====================================================================")

    # 1. Backup
    ts = datetime.now().strftime("%Y%m%d_%H%M%S")
    backup_path = f"{db_path}.backup_{ts}"
    shutil.copy2(db_path, backup_path)
    print(f"  ✓ Created backup: {backup_path}")

    conn = sqlite3.connect(db_path)
    cursor = conn.cursor()

    # 2. Fix BG-INTRODUCTION specific leading spaces and dadāti split
    cursor.execute("SELECT Purports FROM Records WHERE RecordKey = 'BG-INTRODUCTION'")
    row = cursor.fetchone()
    if row and row[0]:
        p = row[0]
        p = re.sub(r'^Introductionoṁ', 'oṁ', p)
        p = p.replace("dadāti\n sva-padāntikam", "dadāti sva-padāntikam")
        p = p.replace("dadāti\nsva-padāntikam", "dadāti sva-padāntikam")
        # Clean leading spaces in verse lines
        p = re.sub(r'\n ([a-zāīūṛḹḷḹśṣ])', r'\n\1', p)
        cursor.execute("UPDATE Records SET Purports = ? WHERE RecordKey = 'BG-INTRODUCTION'", (p,))
        print("  ✓ Repaired BG-INTRODUCTION specific verse formatting.")

    # 3. Clean duplicate prefix section headers in 19 books
    dup_prefixes = [
        ("BG-PREFACE", "Preface Originally I wrote", "Originally I wrote"),
        ("DI-PREFACE", "Preface There is no difference", "There is no difference"),
        ("DI-FOREWORD", "Foreword Śrī Caitanya-caritāmṛta", "Śrī Caitanya-caritāmṛta"),
        ("DS-INTRODUCTION", "Introduction Philosophy?", "Philosophy?"),
        ("JSD-INTRODUCTION", "Introduction Are you in any way", "Are you in any way"),
        ("LOB-PREFACE", "Preface We offer our respectful", "We offer our respectful"),
        ("LON-INTRODUCTION", "Introduction Man prides himself", "Man prides himself"),
        ("MOG-INTRODUCTION", "Introduction At present,", "At present,"),
        ("NBS-INTRODUCTION", "Introduction In 1967,", "In 1967,"),
        ("NOD-PREFACE", "Preface The Nectar of Devotion", "The Nectar of Devotion"),
        ("NOD-INTRODUCTION", "Introduction Invoking auspiciousness:", "Invoking auspiciousness:"),
        ("POP-INTRODUCTION", "Introduction When we see a book", "When we see a book"),
        ("SB-1-PREFACE", "Preface We must know the present need", "We must know the present need"),
        ("SB-1-INTRODUCTION", "Introduction The conception of God", "The conception of God"),
        ("SC-INTRODUCTION", "Introduction As the sinful Ajāmila", "As the sinful Ajāmila"),
        ("SSR-FOREWORD", "Foreword From the very start,", "From the very start,"),
        ("TLC-PREFACE", "Preface There is no difference", "There is no difference"),
        ("TLK-FOREWORD", "Foreword Kapila Muni,", "Kapila Muni,"),
        ("TQK-INTRODUCTION", "Introduction The tragic and heroic", "The tragic and heroic"),
    ]
    dup_fixed = 0
    for rk, find_str, repl_str in dup_prefixes:
        cursor.execute("SELECT Purports FROM Records WHERE RecordKey = ?", (rk,))
        r = cursor.fetchone()
        if r and r[0] and find_str in r[0]:
            new_p = r[0].replace(find_str, repl_str, 1)
            cursor.execute("UPDATE Records SET Purports = ? WHERE RecordKey = ?", (new_p, rk))
            dup_fixed += 1
    print(f"  ✓ Cleaned {dup_fixed} duplicate section prefixes.")

    # 4. Clean glued words across all purports
    glued_replacements = [
        (r'\bIntroductionoṁ\b', 'oṁ'),
        (r'\bsyllableoṁ\b', 'syllable oṁ'),
        (r'\bandoṁ\b', 'and oṁ'),
        (r'\bsoundoṁ\b', 'sound oṁ'),
        (r'\bsayingoṁ\b', 'saying oṁ'),
        (r'\basoṁ\b', 'as oṁ'),
        (r'\bwordkṛṣṇa\b', 'word kṛṣṇa'),
        (r'\bcalledkṛṣṇārthe\b', 'called kṛṣṇārthe'),
        (r'\bcalledkṛṣṇa\b', 'called kṛṣṇa'),
        (r'\bwordnṛṇām\b', 'word nṛṇām'),
        (r'\bcalledhṛṣīka\b', 'called hṛṣīka'),
        (r'\bwordhṛṣīka\b', 'word hṛṣīka'),
        (r'\blikeKṛṣṇa\b', 'like Kṛṣṇa'),
        (r'\bpleasingKṛṣṇa\b', 'pleasing Kṛṣṇa'),
        (r'\binkṛṣṇa\b', 'in kṛṣṇa'),
        (r'\bentitledKṛṣṇa\b', 'entitled Kṛṣṇa'),
        (r'\bespeciallyKṛṣṇa\b', 'especially Kṛṣṇa'),
        (r'\biskṛṣṇa\b', 'is kṛṣṇa'),
        (r'\bsumptuouskṛṣṇa\b', 'sumptuous kṛṣṇa'),
        (r'\bhearkṛṣṇa\b', 'hear kṛṣṇa'),
        (r'\basKṛṣṇa\b', 'as Kṛṣṇa'),
        (r'\bofKṛṣṇa\b', 'of Kṛṣṇa'),
        (r'\bforKṛṣṇa\b', 'for Kṛṣṇa'),
        (r'\bwithKṛṣṇa\b', 'with Kṛṣṇa'),
        (r'\btoKṛṣṇa\b', 'to Kṛṣṇa'),
    ]

    cursor.execute("SELECT RecordKey, Purports FROM Records WHERE Purports IS NOT NULL")
    purp_rows = cursor.fetchall()
    glued_count = 0
    for rk, p in purp_rows:
        new_p = p
        for pat, repl in glued_replacements:
            new_p = re.sub(pat, repl, new_p)
        if new_p != p:
            cursor.execute("UPDATE Records SET Purports = ? WHERE RecordKey = ?", (new_p, rk))
            glued_count += 1
    print(f"  ✓ Fixed glued words across {glued_count} records.")

    # 5. Heal broken verse wraps across ALL purports
    cursor.execute("SELECT RecordKey, Purports FROM Records WHERE Purports IS NOT NULL")
    purp_rows = cursor.fetchall()
    verse_healed_count = 0
    for rk, purp in purp_rows:
        paragraphs = re.split(r'(\r?\n\s*\r?\n)', purp)
        changed = False
        new_paras = []
        for item in paragraphs:
            if not item.strip() or '\n\n' in item:
                new_paras.append(item)
                continue
            lines = [l.strip() for l in item.split('\n') if l.strip()]
            if len(lines) >= 5:
                diacritics = sum(1 for c in item.lower() if c in 'āīūṛḹḷḹṃḥṅñṇśṣ')
                if diacritics / max(1, len(item)) > 0.04 or any('uvāca' in l for l in lines) or any('namaḥ' in l for l in lines):
                    healed = heal_verse_lines(lines)
                    if len(healed) < len(lines):
                        new_item = '\n'.join(healed)
                        if new_item != item:
                            changed = True
                            new_paras.append(new_item)
                            continue
            new_paras.append(item)

        if changed:
            new_purport = ''.join(new_paras)
            cursor.execute("UPDATE Records SET Purports = ? WHERE RecordKey = ?", (new_purport, rk))
            verse_healed_count += 1

    print(f"  ✓ Healed broken verse line splits across {verse_healed_count} records.")

    # 6. Heal any canonical verses in Transliteration column with stray single-character line wraps
    cursor.execute("SELECT RecordKey, Transliteration FROM Records WHERE Transliteration IS NOT NULL")
    trans_rows = cursor.fetchall()
    canon_healed = 0
    for rk, trans in trans_rows:
        lines = [l.strip() for l in trans.split('\n') if l.strip()]
        if len(lines) >= 5:
            healed = heal_verse_lines(lines)
            if len(healed) < len(lines):
                new_trans = '\n'.join(healed)
                cursor.execute("UPDATE Records SET Transliteration = ? WHERE RecordKey = ?", (new_trans, rk))
                canon_healed += 1
    print(f"  ✓ Healed {canon_healed} canonical verses in Transliteration column.")

    conn.commit()
    conn.close()
    print("Database committed successfully.\n")

if __name__ == '__main__':
    repair_database('C:/prabhupadaconnectv3/database/prabhupada_corpus.db')
    if os.path.exists('C:/VedaBaseModern2/Database/prabhupada_corpus.db'):
        repair_database('C:/VedaBaseModern2/Database/prabhupada_corpus.db')
    print("ALL CORPUS REPAIRS COMPLETED.")
