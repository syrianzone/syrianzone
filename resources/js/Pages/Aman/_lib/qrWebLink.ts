/** Keep other QR formats, such as Wi-Fi credentials and payment codes, on the device. */
export function qrWebLink(text: string): string | null {
    const value = text.trim();
    if (!value || value.length > 32768 || /[\p{C}\p{Z}\\]/u.test(value)) return null;

    const webScheme = /^https?:\/\//i.test(value);
    if (!webScheme && (/^[a-z][a-z\d+.-]*:(?!\d+(?:[/?#]|$))/i.test(value) || value.startsWith('/'))) return null;

    try {
        const parsed = new URL(webScheme ? value : `https://${value}`);
        if (parsed.username || parsed.password || !/\.[a-z][a-z\d-]*\.?$/i.test(parsed.hostname)) return null;
    } catch {
        return null;
    }

    // Keep the captured link unchanged for the server's normal matching rules.
    return value;
}
