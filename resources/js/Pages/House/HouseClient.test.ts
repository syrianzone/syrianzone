import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import HouseClient from './HouseClient';

it('shows no numbers before the archive has been read', () => {
    const html = renderToStaticMarkup(createElement(HouseClient, { initialData: [], initialHeaders: [], initialMode: 'voters' }));

    expect(html).toContain('الإجمالي');
    expect(html).not.toMatch(/>0(\.0%)?</);
    expect(html).not.toContain('عرض 0 سجل');
    expect(html).not.toContain('لا توجد بيانات مطابقة');
});
