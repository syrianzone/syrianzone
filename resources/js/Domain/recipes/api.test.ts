import { afterEach, describe, expect, it, vi } from 'vitest';
import { api as httpClient } from '@/Lib/api';
import { buildRecipeFormData, recipesApi } from './api';
import {
  formatIngredientLine,
  formatRecipeCount,
  formatTimeNeeded,
  isDisplayableCity,
  toWesternDigits,
} from './formatters';
import { cityRarityTone, recipeDifficultyWeight } from './rarity';
import type { RecipeFormPayload } from './types';

describe('recipesApi endpoints and serialization', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('calls public recipe browse and detail routes with expected verbs and paths', async () => {
    const getSpy = vi.spyOn(httpClient, 'get').mockResolvedValue({
      data: [],
      meta: { pagination: { current_page: 1, last_page: 1, per_page: 12, total: 0 } },
    });

    await recipesApi.list({ q: 'كبة', city: 'aleppo', page: 2 });
    expect(getSpy).toHaveBeenCalledWith('/api/v1/recipes', {
      params: { q: 'كبة', city: 'aleppo', page: 2 },
    });

    getSpy.mockResolvedValueOnce({ data: { id: 1, name: 'كبة حلبية', slug: 'kibbeh' } });
    await recipesApi.show('كبة حلبية');
    expect(getSpy).toHaveBeenLastCalledWith(
      `/api/v1/recipes/${encodeURIComponent('كبة حلبية')}`,
    );
  });

  it('sends clean JSON on create/update when no image File is attached', async () => {
    const postSpy = vi.spyOn(httpClient, 'post').mockResolvedValue({ data: { id: 10 } });
    const putSpy = vi.spyOn(httpClient, 'put').mockResolvedValue({ data: { id: 10 } });

    const payload: RecipeFormPayload = {
      name: 'شيش برك',
      difficulty: 'متوسطة',
      steps: [{ name: null, items: ['نعجن العجينة'] }],
      ingredients: [{ name: null, items: [{ name: 'طحين', amount: '2', unit: 'كوب' }] }],
      tag_ids: [1, 2],
      status: 'pending',
    };

    await recipesApi.create(payload);
    expect(postSpy).toHaveBeenCalledWith('/api/v1/recipes', expect.objectContaining({ name: 'شيش برك' }));

    await recipesApi.update(10, { ...payload, change_summary: 'تعديل الكمية', remove_image: true });
    expect(putSpy).toHaveBeenCalledWith(
      '/api/v1/recipes/10',
      expect.objectContaining({ name: 'شيش برك', change_summary: 'تعديل الكمية', remove_image: true }),
    );
  });

  it('builds bracketed FormData and uses POST + _method=PUT on update when an image File is attached', async () => {
    const postSpy = vi.spyOn(httpClient, 'post').mockResolvedValue({ data: { id: 11 } });
    const file = new File(['img-bytes'], 'dish.webp', { type: 'image/webp' });

    const payload: RecipeFormPayload = {
      name: 'محاشي شامية',
      difficulty: 'صعبة',
      recipe_city_id: 3,
      is_anonymous: true,
      time_needed: [{ label: 'التحضير', value: '45 دقيقة' }],
      steps: [{ name: 'الحشوة', items: ['نغسل الأرز'] }],
      ingredients: [
        {
          name: 'الحشوة',
          items: [{ name: 'أرز قصير', amount: '2', unit: 'كوب', descriptor: 'منقوع' }],
        },
      ],
      tag_ids: [4, 7],
      image: file,
      remove_image: false,
    };

    const createForm = buildRecipeFormData(payload, false);
    expect(createForm.get('_method')).toBeNull();
    expect(createForm.get('is_anonymous')).toBe('1');
    expect(createForm.get('remove_image')).toBe('0');
    expect(createForm.get('time_needed[0][label]')).toBe('التحضير');
    expect(createForm.get('time_needed[0][value]')).toBe('45 دقيقة');
    expect(createForm.get('steps[0][name]')).toBe('الحشوة');
    expect(createForm.get('steps[0][items][0]')).toBe('نغسل الأرز');
    expect(createForm.get('ingredients[0][name]')).toBe('الحشوة');
    expect(createForm.get('ingredients[0][items][0][name]')).toBe('أرز قصير');
    expect(createForm.get('ingredients[0][items][0][amount]')).toBe('2');
    expect(createForm.get('ingredients[0][items][0][unit]')).toBe('كوب');
    expect(createForm.get('ingredients[0][items][0][descriptor]')).toBe('منقوع');
    expect(createForm.get('tag_ids[0]')).toBe('4');
    expect(createForm.get('tag_ids[1]')).toBe('7');
    expect(createForm.get('image')).toBeInstanceOf(File);

    await recipesApi.update(11, payload);
    expect(postSpy).toHaveBeenCalledTimes(1);
    const [url, sentBody] = postSpy.mock.calls[0];
    expect(url).toBe('/api/v1/recipes/11');
    expect(sentBody).toBeInstanceOf(FormData);
    expect((sentBody as FormData).get('_method')).toBe('PUT');

    // Empty arrays during multipart upload serialize explicit '[]' markers so clears persist.
    const clearForm = buildRecipeFormData({
      name: 'وصفة بدون وسوم',
      difficulty: 'سهلة',
      steps: [{ name: null, items: ['خطوة'] }],
      ingredients: [],
      tag_ids: [],
      time_needed: [],
      anonymous_author_id: null,
      image: new File(['img'], 'dish.jpg', { type: 'image/jpeg' }),
    });
    expect(clearForm.get('tag_ids')).toBe('[]');
    expect(clearForm.get('ingredients')).toBe('[]');
    expect(clearForm.get('time_needed')).toBe('[]');
    expect(clearForm.get('anonymous_author_id')).toBe('');
  });

  it('routes list, meal-plan, report, and admin calls to the expected endpoints', async () => {
    const getSpy = vi.spyOn(httpClient, 'get').mockResolvedValue({ data: [], included: {} });
    const postSpy = vi.spyOn(httpClient, 'post').mockResolvedValue({ data: {} });
    const putSpy = vi.spyOn(httpClient, 'put').mockResolvedValue({ data: {} });
    const delSpy = vi.spyOn(httpClient, 'delete').mockResolvedValue({ data: null });

    await recipesApi.toggleRecipeInList(5, 99);
    expect(postSpy).toHaveBeenCalledWith('/api/v1/recipe-lists/5/toggle-recipe', { recipe_id: 99 });

    await recipesApi.randomFillMealPlan(8, { meal_type: 'iftar', city_slug: 'damascus' });
    expect(postSpy).toHaveBeenCalledWith('/api/v1/meal-plans/8/random-fill', {
      meal_type: 'iftar',
      city_slug: 'damascus',
    });

    await recipesApi.submitReport({
      reportable_type: 'recipe',
      reportable_id: 12,
      type: 'content_issue',
      message: 'كمية الملح غير واضحة',
    });
    expect(postSpy).toHaveBeenCalledWith('/api/v1/recipe-reports', {
      reportable_type: 'recipe',
      reportable_id: 12,
      type: 'content_issue',
      message: 'كمية الملح غير واضحة',
    });

    await recipesApi.adminRejectRecipe(3, 'المكونات ناقصة');
    expect(postSpy).toHaveBeenCalledWith('/api/v1/admin/recipes/3/reject', { reason: 'المكونات ناقصة' });

    await recipesApi.adminUpdateReport(6, { status: 'fixed', admin_reply: 'تم التصحيح' });
    expect(putSpy).toHaveBeenCalledWith('/api/v1/admin/recipes/reports/6', {
      status: 'fixed',
      admin_reply: 'تم التصحيح',
    });

    await recipesApi.adminAiModels();
    expect(getSpy).toHaveBeenCalledWith('/api/v1/admin/recipes/ai/models');

    await recipesApi.adminDeleteTag(4);
    expect(delSpy).toHaveBeenCalledWith('/api/v1/admin/recipes/tags/4');
  });
});

describe('recipes formatters and rarity helpers', () => {
  it('converts Arabic-Indic and Persian digits to Western 0-9', () => {
    expect(toWesternDigits('٢٥ دقيقة و ٣٠ ثانية')).toBe('25 دقيقة و 30 ثانية');
    expect(toWesternDigits('۴۵')).toBe('45');
  });

  it('formats time_needed entries and ingredient lines cleanly', () => {
    expect(formatTimeNeeded([{ label: 'الوقت الكلي', value: '٣٠ دقيقة' }])).toBe('30 دقيقة');
    expect(
      formatTimeNeeded([
        { label: 'التحضير', value: '١٥ دقيقة' },
        { label: 'الطبخ', value: '٤٥ دقيقة' },
      ]),
    ).toBe('التحضير: 15 دقيقة · الطبخ: 45 دقيقة');
    expect(
      formatIngredientLine({ name: 'بقدونس', amount: '٢', unit: 'باقة', descriptor: 'مفروم ناعم' }),
    ).toBe('2 باقة بقدونس (مفروم ناعم)');
  });

  it('formats Arabic recipe counts with Western digits and hides generic city', () => {
    expect(formatRecipeCount(0)).toBe('لا توجد وصفات');
    expect(formatRecipeCount(1)).toBe('وصفة واحدة');
    expect(formatRecipeCount(2)).toBe('وصفتان');
    expect(formatRecipeCount(3)).toBe('3 وصفات');
    expect(formatRecipeCount(12)).toBe('12 وصفة');
    expect(formatRecipeCount(105)).toBe('105 وصفات');

    expect(isDisplayableCity(null)).toBe(false);
    expect(isDisplayableCity({ id: 1, name: 'غير محدد', slug: 'general', governorate_id: null })).toBe(false);
    expect(isDisplayableCity({ id: 2, name: 'حلب', slug: 'aleppo', governorate_id: 'aleppo' })).toBe(true);
  });

  it('returns token-only rarity tiers and difficulty weights', () => {
    expect(cityRarityTone(2).tier).toBe('rare');
    expect(cityRarityTone(35).tier).toBe('abundant');
    expect(recipeDifficultyWeight('سهلة جداً')).toBe(1);
    expect(recipeDifficultyWeight('صعبة جداً')).toBe(5);
  });
});
