import React from 'react';

/**
 * Matches embedded LTR spans inside Arabic RTL prose:
 * - international phone numbers (+963 991 004 218)
 * - full URLs without trailing sentence punctuation
 * - ISO dates (2026-05-01) and integer/decimal percentages (12.5%, 100%)
 * - email addresses (support@apple.com) and Telegram/social handles (@aman_help)
 * - domains/paths and filenames (www.shamcash.sy, t.me/shamcashapp, WhatsApp_Gold_2026.apk)
 * - standalone domain suffixes (.com, .org, .gov.sy)
 * - Latin words/phrases/acronyms (Apple ID, Wi-Fi, OTP, CVV, BIN Lookup)
 */
const LTR_TOKEN_REGEX =
  /(\+\d[\d\s-]{5,}\d|https?:\/\/[^\s،؛)»"]*[^\s،؛)»".,!?:]|\b\d{4}-\d{2}-\d{2}\b|\b\d+(?:\.\d+)?%|[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+|(?<![A-Za-z0-9._%+-])@[A-Za-z][A-Za-z0-9_]*(?:\.[A-Za-z0-9_]+)*|(?:www\.)?[A-Za-z0-9][A-Za-z0-9_-]*(?:\.[A-Za-z0-9_-]+)*\.[A-Za-z]{2,}(?:\/[A-Za-z0-9._~:/?#[\]@!$&'()*+,;=-]*[A-Za-z0-9_~/#@$&*+=-])?|(?<![A-Za-z0-9])\.[a-z]{2,}(?:\.[a-z]{2,})*(?![A-Za-z0-9])|\b[A-Za-z][A-Za-z0-9_+-]*(?:\.[A-Za-z0-9_+-]+)*(?:\s+[A-Za-z0-9_+-]+(?:\.[A-Za-z0-9_+-]+)*)*)/g;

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
