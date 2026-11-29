import { describe, expect, it } from 'vitest';
import { toFormData } from './useJsonForm';

// The multipart encoding Laravel reads, for an admin form that uploads a file.
describe('toFormData', () => {
  it('nests objects and lists as Laravel keys, and encodes booleans and nulls', () => {
    const file = new File(['x'], 'logo.png', { type: 'image/png' });
    const form = toFormData({
      name: 'دمشق',
      is_active: true,
      hidden: false,
      description: null,
      image_file: file,
      socials: { x: 'https://x.com/a', telegram: '' },
      tags: ['a', 'b'],
      skipped: undefined,
    });

    expect(form.get('name')).toBe('دمشق');
    expect(form.get('is_active')).toBe('1');
    expect(form.get('hidden')).toBe('0');
    expect(form.get('description')).toBe('');
    expect(form.get('image_file')).toBeInstanceOf(File);
    expect(form.get('socials[x]')).toBe('https://x.com/a');
    expect(form.get('socials[telegram]')).toBe('');
    expect(form.get('tags[1]')).toBe('b');
    expect(form.has('skipped')).toBe(false);
  });
});
