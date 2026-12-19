/// Seadme püsiv tunnus litsentsi sidumiseks (programm räsib selle enne kasutamist).
#[tauri::command]
fn device_id() -> String {
    machine_uid::get().unwrap_or_default()
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_process::init())
        .invoke_handler(tauri::generate_handler![device_id])
        .setup(|app| {
            #[cfg(desktop)]
            app.handle().plugin(tauri_plugin_updater::Builder::new().build())?;
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("IsoFlux2D käivitamine ebaõnnestus");
}
