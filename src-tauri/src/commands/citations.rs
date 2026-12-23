use std::collections::HashMap;

use tauri::State;

use crate::db::corpus::{self, VerseCitationsResult};
use crate::state::AppState;

/// Returns every record across all 48 volumes that quotes or cites `record_key`,
/// grouped by book for the "Quoted In" cross-reference drawer.
#[tauri::command]
pub fn get_verse_citations(state: State<AppState>, record_key: String) -> Result<VerseCitationsResult, String> {
    let conn = state.corpus_conn()?;
    corpus::get_verse_citations(&conn, &record_key).map_err(|e| e.to_string())
}

/// Batch-fetches quoting-record counts for a chapter's verse keys in a single query.
#[tauri::command]
pub fn get_citation_counts(
    state: State<AppState>,
    record_keys: Vec<String>,
) -> Result<HashMap<String, i64>, String> {
    let conn = state.corpus_conn()?;
    corpus::get_citation_counts(&conn, &record_keys).map_err(|e| e.to_string())
}
