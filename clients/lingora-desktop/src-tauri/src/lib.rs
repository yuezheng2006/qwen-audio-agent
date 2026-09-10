use serde::Serialize;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::io::Write;
use std::sync::{Mutex, OnceLock};
use tauri::{Manager, RunEvent};

#[derive(Debug, Serialize)]
struct ClientInfo {
    product: &'static str,
    client: &'static str,
    protocol_version: &'static str,
    platform: &'static str,
    architecture: &'static str,
    version: &'static str,
}

#[derive(Debug, Serialize)]
struct UpdateStatusPayload {
    phase: String,
    #[serde(rename = "currentVersion")]
    current_version: String,
    #[serde(rename = "updateVersion")]
    update_version: String,
    percent: u8,
    message: String,
}

#[derive(Debug, Serialize)]
struct GatewayHealth {
    reachable: bool,
    url: String,
    status_code: Option<u16>,
    payload: Option<serde_json::Value>,
    error: Option<String>,
}

#[derive(Debug, Serialize)]
struct GatewayCommandResult {
    ok: bool,
    action: String,
    output: String,
    error: Option<String>,
}

static GATEWAY_STARTED_BY_CLIENT: OnceLock<Mutex<bool>> = OnceLock::new();

fn gateway_started_by_client() -> &'static Mutex<bool> {
    GATEWAY_STARTED_BY_CLIENT.get_or_init(|| Mutex::new(false))
}

fn runtime_root(app: Option<&tauri::AppHandle>) -> PathBuf {
    if let Some(root) = std::env::var_os("LINGORA_RUNTIME_ROOT").map(PathBuf::from) {
        return root;
    }

    if let Some(resource_root) = app
        .and_then(|handle| handle.path().resource_dir().ok())
        .map(|root| root.join("runtime"))
    {
        if resource_root.join("scripts/start-gateway.mjs").is_file() {
            return resource_root;
        }
    }

    let current = std::env::current_dir().unwrap_or_else(|_| PathBuf::from("."));
    for candidate in [
        current.clone(),
        current.join("../.."),
        current.join("../../.."),
    ] {
        if candidate.join("scripts/start-gateway.mjs").is_file() {
            return candidate;
        }
    }
    current
}

fn node_binary(root: &Path) -> PathBuf {
    if let Some(binary) = std::env::var_os("LINGORA_NODE_BINARY") {
        return PathBuf::from(binary);
    }
    let bundled = root.join(if cfg!(windows) { "node.exe" } else { "node" });
    if bundled.is_file() {
        return bundled;
    }
    PathBuf::from(if cfg!(windows) { "node.exe" } else { "node" })
}

fn gateway_action_args(action: &str) -> Option<Vec<&'static str>> {
    match action {
        "start" => Some(vec!["scripts/start-gateway.mjs", "cascade"]),
        "stop" => Some(vec!["scripts/start-gateway.mjs", "stop"]),
        _ => None,
    }
}

fn run_gateway_action(action: &str, root: &Path) -> GatewayCommandResult {
    let Some(args) = gateway_action_args(action) else {
        return GatewayCommandResult {
            ok: false,
            action: action.to_string(),
            output: String::new(),
            error: Some("unsupported gateway action".to_string()),
        };
    };
    let script = root.join(args[0]);
    if !script.is_file() {
        return GatewayCommandResult {
            ok: false,
            action: action.to_string(),
            output: String::new(),
            error: Some(format!("gateway runtime not found: {}", script.display())),
        };
    }

    match Command::new(node_binary(root))
        .current_dir(root)
        .args(args)
        .output()
    {
        Ok(result) => {
            let stdout = String::from_utf8_lossy(&result.stdout).trim().to_string();
            let stderr = String::from_utf8_lossy(&result.stderr).trim().to_string();
            GatewayCommandResult {
                ok: result.status.success(),
                action: action.to_string(),
                output: if stdout.is_empty() {
                    stderr.clone()
                } else {
                    stdout
                },
                error: if result.status.success() || stderr.is_empty() {
                    None
                } else {
                    Some(stderr)
                },
            }
        }
        Err(error) => GatewayCommandResult {
            ok: false,
            action: action.to_string(),
            output: String::new(),
            error: Some(error.to_string()),
        },
    }
}

fn gateway_was_started_by_client(result: &GatewayCommandResult) -> bool {
    result.ok && result.action == "start" && result.output.contains("gateway 已启动")
}

#[tauri::command]
fn client_info() -> ClientInfo {
    ClientInfo {
        product: "Lingora",
        client: "tauri",
        protocol_version: "1",
        platform: std::env::consts::OS,
        architecture: std::env::consts::ARCH,
        version: env!("CARGO_PKG_VERSION"),
    }
}

fn update_status_payload(phase: &str, message: &str) -> UpdateStatusPayload {
    UpdateStatusPayload {
        phase: phase.to_string(),
        current_version: env!("CARGO_PKG_VERSION").to_string(),
        update_version: String::new(),
        percent: 0,
        message: message.to_string(),
    }
}

#[tauri::command]
fn updater_status() -> UpdateStatusPayload {
    update_status_payload("idle", "")
}

#[tauri::command]
fn updater_check() -> UpdateStatusPayload {
    // Tauri shell has no updater plugin / signing channel yet.
    // Keep the Settings flow real: check runs, result is honest, install is refused.
    update_status_payload("error", "当前构建尚未配置自动更新通道")
}

#[tauri::command]
fn updater_install() -> Result<UpdateStatusPayload, String> {
    Err("没有已下载的更新可安装".into())
}

#[tauri::command]
async fn gateway_health(base_url: Option<String>) -> GatewayHealth {
    let base_url = base_url
        .unwrap_or_else(|| "http://127.0.0.1:3101".to_string())
        .trim_end_matches('/')
        .to_string();
    let url = format!("{base_url}/api/health");
    let client = match reqwest::Client::builder()
        .timeout(std::time::Duration::from_millis(1500))
        .build()
    {
        Ok(client) => client,
        Err(error) => {
            return GatewayHealth {
                reachable: false,
                url,
                status_code: None,
                payload: None,
                error: Some(error.to_string()),
            }
        }
    };

    match client.get(&url).send().await {
        Ok(response) => {
            let status_code = response.status().as_u16();
            let payload = response.json::<serde_json::Value>().await.ok();
            GatewayHealth {
                reachable: status_code < 500 && payload.is_some(),
                url,
                status_code: Some(status_code),
                payload,
                error: None,
            }
        }
        Err(error) => GatewayHealth {
            reachable: false,
            url,
            status_code: None,
            payload: None,
            error: Some(error.to_string()),
        },
    }
}

#[tauri::command]
async fn gateway_start(
    app: tauri::AppHandle,
) -> GatewayCommandResult {
    let result = tauri::async_runtime::spawn_blocking(move || {
        let root = runtime_root(Some(&app));
        run_gateway_action("start", &root)
    })
    .await
    .unwrap_or_else(|error| GatewayCommandResult {
        ok: false,
        action: "start".to_string(),
        output: String::new(),
        error: Some(error.to_string()),
    });
    if gateway_was_started_by_client(&result) {
        if let Ok(mut started) = gateway_started_by_client().lock() {
            *started = true;
        }
    }
    result
}

#[tauri::command]
async fn gateway_stop(
    app: tauri::AppHandle,
) -> GatewayCommandResult {
    let result = tauri::async_runtime::spawn_blocking(move || {
        let root = runtime_root(Some(&app));
        run_gateway_action("stop", &root)
    })
    .await
    .unwrap_or_else(|error| GatewayCommandResult {
        ok: false,
        action: "stop".to_string(),
        output: String::new(),
        error: Some(error.to_string()),
    });
    if result.ok {
        if let Ok(mut started) = gateway_started_by_client().lock() {
            *started = false;
        }
    }
    result
}

fn desktop_environment(app: &tauri::AppHandle, settings: Option<serde_json::Value>) -> Result<serde_json::Value, String> {
    let root = runtime_root(Some(app));
    let mut command = Command::new(node_binary(&root));
    command.current_dir(&root).arg(root.join("scripts/lingora-environment.mjs"))
        .arg(if settings.is_some() { "configure" } else { "status" })
        .stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::piped());
    let mut child = command.spawn().map_err(|_| "本机运行环境未就绪，请重新安装客户端".to_string())?;
    if let Some(settings) = settings {
        child.stdin.take().ok_or("无法保存配置")?.write_all(settings.to_string().as_bytes()).map_err(|_| "无法保存配置")?;
    } else { drop(child.stdin.take()); }
    let output = child.wait_with_output().map_err(|_| "环境检查失败")?;
    if !output.status.success() { return Err("环境检查失败，请检查配置目录权限".into()); }
    serde_json::from_slice(&output.stdout).map_err(|_| "无法解析环境检查结果".into())
}

#[tauri::command]
async fn environment_status(app: tauri::AppHandle) -> Result<serde_json::Value, String> {
    tauri::async_runtime::spawn_blocking(move || desktop_environment(&app, None)).await.map_err(|e| e.to_string())?
}

#[tauri::command]
async fn configure_services(app: tauri::AppHandle, settings: serde_json::Value) -> Result<serde_json::Value, String> {
    tauri::async_runtime::spawn_blocking(move || desktop_environment(&app, Some(settings))).await.map_err(|e| e.to_string())?
}

#[tauri::command]
async fn local_synthesize(app: tauri::AppHandle, text: String) -> Result<Vec<u8>, String> {
    if !cfg!(target_os = "macos") { return Err("当前平台尚未内置系统朗读引擎".into()); }
    if text.trim().is_empty() || text.chars().count() > 10000 { return Err("请输入 1–10000 字的文稿".into()); }
    tauri::async_runtime::spawn_blocking(move || {
        let directory = app.path().app_cache_dir().map_err(|e| e.to_string())?;
        std::fs::create_dir_all(&directory).map_err(|e| e.to_string())?;
        let id = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_err(|e| e.to_string())?.as_nanos();
        let file = directory.join(format!("speech-{}-{}.wav", std::process::id(), id));
        let voices = Command::new("/usr/bin/say").args(["-v", "?"]).output().map_err(|_| "无法检查系统语音")?;
        let listing = String::from_utf8_lossy(&voices.stdout);
        let voice = listing.lines().find(|line| line.contains("zh_CN")).and_then(|line| line.split_whitespace().next()).ok_or("未安装中文系统音色，请在 macOS 辅助功能的朗读设置中下载中文音色")?;
        let result = (|| {
            let mut child = Command::new("/usr/bin/say").args(["-v", voice, "--file-format=WAVE", "--data-format=LEI16@24000", "-f", "-"])
                .arg("-o").arg(&file).stdin(Stdio::piped()).stdout(Stdio::null()).stderr(Stdio::null()).spawn().map_err(|_| "系统朗读启动失败")?;
            child.stdin.take().ok_or("无法读取文稿")?.write_all(text.as_bytes()).map_err(|_| "无法读取文稿")?;
            if !child.wait().map_err(|_| "系统朗读失败")?.success() { return Err("系统朗读失败，请检查中文音色".to_string()); }
            std::fs::read(&file).map_err(|_| "无法读取生成音频".to_string())
        })();
        let _ = std::fs::remove_file(file);
        result
    }).await.map_err(|e| e.to_string())?
}

#[tauri::command]
async fn choose_local_resource(kind: String) -> Result<Option<String>, String> {
    if kind != "file" && kind != "directory" { return Err("不支持的资源类型".into()); }
    if !cfg!(target_os = "macos") { return Err("此平台请填写资源完整路径".into()); }
    tauri::async_runtime::spawn_blocking(move || {
        let script = if kind == "directory" {
            "POSIX path of (choose folder with prompt \"选择允许聆界读取的文件夹\")"
        } else {
            "POSIX path of (choose file with prompt \"选择允许聆界读取的文件\")"
        };
        let output = Command::new("/usr/bin/osascript").args(["-e", script]).output()
            .map_err(|_| "无法打开文件选择器".to_string())?;
        if !output.status.success() {
            if String::from_utf8_lossy(&output.stderr).contains("-128") { return Ok(None); }
            return Err("无法打开文件选择器，请填写完整路径".into());
        }
        let path = String::from_utf8_lossy(&output.stdout).trim_end_matches(['\r', '\n']).to_string();
        if path.is_empty() { Ok(None) } else { Ok(Some(path)) }
    }).await.map_err(|e| e.to_string())?
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            client_info,
            updater_status,
            updater_check,
            updater_install,
            gateway_health,
            gateway_start,
            gateway_stop,
            environment_status,
            configure_services,
            local_synthesize,
            choose_local_resource
        ])
        .setup(|app| {
            let state_dir = app.path().app_data_dir()?;
            std::fs::create_dir_all(&state_dir)?;
            std::env::set_var("LINGORA_RUN_DIR", state_dir.join("run"));
            std::env::set_var("QWEN_AUDIO_AGENT_DESKTOP", "1");
            let root = runtime_root(Some(app.handle()));
            for (key, name) in [("FFMPEG_BIN", "ffmpeg"), ("FFPROBE_BIN", "ffprobe")] {
                let binary = root.join(name);
                if binary.is_file() { std::env::set_var(key, binary); }
            }
            let mut paths = vec![root];
            if let Some(path) = std::env::var_os("PATH") { paths.extend(std::env::split_paths(&path)); }
            if let Ok(path) = std::env::join_paths(paths) { std::env::set_var("PATH", path); }
            if cfg!(debug_assertions) {
                app.handle().plugin(
                    tauri_plugin_log::Builder::default()
                        .level(log::LevelFilter::Info)
                        .build(),
                )?;
            }
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("error while building tauri application")
        .run(|app, event| {
            if !matches!(event, RunEvent::Exit) {
                return;
            }
            let should_stop = gateway_started_by_client()
                .lock()
                .map(|started| *started)
                .unwrap_or(false);
            if should_stop {
                let root = runtime_root(Some(app));
                let _ = run_gateway_action("stop", &root);
            }
        });
}

#[cfg(test)]
mod tests {
    use super::{gateway_action_args, gateway_was_started_by_client, GatewayCommandResult};

    #[test]
    fn gateway_actions_are_fixed_to_the_local_runtime_contract() {
        assert_eq!(
            gateway_action_args("start"),
            Some(vec!["scripts/start-gateway.mjs", "cascade"])
        );
        assert_eq!(
            gateway_action_args("stop"),
            Some(vec!["scripts/start-gateway.mjs", "stop"])
        );
        assert_eq!(gateway_action_args("restart"), None);
    }

    #[test]
    fn only_a_successful_client_start_claims_gateway_ownership() {
        assert!(gateway_was_started_by_client(&GatewayCommandResult {
            ok: true,
            action: "start".to_string(),
            output: "gateway 已启动\n  pid: 123".to_string(),
            error: None,
        }));
        assert!(!gateway_was_started_by_client(&GatewayCommandResult {
            ok: true,
            action: "start".to_string(),
            output: "gateway 已在运行".to_string(),
            error: None,
        }));
        assert!(!gateway_was_started_by_client(&GatewayCommandResult {
            ok: false,
            action: "start".to_string(),
            output: "gateway 已启动".to_string(),
            error: Some("failed".to_string()),
        }));
    }
}
