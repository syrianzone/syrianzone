import { api as client, API_V1, dataOf, type ApiEnvelope } from '@/Lib/api';

/** The account endpoints the dashboard owns: nothing else edits the profile. */
export const accountApi = {
  uploadAvatar(file: File): Promise<{ avatar_url: string }> {
    const form = new FormData();
    form.append('avatar', file);
    // dataOf also reads the bare body the previous release's container
    // answers during a deploy (ADR-0003).
    return client
      .post<ApiEnvelope<{ avatar_url: string }> | { avatar_url: string }>(`${API_V1}/account/avatar`, form)
      .then(dataOf);
  },

  updateProfile(input: { name: string; email: string }): Promise<unknown> {
    return client.patch(`${API_V1}/account`, input);
  },

  deleteAccount(): Promise<unknown> {
    return client.delete(`${API_V1}/account`);
  },
};
