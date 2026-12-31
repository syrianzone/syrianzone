/** Who sits at a table when the computer plays, by seat. Against the computer the reader has seat 0, so Karam only plays online. */
const CAST = ['كرم', 'هادي', 'مكدوس', 'نور'] as const;

export const castName = (seat: number): string => CAST[seat];

/** The names around the reader's own table, against the computer: seat 0 is the reader. */
export const TABLE_NAMES: readonly string[] = ['أنت', castName(1), castName(2), castName(3)];

const isArabic = (name: string): boolean => /^[\u0600-\u06FF]/.test(name);

/** "to X": the letter joins an Arabic name and stands before a Latin handle. Sentences use it instead of verbs, which would need the player's gender. */
export const toName = (name: string): string => (isArabic(name) ? `ل${name}` : `لـ ${name}`);

/** "to the X", for what carries its article: «الأبيض», «البرازق». A person's name that begins with the same letters does not. */
export const toThe = (thing: string): string => `لل${thing.slice(2)}`;

/** "X and Y", with the same care for the letter that joins them. */
export const bothNames = (first: string, second: string): string => (isArabic(second) ? `${first} و${second}` : `${first} و ${second}`);
