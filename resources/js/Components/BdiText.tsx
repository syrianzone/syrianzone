import React from 'react';

/**
 * Matches embedded LTR spans inside Arabic RTL prose:
 * - international phone numbers (+963 991 004 218)
 * - URLs, domains, Telegram handles, and APK/filenames
 * - ISO dates (2026-05-01) and percentages (85%, 100%)
 * - Latin words/phrases/acronyms (Apple ID, Wi-Fi, OTP, CVV, BIN Lookup)
 */
const LTR_TOKEN_REGEX =
  /(\+\d[\d\s-]{5,}\d|https?:\/\/[^\s،؛)»"]+|(?:www\.)?[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+(?:\/[A-Za-z0-9._~:/?#[\]@!$&'()*+,;=-]*)?|\b\d{4}-\d{2}-\d{2}\b|\b\d+(?:\.\d+)?%|\b[A-Za-z][A-Za-z0-9._+-]*(?:\s+[A-Za-z0-9._+-]+)*)/g;

export interface BdiTextProps {
  text: string;
}

/**
 * Isolates embedded Latin tokens, URLs, phone numbers, dates, and percentages
 * inside `<bdi dir="ltr">` so Arabic RTL sentences render in the right order.
 */
export default function BdiText({ text }: BdiTextProps) {
  const parts = text.split(LTR_TOKEN_REGEX);
  return (
    <>
      {parts.map((part, idx) =>
        idx % 2 === 1 ? (
          <bdi key={idx} dir="ltr">
            {part}
          </bdi>
        ) : (
          <React.Fragment key={idx}>{part}</React.Fragment>
        ),
      )}
    </>
  );
}
