// The fourteen governorates. The lines are real ones from the site's Transit pages; the fares are the game's own.

export type Sky = 'dawn' | 'morning' | 'noon' | 'sunset' | 'night';

export type CityId =
  | 'damascus' | 'rif-dimashq' | 'aleppo' | 'homs' | 'hama' | 'latakia' | 'tartous'
  | 'idlib' | 'deir-ezzor' | 'raqqa' | 'hasakah' | 'daraa' | 'suwayda' | 'quneitra';

export interface City {
  id: CityId;
  name: string;
  /** The line of the bus. */
  from: string;
  to: string;
  fare: number;
  sky: Sky;
  /** The houses beside the road: in front, in shade, in light. */
  wall: readonly [string, string, string];
}

export const CITIES: readonly City[] = [
  { id: 'damascus', name: 'دمشق', from: 'المهاجرين', to: 'الصناعة', fare: 25, sky: 'morning', wall: ['#f0dfc0', '#e3cba2', '#f7ecd6'] },
  { id: 'rif-dimashq', name: 'ريف دمشق', from: 'جرمانا', to: 'باب توما', fare: 40, sky: 'dawn', wall: ['#e9dcc6', '#d8c6a8', '#f3e9d8'] },
  { id: 'aleppo', name: 'حلب', from: 'سيف الدولة', to: 'الشعّار', fare: 30, sky: 'noon', wall: ['#eadfc8', '#d9c8a6', '#f6eedd'] },
  { id: 'homs', name: 'حمص', from: 'الغوطة', to: 'الوعر', fare: 20, sky: 'sunset', wall: ['#8b8890', '#6f6c76', '#b9b3b0'] },
  { id: 'hama', name: 'حماة', from: 'الشريعة', to: 'الصابونية', fare: 25, sky: 'morning', wall: ['#e6d6b4', '#cdb88e', '#f2e6cc'] },
  { id: 'latakia', name: 'اللاذقية', from: 'اللاذقية', to: 'الحفّة', fare: 40, sky: 'sunset', wall: ['#f2ead8', '#dccfb4', '#fbf5e8'] },
  { id: 'tartous', name: 'طرطوس', from: 'الكراج القديم', to: 'الدوّار', fare: 20, sky: 'noon', wall: ['#efe6d2', '#d9cbb0', '#faf3e4'] },
  { id: 'idlib', name: 'إدلب', from: 'دوّارة الكرة', to: 'ساحة الساعة', fare: 20, sky: 'dawn', wall: ['#ece0ca', '#d6c4a2', '#f6eedf'] },
  { id: 'deir-ezzor', name: 'دير الزور', from: 'حي الموظفين', to: 'حي الجورة', fare: 25, sky: 'sunset', wall: ['#e8cf9f', '#d3b57f', '#f4e2bf'] },
  { id: 'raqqa', name: 'الرقة', from: 'دوّار حزيمة', to: 'الساعة', fare: 20, sky: 'noon', wall: ['#e6c491', '#cfa671', '#f2dab4'] },
  { id: 'hasakah', name: 'الحسكة', from: 'كراج غويران', to: 'البلد', fare: 25, sky: 'morning', wall: ['#ead2a4', '#d5b984', '#f5e5c6'] },
  { id: 'daraa', name: 'درعا', from: 'الشيخ مسكين', to: 'درعا', fare: 30, sky: 'dawn', wall: ['#d9cdb4', '#b9ab8e', '#ebe2cf'] },
  { id: 'suwayda', name: 'السويداء', from: 'السويداء', to: 'جرمانا', fare: 50, sky: 'night', wall: ['#77747e', '#5c5963', '#a29ca2'] },
  { id: 'quneitra', name: 'القنيطرة', from: 'القنيطرة', to: 'كناكر', fare: 30, sky: 'morning', wall: ['#e5dcc6', '#cbbd9d', '#f3ecdc'] },
];
