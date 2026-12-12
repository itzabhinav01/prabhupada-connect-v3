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
fn test_bs_toc_and_records() {
    let conn = open_corpus_readonly();
    let toc = corpus::get_book_toc(&conn, "BS").expect("BS toc");
    println!("BS TOC ({} entries):", toc.len());
    for ch in &toc {
        println!("  chapter_key: {:?}, label: {:?}, record_count: {}", ch.chapter_key, ch.label, ch.record_count);
        let recs = corpus::get_chapter_records(&conn, "BS", &ch.chapter_key).expect("get_chapter_records");
        println!("    loaded {} records", recs.len());
        assert_eq!(recs.len() as i64, ch.record_count);
    }
}
