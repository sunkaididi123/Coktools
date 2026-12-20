use crate::models::{Account, TokenData};
use crate::modules::oauth::{TokenResponse, UserInfo};

/// Apply only a new Google authorization grant to the latest account record.
/// Validation happens before any mutation, while the caller holds the account lock.
pub(crate) fn apply_fresh_grant(
    latest: &mut Account,
    expected: &Account,
    user: &UserInfo,
    response: TokenResponse,
) -> Result<(), String> {
    if latest.id != expected.id
        || latest.created_at != expected.created_at
        || latest.storage_generation != expected.storage_generation
        || latest.token.refresh_token != expected.token.refresh_token
        || !latest.email.trim().eq_ignore_ascii_case(expected.email.trim())
    {
        return Err("GOOGLE_REAUTH_ACCOUNT_CHANGED".to_string());
    }
    if !user.email.trim().eq_ignore_ascii_case(expected.email.trim()) {
        return Err("GOOGLE_REAUTH_ACCOUNT_MISMATCH".to_string());
    }
    let refresh_token = response
        .refresh_token
        .filter(|token| !token.trim().is_empty())
        .ok_or_else(|| "GOOGLE_REAUTH_MISSING_REFRESH_TOKEN".to_string())?;
    if refresh_token.trim() == expected.token.refresh_token.trim() {
        return Err("GOOGLE_REAUTH_UNCHANGED_REFRESH_TOKEN".to_string());
    }
    if response.access_token.trim().is_empty() || response.expires_in <= 0 {
        return Err("GOOGLE_REAUTH_INVALID_RESPONSE".to_string());
    }

    let mut token = TokenData::new(
        response.access_token,
        refresh_token,
        response.expires_in,
        Some(user.email.clone()),
        latest.token.project_id.clone(),
        user.id.clone(),
    )
    .with_oauth_metadata(response.oauth_client_key, response.id_token)
    .with_granted_scopes(response.scope);
    token.is_gcp_tos = latest.token.is_gcp_tos;
    latest.token = token;
    latest.pending_oauth = false;
    latest.disabled = false;
    latest.disabled_reason = None;
    latest.disabled_at = None;
    latest.quota_error = None;
    latest.agy_quota_check = None;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reauthorization_requests_offline_access_consent_and_account_selection() {
        let url = crate::modules::oauth::get_reauthorization_url(
            "http://127.0.0.1:12345/oauth-callback", "new-state", "user@example.test");
        let url = url::Url::parse(&url).unwrap();
        let params: std::collections::HashMap<_, _> = url.query_pairs().collect();
        assert_eq!(url.host_str(), Some("accounts.google.com"));
        assert_eq!(params["access_type"], "offline");
        assert_eq!(params["prompt"], "consent select_account");
        assert_eq!(params["state"], "new-state");
        assert_eq!(params["login_hint"], "user@example.test");
        assert_eq!(params["response_type"], "code");
        assert!(!params.contains_key("refresh_token"));
        assert!(!params.contains_key("access_token"));
    }

    fn account() -> Account {
        let token = TokenData::new("old-access".into(), "old-refresh".into(), 3600,
            Some("user@example.test".into()), Some("project".into()), Some("google-user".into()));
        let mut account = Account::new("account-id".into(), "user@example.test".into(), token);
        account.storage_generation = Some("generation-1".into());
        account.notes = Some("keep my note".into());
        account.tags = vec!["work".into()];
        account
    }

    fn user() -> UserInfo {
        UserInfo { id: Some("google-user".into()), email: "USER@example.test".into(),
            name: None, given_name: None, family_name: None, picture: None }
    }

    fn grant(refresh: Option<&str>) -> TokenResponse {
        TokenResponse { access_token: "new-access".into(), expires_in: 3600,
            token_type: "Bearer".into(), refresh_token: refresh.map(str::to_string),
            id_token: Some("new-id-token".into()), scope: Some("openid scope".into()),
            oauth_client_key: Some("antigravity_enterprise".into()) }
    }

    #[test]
    fn new_grant_preserves_latest_metadata_and_replaces_credentials() {
        let expected = account();
        let mut latest = expected.clone();
        latest.notes = Some("note edited during login".into());
        latest.token.access_token = "background-refreshed-access".into();
        latest.disabled = true;
        apply_fresh_grant(&mut latest, &expected, &user(), grant(Some("new-refresh"))).unwrap();
        assert_eq!(latest.token.refresh_token, "new-refresh");
        assert_eq!(latest.token.access_token, "new-access");
        assert_eq!(latest.token.id_token.as_deref(), Some("new-id-token"));
        assert_eq!(latest.token.granted_scopes.as_deref(), Some("openid scope"));
        assert_eq!(latest.token.project_id, expected.token.project_id);
        assert_eq!(latest.id, expected.id);
        assert_eq!(latest.storage_generation, expected.storage_generation);
        assert_eq!(latest.tags, expected.tags);
        assert_eq!(latest.notes.as_deref(), Some("note edited during login"));
        assert!(!latest.disabled);
    }

    #[test]
    fn missing_empty_and_unchanged_grants_do_not_touch_existing_account() {
        for refresh in [None, Some(""), Some("  "), Some("old-refresh"), Some(" old-refresh ")] {
            let expected = account();
            let mut latest = expected.clone();
            let before = serde_json::to_value(&latest).unwrap();
            assert!(apply_fresh_grant(&mut latest, &expected, &user(), grant(refresh)).is_err());
            assert_eq!(serde_json::to_value(latest).unwrap(), before);
        }
    }

    #[test]
    fn wrong_google_account_is_rejected_without_mutation() {
        let expected = account();
        let mut latest = expected.clone();
        let mut wrong_user = user();
        wrong_user.email = "someone-else@example.test".into();
        assert_eq!(apply_fresh_grant(&mut latest, &expected, &wrong_user, grant(Some("new-refresh"))),
            Err("GOOGLE_REAUTH_ACCOUNT_MISMATCH".into()));
        assert_eq!(latest.token.refresh_token, "old-refresh");
    }

    #[test]
    fn reimported_or_newer_authorized_account_wins() {
        let expected = account();
        for change in [0, 1, 2] {
            let mut latest = expected.clone();
            match change {
                0 => latest.storage_generation = Some("generation-2".into()),
                1 => latest.token.refresh_token = "newer-login".into(),
                _ => latest.created_at += 1,
            }
            let before = serde_json::to_value(&latest).unwrap();
            assert_eq!(apply_fresh_grant(&mut latest, &expected, &user(), grant(Some("new-refresh"))),
                Err("GOOGLE_REAUTH_ACCOUNT_CHANGED".into()));
            assert_eq!(serde_json::to_value(latest).unwrap(), before);
        }
    }

    #[test]
    fn malformed_access_token_response_is_rejected() {
        for expires_in in [0, -1, 3600] {
            let expected = account();
            let mut latest = expected.clone();
            let mut response = grant(Some("new-refresh"));
            response.expires_in = expires_in;
            if expires_in == 3600 { response.access_token.clear(); }
            assert_eq!(apply_fresh_grant(&mut latest, &expected, &user(), response),
                Err("GOOGLE_REAUTH_INVALID_RESPONSE".into()));
            assert_eq!(latest.token.refresh_token, "old-refresh");
        }
    }
}
