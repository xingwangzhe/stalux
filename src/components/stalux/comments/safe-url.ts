const rasterData = /^data:image\/(?:png|jpeg|gif|webp|avif);base64,[\da-z+/]+={0,2}$/i;
export const imageLimit = 128 * 1024;

export function webURL(value: unknown, base?: string): URL | undefined {
    if (typeof value !== "string" || !value.trim()) return undefined;
    try {
        const url = new URL(value, base);
        if (["https:", "http:"].includes(url.protocol) && !url.username && !url.password)
            return url;
    } catch {
        // Invalid URLs have no clickable or loadable representation.
    }
    return undefined;
}

export function imageURL(value: string, base: string): string | undefined {
    if (value.length <= Math.ceil(imageLimit / 3) * 4 + 32 && rasterData.test(value)) return value;
    return webURL(value, base)?.href;
}
