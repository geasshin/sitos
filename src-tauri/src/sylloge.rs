//! Lecture en lecture seule des recettes depuis la base locale de Sylloge
//! (`~/Library/Application Support/com.aurelientrouble.sylloge/sylloge.db`).
//!
//! La base (et ses fichiers `-wal` / `-shm` éventuels) est toujours copiée dans
//! un dossier temporaire avant ouverture `SQLITE_OPEN_READONLY` : Sitos ne verrouille
//! ni ne modifie jamais Sylloge.

use serde::Serialize;
use serde_json::{Map, Value};
use std::ffi::{CStr, CString};
use std::fs;
use std::os::raw::{c_char, c_int, c_void};
use std::path::{Path, PathBuf};
use std::ptr;

const SQLITE_OK: c_int = 0;
const SQLITE_ROW: c_int = 100;
const SQLITE_OPEN_READONLY: c_int = 0x0000_0001;

#[link(name = "sqlite3")]
extern "C" {
    fn sqlite3_open_v2(
        filename: *const c_char,
        pp_db: *mut *mut c_void,
        flags: c_int,
        z_vfs: *const c_char,
    ) -> c_int;
    fn sqlite3_close(db: *mut c_void) -> c_int;
    fn sqlite3_prepare_v2(
        db: *mut c_void,
        z_sql: *const c_char,
        n_byte: c_int,
        pp_stmt: *mut *mut c_void,
        pz_tail: *mut *const c_char,
    ) -> c_int;
    fn sqlite3_step(stmt: *mut c_void) -> c_int;
    fn sqlite3_finalize(stmt: *mut c_void) -> c_int;
    fn sqlite3_column_text(stmt: *mut c_void, i_col: c_int) -> *const c_char;
    fn sqlite3_column_int(stmt: *mut c_void, i_col: c_int) -> c_int;
    fn sqlite3_errmsg(db: *mut c_void) -> *const c_char;
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SyllogeRecipeRow {
    pub id: String,
    pub title: String,
    pub creator: Option<String>,
    pub status: String,
    pub is_favorite: bool,
    pub cover_url: Option<String>,
    pub personal_note: Option<String>,
    pub details: Map<String, Value>,
    pub created_at: String,
}

fn default_sylloge_db_path() -> Result<PathBuf, String> {
    let home = std::env::var_os("HOME").ok_or_else(|| "SYLLOGE_NOT_FOUND".to_string())?;
    Ok(PathBuf::from(home)
        .join("Library")
        .join("Application Support")
        .join("com.aurelientrouble.sylloge")
        .join("sylloge.db"))
}

unsafe fn col_string(stmt: *mut c_void, idx: c_int) -> Option<String> {
    let ptr = sqlite3_column_text(stmt, idx);
    if ptr.is_null() {
        return None;
    }
    Some(CStr::from_ptr(ptr).to_string_lossy().into_owned())
}

struct SqliteHandle(*mut c_void);

impl Drop for SqliteHandle {
    fn drop(&mut self) {
        if !self.0.is_null() {
            unsafe {
                sqlite3_close(self.0);
            }
        }
    }
}

struct StmtHandle(*mut c_void);

impl Drop for StmtHandle {
    fn drop(&mut self) {
        if !self.0.is_null() {
            unsafe {
                sqlite3_finalize(self.0);
            }
        }
    }
}

fn read_recipes_from_sqlite(db_path: &Path) -> Result<Vec<SyllogeRecipeRow>, String> {
    if !db_path.exists() {
        return Err("SYLLOGE_NOT_FOUND".to_string());
    }

    let tmp = tempfile::tempdir().map_err(|e| format!("Dossier temporaire : {e}"))?;
    let copy_db = tmp.path().join("sylloge.db");
    fs::copy(db_path, &copy_db).map_err(|e| format!("Copie de sylloge.db impossible : {e}"))?;
    for suffix in ["-wal", "-shm"] {
        let sidecar = PathBuf::from(format!("{}{suffix}", db_path.to_string_lossy()));
        if sidecar.exists() {
            let dst = PathBuf::from(format!("{}{suffix}", copy_db.to_string_lossy()));
            let _ = fs::copy(&sidecar, &dst);
        }
    }

    let c_path = CString::new(copy_db.to_string_lossy().as_bytes())
        .map_err(|_| "Chemin SQLite invalide.".to_string())?;
    let mut db_ptr: *mut c_void = ptr::null_mut();
    let rc = unsafe {
        sqlite3_open_v2(
            c_path.as_ptr(),
            &mut db_ptr,
            SQLITE_OPEN_READONLY,
            ptr::null(),
        )
    };
    let db = SqliteHandle(db_ptr);
    if rc != SQLITE_OK || db.0.is_null() {
        let msg = if !db.0.is_null() {
            unsafe {
                CStr::from_ptr(sqlite3_errmsg(db.0))
                    .to_string_lossy()
                    .into_owned()
            }
        } else {
            format!("code {rc}")
        };
        return Err(format!("Impossible d'ouvrir sylloge.db : {msg}"));
    }

    let sql = CString::new(
        "SELECT id, title, creator, status, is_favorite, cover_url, personal_note, details, created_at \
         FROM recipes ORDER BY created_at DESC",
    )
    .unwrap();
    let mut stmt_ptr: *mut c_void = ptr::null_mut();
    let prep_rc =
        unsafe { sqlite3_prepare_v2(db.0, sql.as_ptr(), -1, &mut stmt_ptr, ptr::null_mut()) };
    if prep_rc != SQLITE_OK || stmt_ptr.is_null() {
        let msg = unsafe {
            CStr::from_ptr(sqlite3_errmsg(db.0))
                .to_string_lossy()
                .into_owned()
        };
        return Err(format!("Table recipes introuvable dans Sylloge : {msg}"));
    }
    let stmt = StmtHandle(stmt_ptr);

    let mut rows = Vec::new();
    while unsafe { sqlite3_step(stmt.0) } == SQLITE_ROW {
        let id = unsafe { col_string(stmt.0, 0) }.unwrap_or_default();
        let title = unsafe { col_string(stmt.0, 1) }.unwrap_or_default();
        if title.trim().is_empty() {
            continue;
        }
        let creator = unsafe { col_string(stmt.0, 2) };
        let status = unsafe { col_string(stmt.0, 3) }.unwrap_or_else(|| "à découvrir".to_string());
        let is_favorite = unsafe { sqlite3_column_int(stmt.0, 4) } != 0;
        let cover_url = unsafe { col_string(stmt.0, 5) };
        let personal_note = unsafe { col_string(stmt.0, 6) };
        let details_raw = unsafe { col_string(stmt.0, 7) }.unwrap_or_else(|| "{}".to_string());
        let details = serde_json::from_str::<Value>(&details_raw)
            .ok()
            .and_then(|v| v.as_object().cloned())
            .unwrap_or_default();
        let created_at = unsafe { col_string(stmt.0, 8) }.unwrap_or_default();

        rows.push(SyllogeRecipeRow {
            id,
            title,
            creator,
            status,
            is_favorite,
            cover_url,
            personal_note,
            details,
            created_at,
        });
    }

    Ok(rows)
}

#[tauri::command]
pub fn read_sylloge_recipes(custom_path: Option<String>) -> Result<Vec<SyllogeRecipeRow>, String> {
    let path = match custom_path
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
    {
        Some(p) => PathBuf::from(p),
        None => default_sylloge_db_path()?,
    };
    read_recipes_from_sqlite(&path)
}

#[cfg(test)]
mod tests {
    use super::*;

    extern "C" {
        fn sqlite3_exec(
            db: *mut c_void,
            sql: *const c_char,
            callback: *const c_void,
            arg: *mut c_void,
            errmsg: *mut *mut c_char,
        ) -> c_int;
    }

    #[test]
    fn reads_recipes_from_sylloge_schema_copy() {
        let dir = tempfile::tempdir().unwrap();
        let db_path = dir.path().join("sylloge.db");
        let c_path = CString::new(db_path.to_string_lossy().as_bytes()).unwrap();
        let mut db_ptr: *mut c_void = ptr::null_mut();
        assert_eq!(
            unsafe { sqlite3_open_v2(c_path.as_ptr(), &mut db_ptr, 2 | 4, ptr::null()) },
            SQLITE_OK
        );
        let db = SqliteHandle(db_ptr);

        let setup = CString::new(
            "CREATE TABLE recipes (
                id TEXT PRIMARY KEY,
                title TEXT NOT NULL,
                creator TEXT,
                status TEXT NOT NULL,
                is_favorite INTEGER NOT NULL DEFAULT 0,
                cover_url TEXT,
                personal_note TEXT,
                details TEXT NOT NULL DEFAULT '{}',
                created_at TEXT NOT NULL
            );
            INSERT INTO recipes VALUES (
                'r-1', 'Tarte citron', 'Blog', 'maîtrisée', 1, 'https://example.com/t.jpg',
                'Top', '{\"dish\":\"Dessert\",\"servings\":\"4 personnes\",\"ingredients\":\"200 g farine\\n2 œufs\",\"steps\":\"Mélanger\\nCuire\"}',
                '2026-11-01T10:00:00Z'
            );",
        )
        .unwrap();
        assert_eq!(
            unsafe {
                sqlite3_exec(
                    db.0,
                    setup.as_ptr(),
                    ptr::null(),
                    ptr::null_mut(),
                    ptr::null_mut(),
                )
            },
            SQLITE_OK
        );
        drop(db);

        let rows = read_recipes_from_sqlite(&db_path).unwrap();
        assert_eq!(rows.len(), 1);
        assert_eq!(rows[0].title, "Tarte citron");
        assert!(rows[0].is_favorite);
        assert_eq!(rows[0].status, "maîtrisée");
        assert_eq!(
            rows[0].details.get("dish").and_then(|v| v.as_str()),
            Some("Dessert")
        );
    }
}
