use std::path::PathBuf;
use std::time::Instant;
use prabhupadaconnectv3_lib::db::corpus;
use rusqlite::{Connection, OpenFlags};

#[test]
fn bench_antya4_and_madhya20() {
    let path = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../database/prabhupada_corpus.db");
    let conn = Connection::open_with_flags(path, OpenFlags::SQLITE_OPEN_READ_ONLY | OpenFlags::SQLITE_OPEN_NO_MUTEX).unwrap();

    for (bk, ch) in [("ANTYA", "ANTYA::4"), ("MADHYA", "MADHYA::20"), ("SB", "SB::10.87")] {
        let t0 = Instant::now();
        let toc = corpus::get_book_toc(&conn, bk).unwrap();
        let t1 = Instant::now();
        let recs = corpus::get_chapter_records(&conn, bk, ch).unwrap();
        let t2 = Instant::now();
        println!("{} ({} ch): toc={:?}, recs({} rows)={:?}", bk, toc.len(), t1 - t0, recs.len(), t2 - t1);
    }
}
