mod ai;
mod data;
mod sylloge;
mod updater;

use tauri::Manager;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        // En premier : une seconde instance rend la main à la première avant
        // que deux fenêtres n'écrivent dans les mêmes fichiers.
        .plugin(tauri_plugin_single_instance::init(|app, _argv, _cwd| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.unminimize();
                let _ = window.show();
                let _ = window.set_focus();
            }
        }))
        .manage(updater::PendingUpdate::default())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![
            data::load_data,
            data::save_collection,
            data::open_data_folder,
            updater::check_for_app_update,
            updater::install_app_update,
            ai::get_ai_config,
            ai::save_ai_config,
            ai::clear_ai_key,
            ai::list_ai_models,
            ai::test_ai_connection,
            ai::gemini_extract_recipe,
            ai::gemini_parse_receipt,
            ai::search_open_food_facts,
            sylloge::read_sylloge_recipes,
        ])
        .run(tauri::generate_context!())
        .expect("impossible de lancer Sitos");
}
