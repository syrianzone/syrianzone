import { expect, test } from 'bun:test';
import icons from '../../../resources/data/project-icons.json';
import tokens from '../../../resources/og/tokens.json';
import { projectIconXml } from './graphics-model';

test('resolves every shared project drawing in both native themes without browser CSS', () => {
  for (const name of Object.keys(icons.icons)) for (const mode of ['light', 'dark'] as const) {
    const xml = projectIconXml(name, mode, '#123456');
    expect(xml).toContain('<svg');
    expect(xml).toContain('viewBox=');
    expect(xml).not.toMatch(/class=|currentColor|var\(|dark:/);
    expect(xml).toContain('</svg>');
  }
});
test('preserves theme-specific drawing colors, opacity and aliases', () => {
  expect(projectIconXml('answers', 'light', '#123456')).toContain('fill="#8E5D9D" fill-opacity="0.15"');
  expect(projectIconXml('answers', 'dark', '#123456')).toContain('fill="#CE9BDF" fill-opacity="0.15"');
  expect(projectIconXml('answers', 'light', '#123456')).toContain(`fill="${tokens.light.node}"`);
  expect(projectIconXml('answers', 'dark', '#123456')).toContain(`fill="${tokens.dark.node}"`);
  expect(projectIconXml('games', 'dark', '#123456')).not.toContain('fill="#123456"');
  expect(projectIconXml('places', 'light', '#123456')).toBe(projectIconXml('mishwar', 'light', '#123456'));
  expect(() => projectIconXml('not-a-project', 'light', '#123456')).toThrow();
});
