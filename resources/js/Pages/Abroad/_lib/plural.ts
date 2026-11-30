/** «مصدر» with the Arabic number agreement: مصدر واحد، مصدران، 3 مصادر، 11 مصدراً. */
export function resourceCountLabel(count: number): string {
    if (count === 1) return 'مصدر واحد';
    if (count === 2) return 'مصدران';
    const mod100 = count % 100;
    if (mod100 >= 3 && mod100 <= 10) return `${count} مصادر`;
    if (count > 2 && (mod100 === 0 || mod100 === 1 || mod100 === 2)) return `${count} مصدر`;
    return `${count} مصدراً`;
}
