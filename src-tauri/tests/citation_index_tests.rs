use std::path::PathBuf;

use prabhupadaconnectv3_lib::db::corpus;
use rusqlite::{Connection, OpenFlags};

fn corpus_path() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../database/prabhupada_corpus.db")
}

fn open_corpus_readonly() -> Connection {
    Connection::open_with_flags(
        corpus_path(),
        OpenFlags::SQLITE_OPEN_READ_ONLY | OpenFlags::SQLITE_OPEN_NO_MUTEX,
    )
    .expect("corpus db must open read-only")
}

#[test]
fn reverse_citations_load_for_key_verses() {
    let conn = open_corpus_readonly();

    for (key, min_expected) in [("BG-18-66", 150), ("SB-1.2-6", 20), ("BS-5-1", 150)] {
        let res = corpus::get_verse_citations(&conn, key).expect("get_verse_citations must succeed");
        assert!(
            res.total_records >= min_expected,
            "Expected at least {min_expected} citations for {key}, got {}",
            res.total_records
        );
        assert_eq!(res.total_records as usize, res.matches.len());

        let sum_by_book: i64 = res.by_book.iter().map(|b| b.count).sum();
        assert_eq!(sum_by_book, res.total_records, "by_book counts must sum to total_records for {key}");

        // Ensure no self-citations and every source_record_key resolves cleanly.
        for m in &res.matches {
            assert_ne!(m.source_record_key, key, "Self-citation leaked for {key}");
            assert!(!m.snippet.is_empty(), "Empty snippet for {}", m.source_record_key);
        }
        // Check a sample of source records actually exist in Records
        for m in res.matches.iter().take(5) {
            let rec = corpus::get_verse_record(&conn, &m.source_record_key).expect("query source record");
            assert!(rec.is_some(), "Missing source record {} in Records", m.source_record_key);
        }
    }
}

#[test]
fn batch_citation_counts_match_full_results() {
    let conn = open_corpus_readonly();
    let keys = vec![
        "BG-18-66".to_string(),
        "SB-1.2-6".to_string(),
        "BS-5-1".to_string(),
        "NONEXISTENT-KEY".to_string(),
    ];
    let counts = corpus::get_citation_counts(&conn, &keys).expect("get_citation_counts must succeed");
    assert!(!counts.contains_key("NONEXISTENT-KEY"));

    for key in ["BG-18-66", "SB-1.2-6", "BS-5-1"] {
        let full = corpus::get_verse_citations(&conn, key).unwrap();
        assert_eq!(counts.get(key).copied().unwrap_or(0), full.total_records);
    }
}

#[test]
fn missing_citations_table_returns_empty_gracefully() {
    let conn = Connection::open_in_memory().unwrap();
    let res = corpus::get_verse_citations(&conn, "BG-18-66").expect("graceful fallback");
    assert_eq!(res.total_records, 0);
    assert!(res.matches.is_empty());

    let counts = corpus::get_citation_counts(&conn, &["BG-18-66".to_string()]).expect("graceful fallback");
    assert!(counts.is_empty());
}
