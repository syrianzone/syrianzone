/** A number with a real minus sign, which sits level with the digits. */
export const points = (value: number): string => (value < 0 ? `−${-value}` : String(value));

/** The same, saying plus as well: what a deal brought. */
export const signedPoints = (value: number): string => (value > 0 ? `+${value}` : points(value));
