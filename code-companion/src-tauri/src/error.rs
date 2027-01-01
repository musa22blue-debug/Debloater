// Uniform error shape for every Code Companion command.
use serde::Serialize;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ApiError {
    pub code: String,
    pub message: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub wait_ms: Option<u64>,
    /// For a wrong password on a real account: tries left before the short lock (never sent for unknown usernames).
    #[serde(skip_serializing_if = "Option::is_none")]
    pub attempts_left: Option<u8>,
}

impl ApiError {
    pub fn new(code: &str, message: impl Into<String>) -> Self {
        Self { code: code.to_string(), message: message.into(), wait_ms: None, attempts_left: None }
    }

    pub fn invalid_credentials(message: impl Into<String>, attempts_left: Option<u8>) -> Self {
        Self {
            code: "INVALID_CREDENTIALS".into(),
            message: message.into(),
            wait_ms: None,
            attempts_left,
        }
    }

    pub fn locked(wait_ms: u64) -> Self {
        Self {
            code: "LOCKED".into(),
            message: format!(
                "Too many attempts. Try again in {} seconds.",
                wait_ms.div_ceil(1000).max(1)
            ),
            wait_ms: Some(wait_ms),
            attempts_left: None,
        }
    }
}

impl std::fmt::Display for ApiError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "{}: {}", self.code, self.message)
    }
}

impl std::error::Error for ApiError {}

impl From<std::io::Error> for ApiError {
    fn from(value: std::io::Error) -> Self {
        ApiError::new("IO", format!("Could not use a file on this PC: {value}"))
    }
}

pub type ApiResult<T> = Result<T, ApiError>;
