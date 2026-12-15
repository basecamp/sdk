//! SPEC §9: verifying a webhook delivery's signature.
//!
//! A delivery is signed with HMAC-SHA256 of its raw body under the webhook's secret,
//! hex-encoded. Verify against the bytes as received, before parsing them: a body parsed
//! and re-serialized need not be the body that was signed.

use hmac::{Hmac, KeyInit, Mac};
use sha2::Sha256;

type HmacSha256 = Hmac<Sha256>;

/// The signature of `payload` under `secret`: HMAC-SHA256, as lowercase hex.
#[must_use]
pub fn compute_webhook_signature(payload: &[u8], secret: &str) -> String {
    let digest = mac(payload, secret).finalize().into_bytes();
    let mut hex = String::with_capacity(digest.len() * 2);
    for byte in digest {
        hex.push(char::from(HEX[usize::from(byte >> 4)]));
        hex.push(char::from(HEX[usize::from(byte & 0x0f)]));
    }
    hex
}

/// Whether `signature` is the HMAC-SHA256 of `payload` under `secret`, hex-encoded,
/// compared in constant time. False when the secret or the signature is empty, whatever
/// the payload: an empty secret is a webhook nobody configured, and anyone can sign with
/// it.
#[must_use]
pub fn verify_webhook_signature(payload: &[u8], signature: &str, secret: &str) -> bool {
    !secret.is_empty()
        && !signature.is_empty()
        && decode_hex(signature).is_some_and(|tag| mac(payload, secret).verify_slice(&tag).is_ok())
}

const HEX: &[u8; 16] = b"0123456789abcdef";

fn mac(payload: &[u8], secret: &str) -> HmacSha256 {
    let Ok(mut mac) = HmacSha256::new_from_slice(secret.as_bytes()) else {
        unreachable!("HMAC accepts a key of any length")
    };
    mac.update(payload);
    mac
}

fn decode_hex(text: &str) -> Option<Vec<u8>> {
    let (pairs, rest) = text.as_bytes().as_chunks::<2>();
    rest.is_empty()
        .then(|| {
            pairs
                .iter()
                .map(|&[high, low]| Some((nibble(high)? << 4) | nibble(low)?))
                .collect()
        })
        .flatten()
}

const fn nibble(digit: u8) -> Option<u8> {
    match digit {
        b'0'..=b'9' => Some(digit - b'0'),
        b'a'..=b'f' => Some(digit - b'a' + 10),
        b'A'..=b'F' => Some(digit - b'A' + 10),
        _ => None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const PAYLOAD: &[u8] = br#"{"id":1,"kind":"todo_created"}"#;
    const SECRET: &str = "whsec_test";
    /// `printf %s '{"id":1,"kind":"todo_created"}' | openssl dgst -sha256 -hmac whsec_test`
    const SIGNATURE: &str = "6a189e7d1ec03472588aa144711932a82f9785b6a63a990a6caa49a11caf63ff";
    /// The same payload's HMAC-SHA256 under the empty key, computed outside this crate.
    const EMPTY_KEY_SIGNATURE: &str =
        "d04bbd39220f3b3de9b3bd3d4067ee35970a3765ff1514640e3599c8de9b74c4";

    #[test]
    fn the_signature_matches_known_vectors() {
        assert_eq!(compute_webhook_signature(PAYLOAD, SECRET), SIGNATURE);
        // RFC 4231, test case 2.
        assert_eq!(
            compute_webhook_signature(b"what do ya want for nothing?", "Jefe"),
            "5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843"
        );
    }

    #[test]
    fn a_matching_signature_verifies() {
        assert!(verify_webhook_signature(PAYLOAD, SIGNATURE, SECRET));
        assert!(verify_webhook_signature(
            PAYLOAD,
            &SIGNATURE.to_uppercase(),
            SECRET
        ));
    }

    #[test]
    fn a_mismatched_signature_or_payload_does_not_verify() {
        let mut flipped = SIGNATURE.to_string();
        flipped.replace_range(0..1, "7");
        assert!(!verify_webhook_signature(PAYLOAD, &flipped, SECRET));
        assert!(!verify_webhook_signature(
            br#"{"id":2,"kind":"todo_created"}"#,
            SIGNATURE,
            SECRET
        ));
        assert!(!verify_webhook_signature(PAYLOAD, &SIGNATURE[..62], SECRET));
        assert!(!verify_webhook_signature(PAYLOAD, "not hex", SECRET));
    }

    #[test]
    fn the_wrong_secret_does_not_verify() {
        assert!(!verify_webhook_signature(PAYLOAD, SIGNATURE, "whsec_other"));
    }

    #[test]
    fn an_empty_secret_never_verifies() {
        // The empty key's own correct signature: an implementation that only computes and
        // compares accepts it.
        assert!(!verify_webhook_signature(PAYLOAD, EMPTY_KEY_SIGNATURE, ""));
    }

    #[test]
    fn an_empty_signature_never_verifies() {
        assert!(!verify_webhook_signature(PAYLOAD, "", SECRET));
        assert!(!verify_webhook_signature(b"", "", SECRET));
    }
}
