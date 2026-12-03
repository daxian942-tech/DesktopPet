#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    let args: Vec<String> = std::env::args().collect();
    if args.iter().any(|a| a == "--mcp") {
        desktop_pet_lib::run_mcp_stdio();
        return;
    }
    if args.iter().any(|a| a == "--hook") {
        desktop_pet_lib::run_hook_cli(&args);
        return;
    }
    if let Some(action) = desktop_pet_lib::parse_admin_autostart_cli_action(&args) {
        let code = desktop_pet_lib::run_admin_autostart_cli(action);
        std::process::exit(code);
    }
    desktop_pet_lib::run();
}
