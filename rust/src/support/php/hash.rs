//! The hash functions of PHP, with their output as PHP gives it: lowercase hex, or an unsigned integer for `crc32`.
//!
//! Golden values: `tests/fixtures/golden/hash_url.json`, written by `porting/golden/hash_url.php`.

use hmac::{Hmac, KeyInit, Mac};
use md5::Md5;
use sha1::Sha1;
use sha2::{Digest, Sha256};
use subtle::ConstantTimeEq;

static CRC32: crc::Crc<u32> = crc::Crc::<u32>::new(&crc::CRC_32_ISO_HDLC);

/// PHP `md5($data)`, and `md5_file` over the bytes of the file: 32 lowercase hex digits.
pub fn md5_hex(data: impl AsRef<[u8]>) -> String {
  hex::encode(Md5::digest(data.as_ref()))
}

/// PHP `sha1($data)`, and `sha1_file` over the bytes of the file: 40 lowercase hex digits.
pub fn sha1_hex(data: impl AsRef<[u8]>) -> String {
  hex::encode(Sha1::digest(data.as_ref()))
}

/// PHP `hash('sha256', $data)`: 64 lowercase hex digits.
pub fn sha256_hex(data: impl AsRef<[u8]>) -> String {
  hex::encode(Sha256::digest(data.as_ref()))
}

/// PHP `hash_hmac('sha256', $message, $key)`. The key comes first here. With `config('app.key')` as the key, pass
/// the text with its `base64:` prefix: PHP hashes that text, not the decoded bytes.
pub fn hmac_sha256_hex(key: &str, message: &str) -> String {
  let mut mac = Hmac::<Sha256>::new_from_slice(key.as_bytes()).expect("HMAC accepts keys of any length");
  mac.update(message.as_bytes());

  hex::encode(mac.finalize().into_bytes())
}

/// PHP `crc32($data)`: an unsigned 32-bit number. `hash('crc32b', $data)` is `format!("{:08x}", php::crc32(data))`.
pub fn crc32(data: impl AsRef<[u8]>) -> u32 {
  CRC32.checksum(data.as_ref())
}

/// PHP `hash_equals($known, $user)`: compares in constant time. Strings of different lengths are not equal.
pub fn hash_equals(known: &str, user: &str) -> bool {
  bool::from(known.as_bytes().ct_eq(user.as_bytes()))
}

#[cfg(test)]
mod tests {
  use base64::Engine;
  use base64::engine::general_purpose::STANDARD;
  use serde_json::Value;

  use super::*;

  const GOLDEN: &str = include_str!("../../../tests/fixtures/golden/hash_url.json");

  #[test]
  fn every_golden_hash_matches_php() {
    let cases: Vec<Value> = serde_json::from_str(GOLDEN).expect("the golden file is JSON");
    let mut checked = 0;
    for case in &cases {
      let args: Vec<&str> = case["args"].as_array().expect("args").iter().filter_map(Value::as_str).collect();
      let got = match case["fn"].as_str().expect("a function name") {
        "md5_hex" => Value::from(md5_hex(args[0])),
        "sha1_hex" => Value::from(sha1_hex(args[0])),
        "sha256_hex" => Value::from(sha256_hex(args[0])),
        "hmac_sha256_hex" => Value::from(hmac_sha256_hex(args[0], args[1])),
        "crc32" => Value::from(crc32(args[0])),
        "crc32b_hex" => Value::from(format!("{:08x}", crc32(args[0]))),
        "hash_equals" => Value::from(hash_equals(args[0], args[1])),
        // The table of the module says that the base64 crate matches PHP. This case proves it.
        "base64_encode" => Value::from(STANDARD.encode(args[0])),
        _ => continue,
      };
      assert_eq!(got, case["out"], "{} {}", case["fn"], case["args"]);
      checked += 1;
    }
    assert!(checked > 80, "the golden file lost cases: {checked}");
  }
}
