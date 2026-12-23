import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { DashboardTabs } from './DashboardTabs';
import { addDashboard, renameDashboard } from '../_lib/layout';
import { defaultDoc } from '../_lib/registry';
import type { BoardDoc } from '../_lib/types';

const noop = () => undefined;
const render = (doc: BoardDoc, editing = false) => renderToStaticMarkup(createElement(DashboardTabs, {
  doc, editing, onSelect: noop, onAdd: noop, onRename: noop, onRemove: noop,
}));

describe('DashboardTabs', () => {
  it('is hidden for a single dashboard nobody has named', () => {
    expect(render(defaultDoc())).toBe('');
  });

  it('shows a name the visitor chose, a second dashboard, and the controls while editing', () => {
    expect(render(renameDashboard(defaultDoc(), 'd_main', 'عملي'))).toContain('عملي');
    expect(render(addDashboard(defaultDoc(), 'لوحة جديدة'))).toContain('الرئيسية');
    expect(render(defaultDoc(), true)).toContain('إعادة تسمية');
  });
});
