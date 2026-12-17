use std::path::{Component, PathBuf};

use tauri::{AppHandle, Runtime};
use tauri_plugin_fs::FsExt;

const IMAGE_FOLDER_NEXT_TO_DECK: &str = "images";

fn is_absolute_without_dot_parts(path: &PathBuf) -> bool {
  path.is_absolute() && path.components().all(|part| !matches!(part, Component::ParentDir | Component::CurDir))
}

#[tauri::command]
fn allow_images_folder_next_to<R: Runtime>(app: AppHandle<R>, deck_path: PathBuf) -> Result<(), String> {
  if !is_absolute_without_dot_parts(&deck_path) {
    return Err(format!("absolute path without . or .. is required: {}", deck_path.display()));
  }
  let scope = app.fs_scope();
  if !scope.is_allowed(&deck_path) {
    return Err(format!("only a file picked in the dialog can open its images folder: {}", deck_path.display()));
  }
  let folder = deck_path
    .parent()
    .ok_or_else(|| format!("no parent folder: {}", deck_path.display()))?
    .join(IMAGE_FOLDER_NEXT_TO_DECK);
  scope.allow_directory(&folder, true).map_err(|e| e.to_string())
}

pub fn run() {
  tauri::Builder::default()
    .plugin(tauri_plugin_fs::init())
    .plugin(tauri_plugin_dialog::init())
    .plugin(tauri_plugin_updater::Builder::new().build())
    .invoke_handler(tauri::generate_handler![allow_images_folder_next_to])
    .run(tauri::generate_context!())
    .expect("error while running tauri application");
}
