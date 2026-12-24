import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { CURRENCY_FACTS } from '@/Domain/currency/facts';
import { BanknoteGallery } from './BanknoteGallery';
import { CommonAmountsTable } from './CommonAmountsTable';
import { ConverterCard } from './ConverterCard';
import { PaymentBreakdown } from './PaymentBreakdown';

const noop = () => undefined;

function converter(direction: 'old-to-new' | 'new-to-old'): string {
    return renderToStaticMarkup(
        <ConverterCard amountInput="10000" direction={direction} onAmountChange={noop} onDirectionChange={noop} />,
    );
}

describe('currency converter card', () => {
    it('names the units in correct Arabic', () => {
        const oldToNew = converter('old-to-new');
        expect(oldToNew).toContain('المبلغ بالليرة السورية القديمة');
        expect(oldToNew).toContain('>النتيجة</p>');
        expect(converter('new-to-old')).toContain('المبلغ بالليرة السورية الجديدة');
        expect(oldToNew).not.toContain('بالـ');
    });

    it('tints and outlines the selected direction in the theme colour, not the card colour it sits on', () => {
        const triggers = converter('old-to-new').match(/<button[^>]*role="tab"[^>]*>/g) ?? [];
        expect(triggers).toHaveLength(2);
        for (const trigger of triggers) {
            expect(trigger).toContain('data-[state=active]:bg-primary/15');
            expect(trigger).toContain('data-[state=active]:border-primary/50');
            expect(trigger).not.toContain('data-[state=active]:bg-card');
        }
    });
});

describe('note counts', () => {
    it('agree with the number in the common-amounts table', () => {
        const html = renderToStaticMarkup(
            <CommonAmountsTable commonAmountsOld={[25000, 500000, 1000000]} onSelectOldAmount={noop} />,
        );
        expect(html).toContain('(ورقتان)');
        expect(html).toContain('(10 أوراق)');
        expect(html).toContain('(20 ورقة)');
    });

    it('says one note without the digit, like Arabic says two', () => {
        const table = renderToStaticMarkup(<CommonAmountsTable commonAmountsOld={[1000]} onSelectOldAmount={noop} />);
        expect(table).toContain('(ورقة واحدة)');
        expect(table).not.toContain('(1 ورقة)');
        const pay = renderToStaticMarkup(<PaymentBreakdown newAmount={100} />);
        expect(pay).toContain('ورقة نقدية واحدة');
        expect(pay).toContain('إجمالي الأوراق المطلوبة: ورقة واحدة (1 × فئة 100 ليرة).');
    });

    it('keeps each "count × note" and the bracketed total whole when a narrow cell wraps', () => {
        const html = renderToStaticMarkup(
            <CommonAmountsTable commonAmountsOld={[25000, 500000]} onSelectOldAmount={noop} />,
        );
        expect(html).toContain('<span class="whitespace-nowrap">1 × 200</span> + <span class="whitespace-nowrap">1 × 50</span>');
        expect(html).toMatch(/<span class="whitespace-nowrap[^"]*">\(ورقتان\)<\/span>/);
        expect(html).toMatch(/<span class="whitespace-nowrap[^"]*">\(10 أوراق\)<\/span>/);
    });

    it('agree with the number in the payment breakdown', () => {
        const pay = (amount: number) => renderToStaticMarkup(<PaymentBreakdown newAmount={amount} />);
        expect(pay(250)).toContain('ورقتان نقديتان');
        expect(pay(30)).toContain('3 أوراق نقدية');
        expect(pay(30)).toContain('إجمالي الأوراق المطلوبة: 3 أوراق (3 × فئة 10 ليرات).');
        expect(pay(10000)).toContain('20 ورقة نقدية');
    });

    it('words what cannot be paid in notes the same way', () => {
        const pay = (amount: number) => renderToStaticMarkup(<PaymentBreakdown newAmount={amount} />);
        expect(pay(15)).toContain('10 ليرات جديدة');
        expect(pay(15)).toContain('5 ليرات جديدة');
        expect(pay(5)).toContain('لا يمكن دفع 5 ليرات جديدة بالأوراق');
        expect(pay(5)).not.toContain('5 ليرة');
        expect(pay(12.5)).toContain('2.5 ليرة جديدة');
    });
});

function gallery(): string {
    return renderToStaticMarkup(
        <BanknoteGallery
            newDenominations={CURRENCY_FACTS.new_denominations}
            oldDenominations={CURRENCY_FACTS.old_denominations}
            denominationsNote=""
            denominationsNoteSourceUrl="https://example.test"
        />,
    );
}

describe('banknote gallery', () => {
    it('words each old note’s value in new money correctly', () => {
        const html = gallery();
        expect(html).toContain('تعادل 10 ليرات جديدة');
        expect(html).toContain('تعادل ليرتين جديدتين');
        expect(html).toContain('تعادل 50 قرشاً');
        expect(html).toContain('تعادل ليرة جديدة واحدة');
        expect(html).not.toMatch(/تعادل (1|2|5|10) ليرة/);
        expect(html).toContain('>10 ليرات سورية جديدة<');
    });

    it('lines the cards of a row up on shared rows, with no empty strip under notes with one face', () => {
        const notes = [...CURRENCY_FACTS.new_denominations, ...CURRENCY_FACTS.old_denominations];
        const html = gallery();
        expect(html.match(/class="[^"]*row-span-3 grid[^"]*grid-rows-subgrid/g)).toHaveLength(notes.length);
        expect(html.match(/class="mt-2\.5 /g)).toHaveLength(notes.filter((note) => note.back_image).length);
    });
});

describe('result box', () => {
    const result = (amountInput: string, direction: 'old-to-new' | 'new-to-old') => {
        const html = renderToStaticMarkup(
            <ConverterCard amountInput={amountInput} direction={direction} onAmountChange={noop} onDirectionChange={noop} />,
        );
        return html.slice(html.indexOf('role="status"'));
    };

    it('centres the result and its copy button in one column', () => {
        const html = result('10000', 'old-to-new');
        expect(html).toMatch(/^role="status"[^>]*class="[^"]*text-center/);
        expect(html).toMatch(/class="flex flex-col items-center[^"]*"/);
        expect(html).toContain('>النتيجة</p>');
        expect(html).toContain('100 <span');
        expect(html).toContain('نسخ النتيجة');
    });

    it('shows only the result, not the amount that was typed', () => {
        const html = result('10000', 'old-to-new');
        expect(html).not.toContain('10,000');
        expect(html).not.toContain('ليرة سورية قديمة');
    });

    it('labels the result in one word and names the old lira after the number', () => {
        const html = result('100', 'new-to-old');
        expect(html).toContain('>النتيجة</p>');
        expect(html).not.toContain('النتيجة ب');
        expect(html).toMatch(/10,000 <span[^>]*>ليرة سورية قديمة<\/span>/);
        expect(html).toContain('10,000 <span');
    });

    it('says ليرات after 3 to 10 and keeps the digits of any amount', () => {
        expect(result('1000', 'old-to-new')).toMatch(/>10 <span[^>]*>ليرات سورية جديدة<\/span>/);
        expect(result('200', 'old-to-new')).toMatch(/>2 <span[^>]*>ليرة سورية جديدة<\/span>/);
        expect(result('1100', 'old-to-new')).toMatch(/>11 <span[^>]*>ليرة سورية جديدة<\/span>/);
    });

    it('shows a dash for input it cannot read', () => {
        expect(result('abc', 'old-to-new').match(/>— <span/g)).toHaveLength(1);
    });
});

describe('common amounts table', () => {
    it('centres the action header and its buttons in the same column', () => {
        const html = renderToStaticMarkup(
            <CommonAmountsTable commonAmountsOld={[1000, 25000]} onSelectOldAmount={noop} />,
        );
        const header = html.match(/<th[^>]*>(?:(?!<\/th>).)*إجراء/)?.[0] ?? '';
        const actionCells = (html.match(/<td[^>]*>(?:(?!<\/td>).)*تطبيق/g) ?? []).map((cell) => cell.slice(0, cell.indexOf('>')));
        expect(header).toMatch(/class="[^"]*text-center/);
        expect(header).not.toMatch(/text-end/);
        expect(actionCells).toHaveLength(2);
        for (const cell of actionCells) {
            expect(cell).toMatch(/text-center/);
            expect(cell).not.toMatch(/text-end/);
        }
    });
});
