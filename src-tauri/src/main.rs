// Windowsis ei avata väljalaskeversioonis lisakonsooli akent
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    isoflux2d_lib::run()
}
