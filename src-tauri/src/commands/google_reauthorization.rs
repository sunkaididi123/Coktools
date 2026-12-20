use crate::{models::Account, modules};
use std::{collections::HashMap, sync::{Mutex, OnceLock}, time::{Duration, Instant}};
use tauri::AppHandle;
use tokio::sync::watch;

struct Request {
    account: Account,
    cancel: watch::Sender<bool>,
    started: bool,
    created: Instant,
}

static REQUESTS: OnceLock<Mutex<HashMap<String, Request>>> = OnceLock::new();

fn requests() -> &'static Mutex<HashMap<String, Request>> {
    REQUESTS.get_or_init(|| Mutex::new(HashMap::new()))
}

struct RequestGuard(String);
impl Drop for RequestGuard {
    fn drop(&mut self) {
        if let Ok(mut requests) = requests().lock() { requests.remove(&self.0); }
    }
}

#[tauri::command]
pub fn prepare_google_reauthorization(account_id: String) -> Result<String, String> {
    let account = modules::load_account(&account_id)?;
    let mut requests = requests().lock().map_err(|_| "GOOGLE_REAUTH_BUSY")?;
    requests.retain(|_, request| request.created.elapsed() < Duration::from_secs(15 * 60));
    if requests.values().any(|request| request.account.id == account_id) || requests.len() >= 8 {
        return Err("GOOGLE_REAUTH_BUSY".into());
    }
    let request_id = uuid::Uuid::new_v4().to_string();
    let (cancel, _) = watch::channel(false);
    requests.insert(request_id.clone(), Request { account, cancel, started: false, created: Instant::now() });
    Ok(request_id)
}

#[tauri::command]
pub fn cancel_google_reauthorization(request_id: String) -> Result<(), String> {
    let mut requests = requests().lock().map_err(|_| "GOOGLE_REAUTH_BUSY")?;
    if let Some(request) = requests.remove(&request_id) { let _ = request.cancel.send(true); }
    Ok(())
}

#[tauri::command]
pub async fn start_google_reauthorization(
    app_handle: AppHandle,
    request_id: String,
    browser_id: Option<String>,
) -> Result<Account, String> {
    let (expected, mut cancelled) = {
        let mut requests = requests().lock().map_err(|_| "GOOGLE_REAUTH_BUSY")?;
        let request = requests.get_mut(&request_id).ok_or("GOOGLE_REAUTH_CANCELLED")?;
        if request.started { return Err("GOOGLE_REAUTH_BUSY".into()); }
        request.started = true;
        (request.account.clone(), request.cancel.subscribe())
    };
    let _guard = RequestGuard(request_id.clone());
    let account = tokio::select! {
        biased;
        _ = cancelled.changed() => return Err("GOOGLE_REAUTH_CANCELLED".into()),
        result = async {
            let (callback, redirect_uri) = modules::oauth_server::fresh_google_oauth_flow(
                &app_handle, browser_id, &expected.email).await?;
            callback.exchange_and_save(&redirect_uri, |token| async move {
                let user = modules::oauth::get_user_info(&token.access_token).await?;
                tauri::async_runtime::spawn_blocking(move || {
                    // Serialize cancellation with the save and reload under the normal
                    // account lock, preserving concurrent edits and rejecting stale grants.
                    let requests = requests().lock().map_err(|_| "GOOGLE_REAUTH_BUSY")?;
                    if !requests.contains_key(&request_id) {
                        return Err("GOOGLE_REAUTH_CANCELLED".into());
                    }
                    modules::account::update_account_fields(&expected.id, |latest| {
                        modules::google_reauthorization::apply_fresh_grant(latest, &expected, &user, token)
                    })
                }).await.map_err(|_| "GOOGLE_REAUTH_SAVE_FAILED".to_string())?
            }).await
        } => result?,
    };

    modules::websocket::broadcast_data_changed("oauth_login");
    modules::antigravity_background_quota_refresh::schedule(
        &app_handle, [account.id.clone()], modules::antigravity_background_quota_refresh::Trigger::OAuth);
    Ok(account)
}
