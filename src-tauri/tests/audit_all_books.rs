//! Comprehensive regression test auditing all 48 books in the corpus:
//! verifies every book's TOC, chapter count, and record loading.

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
fn test_all_48_books_toc_and_boundary_chapters() {
    let conn = open_corpus_readonly();
    let books = corpus::list_books(&conn).expect("list_books must succeed");
    assert_eq!(books.len(), 48, "Expected exactly 48 canonical books");

    let mut total_chapters = 0;
    let mut total_records_tallied = 0;

    for book in &books {
        print!("[{}] ", book.book_key);
        std::io::Write::flush(&mut std::io::stdout()).unwrap();
        let toc = corpus::get_book_toc(&conn, &book.book_key)
            .unwrap_or_else(|e| panic!("Book [{}] failed to build TOC: {:?}", book.book_key, e));

        assert!(!toc.is_empty(), "Book [{}] has empty TOC!", book.book_key);

        let mut book_record_sum = 0;
        for ch in &toc {
            assert!(ch.record_count > 0, "Book [{}], Chapter [{}] has record_count <= 0", book.book_key, ch.chapter_key);
            book_record_sum += ch.record_count;
        }

        // ISO and NOI filter alternate editions; SPS has 22 'Chapter' header records that aren't counted as verses
        if book.book_key != "ISO" && book.book_key != "NOI" && book.book_key != "SPS" {
            assert_eq!(
                book_record_sum, book.total_records,
                "Book [{}] TOC sum ({}) != Books.TotalRecords ({})",
                book.book_key, book_record_sum, book.total_records
            );
        }

        total_chapters += toc.len();
        total_records_tallied += book_record_sum;

        // Verify chapters: all chapters for smaller books, and boundary/sample chapters for large books
        let chapters_to_check: Vec<&_> = if toc.len() <= 15 {
            toc.iter().collect()
        } else {
            vec![
                &toc[0],
                &toc[1],
                &toc[toc.len() / 2],
                &toc[toc.len() - 1],
            ]
        };

        for ch in chapters_to_check {
            let records = corpus::get_chapter_records(&conn, &book.book_key, &ch.chapter_key)
                .unwrap_or_else(|e| panic!("Book [{}] failed to load chapter [{}]: {:?}", book.book_key, ch.chapter_key, e));
            assert_eq!(
                records.len() as i64,
                ch.record_count,
                "Book [{}], chapter [{}] record count mismatch: expected {}, got {}",
                book.book_key, ch.chapter_key, ch.record_count, records.len()
            );
        }
    }

    println!("✓ Successfully verified all {} books, {} chapters, and {} records!",
        books.len(), total_chapters, total_records_tallied);
}
