//! Requests to the internet, with the encryption built into Windows.
use std::time::Duration;
use ureq::tls::{RootCerts, TlsConfig, TlsProvider};

/// Status and body. Err means that there was no usable answer. Bodies over `most` bytes are refused.
pub fn get(url: &str, seconds: u64, most: u64) -> Result<(u16, Vec<u8>), String> {
    let tls = TlsConfig::builder().provider(TlsProvider::NativeTls).root_certs(RootCerts::PlatformVerifier).build();
    let mut r = ureq::get(url).config().timeout_global(Some(Duration::from_secs(seconds))).http_status_as_error(false).https_only(true).tls_config(tls).build().call().map_err(|e| e.to_string())?;
    let body = r.body_mut().with_config().limit(most).read_to_vec().map_err(|e| e.to_string())?;
    Ok((r.status().as_u16(), body))
}
