import sqlite3

conn = sqlite3.connect('database/prabhupada_corpus.db')

# 1. Fix BG-1-1 Devanagari and Transliteration
bg_dev = """धृतराष्ट्र उवाच
धर्मक्षेत्रे कुरुक्षेत्रे
समवेता युयुत्सवः
मामकाः पाण्डवाश् चैव
किम् अकुर्वत सञ्जय"""

bg_translit = """dhṛtarāṣṭra uvāca
dharma-kṣetre kuru-kṣetre
samavetā yuyutsavaḥ
māmakāḥ pāṇḍavāś caiva
kim akurvata sañjaya"""

conn.execute(
    "UPDATE Records SET Devanagari = ?, Transliteration = ? WHERE RecordKey = 'BG-1-1'",
    (bg_dev, bg_translit)
)

# 2. Fix CC records with escaped newlines
conn.execute(
    "UPDATE Records SET Devanagari = replace(Devanagari, '\\न्तरेन्', char(10) || 'न्तरेन्') WHERE RecordKey IN ('ĀDI-2-1', 'ĀDI-12-1')"
)
conn.execute(
    "UPDATE Records SET Devanagari = replace(Devanagari, '?\\नहम्', '?' || char(10) || 'अहम्') WHERE RecordKey = 'MADHYA-19-96'"
)

# 3. Clean up any trailing backslashes in Transliteration across the whole corpus
cur = conn.execute("SELECT RecordKey, Transliteration FROM Records WHERE Transliteration LIKE '%\\%'")
rows = cur.fetchall()
for rk, t in rows:
    fixed_t = t.rstrip('\\ \t\r\n')
    if fixed_t != t:
        conn.execute("UPDATE Records SET Transliteration = ? WHERE RecordKey = ?", (fixed_t, rk))
        print(f"Fixed trailing backslash in Transliteration for {rk}")

# 4. Fix accidental double newline in BG-INTRODUCTION quote of BG 10.12
conn.execute(
    "UPDATE Records SET Purports = replace(Purports, 'puruṣaṁ śāśvataṁ divyam\n\nādi-devam ajaṁ vibhum', 'puruṣaṁ śāśvataṁ divyam\n ādi-devam ajaṁ vibhum') WHERE RecordKey = 'BG-INTRODUCTION'"
)

conn.commit()
print("Corpus database repaired cleanly!")

