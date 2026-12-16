//! CSV as PHP reads it with the separator `,`, the enclosure `"` and the escape `\`, the settings of every call in
//! the app. A port of `php_fgetcsv`: a quote in a quoted field is doubled, a backslash keeps the character after it
//! (and stays in the field), text after the closing quote joins the field, and a quoted field can span lines.
//!
//! Golden values: `tests/fixtures/golden/csv.json`, written by `porting/golden/csv.php`.

const DELIMITER: u8 = b',';
const ENCLOSURE: u8 = b'"';
const ESCAPE: u8 = b'\\';

/// The length of a line without its one line ending (`\r\n`, `\n` or `\r`).
fn content_len(line: &[u8]) -> usize {
  match line {
    [rest @ .., b'\r', b'\n'] => rest.len(),
    [rest @ .., b'\n' | b'\r'] => rest.len(),
    _ => line.len(),
  }
}

/// The C `isspace`.
fn is_c_space(byte: u8) -> bool {
  matches!(byte, b' ' | b'\t' | b'\n' | 0x0B | 0x0C | b'\r')
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum Quoted {
  Text,
  /// After the escape character: the next byte is text.
  Escaped,
  /// After an enclosure: a second one is a quote in the text, anything else ends the quoted part.
  Closing,
}

/// Reads the record that starts at `lines[*next]` and moves `next` past its lines. `single` is `str_getcsv`, which
/// has no next line for an open quote.
fn record(lines: &[&[u8]], next: &mut usize, single: bool) -> Vec<String> {
  let mut line = lines[*next];
  *next += 1;
  let mut limit = content_len(line);
  let mut fields = Vec::new();
  let mut at = 0;
  loop {
    // Whitespace before an opening quote is not part of the field.
    if at < limit {
      let mut ahead = at;
      while ahead < line.len() && line[ahead] != DELIMITER && is_c_space(line[ahead]) {
        ahead += 1;
      }
      if ahead < limit && line[ahead] == ENCLOSURE {
        at = ahead;
      }
    }
    if fields.is_empty() && at == limit {
      // PHP gives `[null]` for an empty line.
      fields.push(String::new());
      break;
    }

    let mut field: Vec<u8> = Vec::new();
    let quoted = at < limit && line[at] == ENCLOSURE;
    if quoted {
      at += 1;
      let mut state = Quoted::Text;
      loop {
        if at >= limit {
          if state == Quoted::Closing {
            break;
          }
          // The quote is still open: the line ending is text, and the field goes on in the next line.
          field.extend_from_slice(&line[limit..]);
          if single || *next >= lines.len() {
            break;
          }
          line = lines[*next];
          *next += 1;
          limit = content_len(line);
          at = 0;
          state = Quoted::Text;
          continue;
        }
        let byte = line[at];
        match state {
          Quoted::Escaped => {
            field.push(byte);
            state = Quoted::Text;
          }
          Quoted::Closing if byte != ENCLOSURE => break,
          Quoted::Closing => {
            field.push(ENCLOSURE);
            state = Quoted::Text;
          }
          Quoted::Text if byte == ENCLOSURE => state = Quoted::Closing,
          Quoted::Text => {
            if byte == ESCAPE {
              state = Quoted::Escaped;
            }
            field.push(byte);
          }
        }
        at += 1;
      }
    }
    while at < limit && line[at] != DELIMITER {
      field.push(line[at]);
      at += 1;
    }
    if !quoted {
      field.truncate(content_len(&field));
    }
    let delimiter_follows = at < limit;
    if delimiter_follows {
      at += 1;
    }
    fields.push(String::from_utf8_lossy(&field).into_owned());
    if at >= limit {
      if delimiter_follows {
        fields.push(String::new());
      }
      break;
    }
  }

  fields
}

/// PHP `str_getcsv($line)`: the fields of one line. An empty line gives one empty field, where PHP gives `[null]`.
pub fn str_getcsv(line: &str) -> Vec<String> {
  record(&[line.as_bytes()], &mut 0, true)
}

/// Every row that `while (($row = fgetcsv($handle)) !== false)` reads from a file with this text. An empty line is
/// a row with one empty field (PHP: `[null]`), and a quoted field keeps its line breaks.
pub fn csv_rows(text: &str) -> Vec<Vec<String>> {
  let lines: Vec<&[u8]> = text.as_bytes().split_inclusive(|byte| *byte == b'\n').collect();
  let mut rows = Vec::new();
  let mut next = 0;
  while next < lines.len() {
    rows.push(record(&lines, &mut next, false));
  }

  rows
}

#[cfg(test)]
mod tests {
  use serde_json::Value;

  use super::super::hash::md5_hex;
  use super::super::json::{JsonFlags, json_encode};
  use super::*;

  const GOLDEN: &str = include_str!("../../../tests/fixtures/golden/csv.json");
  const HOUSE_MEMBERS: &str = include_str!("../../../../database/seeders/data/house_members_2026.csv");

  #[test]
  fn every_golden_case_matches_php() {
    let cases: Vec<Value> = serde_json::from_str(GOLDEN).expect("the golden file is JSON");
    let mut checked = 0;
    for case in &cases {
      let input = case["args"][0].as_str().expect("a string argument");
      let got = match case["fn"].as_str().expect("a function name") {
        "str_getcsv" => serde_json::json!(str_getcsv(input)),
        "csv_rows" => serde_json::json!(csv_rows(input)),
        _ => continue,
      };
      assert_eq!(got, case["out"], "{} {:?}", case["fn"], input);
      checked += 1;
    }
    assert!(checked > 600, "the golden file lost cases: {checked}");
  }

  #[test]
  fn the_house_members_file_reads_as_php_reads_it() {
    let cases: Vec<Value> = serde_json::from_str(GOLDEN).expect("the golden file is JSON");
    let php = &cases.iter().find(|case| case["fn"] == "csv_file").expect("the file case")["out"];
    let rows = csv_rows(HOUSE_MEMBERS);
    assert_eq!(Value::from(rows.len()), php["rows"]);
    let flags = JsonFlags::UNESCAPED_UNICODE | JsonFlags::UNESCAPED_SLASHES;
    assert_eq!(Value::from(md5_hex(json_encode(&serde_json::json!(rows), flags))), php["md5"]);
  }
}
