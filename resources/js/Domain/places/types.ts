// The compile-time projection of resources/data/places.json. The JSON cannot
// give literal types, so the keys are written once here and checked against the
// file in Domain/places/categories.ts: a value added to one side only throws.
export const PLACE_CATEGORY_KEYS = [
  'historical', 'natural', 'cultural', 'religious', 'abandoned', 'viewpoint', 'market', 'food', 'other',
] as const;

export const PLACE_STATUS_KEYS = ['pending', 'approved', 'rejected'] as const;

export type PlaceCategory = (typeof PLACE_CATEGORY_KEYS)[number];
export type PlaceStatus = (typeof PLACE_STATUS_KEYS)[number];

export interface LatLng { lat: number; lng: number; }

export interface PlaceUser { id: number; name: string; avatar_url: string | null; level: number; points: number; }

export interface PlacePhoto { id: number; thumb_url: string; display_url: string; sort: number; }

export interface PlaceListItem {
  id: number; name: string; category: PlaceCategory; description: string;
  lat: number; lng: number; thumb_url: string | null;
  saves_count: number; url: string;
}

export interface PlaceGovernorate {
  id: string;
  name_ar: string;
}

export interface PlaceLocatorShape {
  id: string;
  name_ar: string;
  path: string;
  label_x?: number;
  label_y?: number;
}

export interface PlaceLocator {
  viewBox: string;
  fullViewBox?: string;
  width: number;
  height: number;
  shapes: PlaceLocatorShape[];
  pin: { x: number; y: number };
}

export interface NearbyPlace extends PlaceListItem { distance_m: number; }

export interface PlaceDetail extends PlaceListItem {
  status: PlaceStatus; user: PlaceUser; photos: PlacePhoto[];
  saved_by_me: boolean; created_at: string;
}

export interface MyPlace extends PlaceListItem { status: PlaceStatus; rejection_reason: string | null; created_at: string; }

/**
 * One row of the moderation queue, as `PlacePresenter::item()` builds it for the
 * admin list, detail and update endpoints. Not a `PlaceDetail`: it carries no
 * public `url` and no contributor level/points, but adds the moderation fields.
 */
export interface AdminPlace {
  id: number; name: string; category: PlaceCategory; description: string;
  lat: number; lng: number; thumb_url: string | null; saves_count: number;
  status: PlaceStatus;
  user: Pick<PlaceUser, 'id' | 'name' | 'avatar_url'>;
  photos: PlacePhoto[];
  saved_by_me: boolean; created_at: string;
  rejection_reason: string | null;
  merged_into_id: number | null;
}

export interface PlaceFeatureProps { id: number; name: string; category: PlaceCategory; user_id: number; thumb_url: string | null; }

export interface PlaceFeature {
  type: 'Feature';
  geometry: { type: 'Point'; coordinates: [number, number] }; // [lng, lat]
  properties: PlaceFeatureProps;
}

export interface PlaceFeatureCollection { type: 'FeatureCollection'; features: PlaceFeature[]; }

export interface Paginated<T> { data: T[]; current_page: number; last_page: number; total: number; }

export type PlaceReportReason = 'spam' | 'wrong_info' | 'inappropriate' | 'duplicate' | 'other';
export type PlaceReportStatus = 'open' | 'resolved' | 'dismissed';

export interface AdminPlaceReport {
  id: number;
  reason: PlaceReportReason;
  details: string | null;
  status: PlaceReportStatus;
  created_at: string;
  user: { id: number; name: string };
  place: { id: number; name: string; status: PlaceStatus };
}

export type GuidesSort = 'points' | 'submissions' | 'saves' | 'recent';

export interface Guide {
  rank: number; user_id: number; name: string; avatar_url: string | null;
  approved_count: number; saves_total: number; recent_count: number;
  points: number; level: number;
}

export interface GridPhoto {
  id: number; thumb_url: string; display_url: string;
  place: { id: number; name: string; category: string; lat: number; lng: number };
}

export interface GeoSuggestion { name: string; address: string; lat: number; lng: number; }

// Hotels (HalaSyria)
export interface HotelListItem {
  id: number; name: string; name_ar: string | null; city: string; city_ar: string | null;
  slug: string; lat: number; lng: number; star_rating: number | null;
  now_show_rate: number | null; currency: string; thumb_url: string | null; source_url: string;
}

export interface HotelDetail extends HotelListItem {
  city_slug: string; rating: number | null; review_count: number;
  address: string | null; address_ar: string | null;
  phone: string | null; email: string | null;
  description: string | null; description_ar: string | null;
  images: string[];
  has_restaurant: boolean; has_swimming_pool: boolean; has_spa: boolean;
  has_fitness_center: boolean; has_parking: boolean; has_airport_shuttle: boolean;
  has_bar: boolean; has_room_service: boolean;
}

export interface HotelFeatureProps {
  id: number; name: string; name_ar: string | null; type: 'hotel';
  star_rating: number | null; now_show_rate: number | null;
  city: string; city_ar: string | null; thumb_url: string | null; slug: string;
}

export interface HotelFeature {
  type: 'Feature';
  geometry: { type: 'Point'; coordinates: [number, number] };
  properties: HotelFeatureProps;
}

export interface HotelFeatureCollection { type: 'FeatureCollection'; features: HotelFeature[]; }

export interface PlaceHubCategoryChip {
  key: PlaceCategory;
  label: string;
  count: number;
  url: string | null;
}

export interface PlaceHubItem {
  id: number;
  name: string;
  category: PlaceCategory;
  category_label: string;
  description: string;
  thumb_url: string | null;
  photos_count: number;
  saves_count: number;
  url: string;
}

export interface PlaceHubOtherLink {
  id: string;
  name_ar: string;
  count: number;
  url: string;
}

export interface PlaceHubProps {
  governorate: {
    id: string;
    name_ar: string;
  };
  category: {
    key: PlaceCategory;
    label: string;
    hub_title: string;
  } | null;
  h1: string;
  intro: string;
  total: number;
  mapUrl: string;
  governorateUrl: string;
  hubUrl: string;
  categories: PlaceHubCategoryChip[];
  places: PlaceHubItem[];
  otherHubs: PlaceHubOtherLink[];
}

export type PlaceEditSuggestionStatus = 'pending' | 'approved' | 'rejected';

export interface PlaceEditSuggestionInput {
  name?: string | null;
  category?: PlaceCategory | null;
  description?: string | null;
  lat?: number | null;
  lng?: number | null;
  note?: string | null;
}

export interface AdminPlaceEditSuggestion {
  id: number;
  place_id: number;
  status: PlaceEditSuggestionStatus;
  proposed: {
    name: string | null;
    category: PlaceCategory | null;
    description: string | null;
    lat: number | null;
    lng: number | null;
  };
  note: string | null;
  resolution_note: string | null;
  created_at: string | null;
  reviewed_at: string | null;
  user: { id: number; name: string } | null;
  reviewer: { id: number; name: string } | null;
  place: {
    id: number;
    name: string;
    category: PlaceCategory;
    description: string;
    lat: number;
    lng: number;
    status: PlaceStatus;
  } | null;
}
