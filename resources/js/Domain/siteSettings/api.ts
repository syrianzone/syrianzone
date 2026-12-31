import { API_V1 } from '@/Lib/api';
import { adminWrite, type SubmitOptions } from '@/Lib/useJsonForm';
import type { SitePopup } from '@/Domain/settings/popup';
import type { SiteNavigationConfig } from '@/Lib/siteLinks';
import type { paths } from '@/types/api.generated';

/**
 * Admin writes for site-wide settings managed in the console: the homepage
 * popup banner and the navigation / section directory configuration.
 */

const ADMIN_SITE_POPUP = `${API_V1}/admin/site-popup`;
const ADMIN_NAVIGATION = `${API_V1}/admin/navigation`;

export type AdminSitePopupResponse = NonNullable<
  paths['/v1/admin/site-popup']['put']['responses'][200]['content']['application/json']['data']
>;

export type AdminNavigationResponse = NonNullable<
  paths['/v1/admin/navigation']['put']['responses'][200]['content']['application/json']['data']
>;

export type NavigationUpdatePayload = Pick<
  SiteNavigationConfig,
  'navbarTopCount' | 'useSeparateNavbarOrder' | 'navbarOrder' | 'items'
>;

export const siteSettingsApi = {
  updateSitePopup(payload: SitePopup, options?: SubmitOptions<AdminSitePopupResponse>): Promise<boolean> {
    return adminWrite<AdminSitePopupResponse>('put', ADMIN_SITE_POPUP, { ...payload }, options);
  },

  updateNavigation(payload: NavigationUpdatePayload, options?: SubmitOptions<AdminNavigationResponse>): Promise<boolean> {
    return adminWrite<AdminNavigationResponse>('put', ADMIN_NAVIGATION, payload, options);
  },

  resetNavigation(options?: SubmitOptions<AdminNavigationResponse>): Promise<boolean> {
    return adminWrite<AdminNavigationResponse>('put', ADMIN_NAVIGATION, { reset: true }, options);
  },
};
