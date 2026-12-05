import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import BdiText from './BdiText';

function renderBdi(text: string): string {
  return renderToStaticMarkup(<BdiText text={text} />);
}

describe('BdiText', () => {
  it('isolates Telegram handles including their leading @ without trailing punctuation', () => {
    expect(renderBdi('تواصل عبر @aman_help أو دعمنا في @shamcashapp.')).toBe(
      'تواصل عبر <bdi dir="ltr">@aman_help</bdi> أو دعمنا في <bdi dir="ltr">@shamcashapp</bdi>.',
    );
  });

  it('keeps decimal and integer percentages whole inside one LTR isolate', () => {
    expect(renderBdi('بلغت النسبة 12.5% في الاختبار و 100% نجاح.')).toBe(
      'بلغت النسبة <bdi dir="ltr">12.5%</bdi> في الاختبار و <bdi dir="ltr">100%</bdi> نجاح.',
    );
  });

  it('keeps leading dots on standalone domain suffixes while excluding sentence-ending periods', () => {
    expect(renderBdi('الرسمي ينتهي بـ shamcash.sy وليس .com أو .org.')).toBe(
      'الرسمي ينتهي بـ <bdi dir="ltr">shamcash.sy</bdi> وليس <bdi dir="ltr">.com</bdi> أو <bdi dir="ltr">.org</bdi>.',
    );
    expect(renderBdi('نطاق حكومي ينتهي بـ .gov.sy.')).toBe(
      'نطاق حكومي ينتهي بـ <bdi dir="ltr">.gov.sy</bdi>.',
    );
  });

  it('isolates URLs, domains with paths, emails, phones, dates, filenames, and Latin acronyms', () => {
    expect(renderBdi('القناة الرسمية هي t.me/shamcashapp (وليس shamcashpay.com).')).toBe(
      'القناة الرسمية هي <bdi dir="ltr">t.me/shamcashapp</bdi> (وليس <bdi dir="ltr">shamcashpay.com</bdi>).',
    );
    expect(renderBdi('الرابط https://shamcashpay.com/visa-activate.')).toBe(
      'الرابط <bdi dir="ltr">https://shamcashpay.com/visa-activate</bdi>.',
    );
    expect(renderBdi('اتصل على +963 991 004 218 في 2026-05-01 أو راسل support@apple.com.')).toBe(
      'اتصل على <bdi dir="ltr">+963 991 004 218</bdi> في <bdi dir="ltr">2026-05-01</bdi> أو راسل <bdi dir="ltr">support@apple.com</bdi>.',
    );
    expect(renderBdi('ملف WhatsApp_Gold_2026.apk و Apple ID و Wi-Fi و OTP.')).toBe(
      'ملف <bdi dir="ltr">WhatsApp_Gold_2026.apk</bdi> و <bdi dir="ltr">Apple ID</bdi> و <bdi dir="ltr">Wi-Fi</bdi> و <bdi dir="ltr">OTP</bdi>.',
    );
  });
});
