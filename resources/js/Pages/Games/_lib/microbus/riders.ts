/** Somebody who rides the bus. Their faces are in `_components/microbus/riders.tsx`, in the same order. */
export interface Rider {
  /** How high they speak, in hertz. */
  voice: number;
  /** What only they say. */
  thanks?: readonly string[];
  late?: readonly string[];
  short?: readonly string[];
}

export const RIDERS: readonly Rider[] = [
  // Hadi, Makdous and Nour from the other tables.
  { voice: 124, thanks: ['يسلمو!', 'ولا غلطة!'], late: ['ولا يهمّك…'] },
  { voice: 116, thanks: ['يسلمو!', 'مزبوط!'], late: ['رفقاً بي!'], short: ['ياما بالمكتب مظاليم'] },
  { voice: 134, thanks: ['سريع والله!'], late: ['ظلم!'] },
  // A grandmother, a woman, a man with a moustache.
  { voice: 212, thanks: ['الله يرضى عليك', 'يسلمو يا تيتة', 'تقبروني!'], late: ['يا تيتة، الباقي!'] },
  { voice: 232 },
  { voice: 98, thanks: ['على راسي!', 'بتستاهلوا كل خير!'], late: ['حسابنا بعدين!'] },
  // A grandfather, a man from the villages, a boy, a girl.
  { voice: 90, thanks: ['الله يعطيك العافية', 'الله محيّي أصلك!'], late: ['كانت بليرة أيامنا!'] },
  { voice: 104 },
  { voice: 285, thanks: ['يا سلام!'], late: ['بدّي مصروفي!'] },
  { voice: 242 },
  // Karam.
  { voice: 122 },
];
