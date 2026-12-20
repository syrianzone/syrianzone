import { api as client, API_V1, type ApiEnvelope } from '@/Lib/api';
import type { paths } from '@/types/api.generated';

/**
 * The compass admin's two catalogues: alignment figures and personas. Each row
 * is created, edited, toggled and deleted by these routes only.
 */

const FIGURES = `${API_V1}/admin/compass/figures`;
const PERSONAS = `${API_V1}/admin/compass/personas`;

export type CompassUploadedImage = NonNullable<
  paths['/v1/admin/compass/figures/upload-image']['post']['responses'][200]['content']['application/json']['data']
>;

export const compassAdminApi = {
  async uploadFigureImage(file: File): Promise<CompassUploadedImage> {
    const form = new FormData();
    form.append('image', file);
    return (await client.post<ApiEnvelope<CompassUploadedImage>>(`${FIGURES}/upload-image`, form)).data;
  },

  saveFigure(id: number | string | null, payload: unknown): Promise<unknown> {
    return id ? client.put(`${FIGURES}/${id}`, payload) : client.post(FIGURES, payload);
  },

  toggleFigure(id: number | string): Promise<unknown> {
    return client.patch(`${FIGURES}/${id}/toggle`);
  },

  removeFigure(id: number | string): Promise<void> {
    return client.delete(`${FIGURES}/${id}`);
  },

  savePersona(id: number | string | null, payload: unknown): Promise<unknown> {
    return id ? client.put(`${PERSONAS}/${id}`, payload) : client.post(PERSONAS, payload);
  },

  togglePersona(id: number | string): Promise<unknown> {
    return client.patch(`${PERSONAS}/${id}/toggle`);
  },

  removePersona(id: number | string): Promise<void> {
    return client.delete(`${PERSONAS}/${id}`);
  },
};
