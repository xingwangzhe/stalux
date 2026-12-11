import path from "node:path";

export interface CachedFontAsset {
    filename: string;
    sourcePath: string;
}

export interface CachedPageOutput {
    html: string;
    codeStyle?: string | undefined;
    font?: CachedFontAsset | undefined;
    laterFont?: CachedFontAsset | undefined;
    diagrams?: string[] | undefined;
}

const digest = (value: string | Uint8Array) =>
    new Bun.CryptoHasher("sha256").update(value).digest("hex");

/** Content hashes include dependencies even when their public URL has not changed. */
export async function createPageOutputCache(
    directory: string,
    dependencies: readonly string[],
    font?: Buffer,
    assets: readonly string[] = [],
    contentKey = "",
) {
    const hash = new Bun.CryptoHasher("sha256").update("stalux-page-output-v2\0");
    if (font) hash.update(font);
    if (contentKey) hash.update("\0content-key\0").update(contentKey);
    for (const dependency of dependencies.toSorted()) {
        hash.update(dependency).update("\0");
        hash.update(await Bun.file(dependency).bytes()).update("\0");
    }
    const namespace = path.join(directory, hash.digest("hex"));
    const knownAssets = new Set(assets);
    const assetDigests = new Map<string, Promise<string | null>>();
    const assetDigest = (asset: string): Promise<string | null> => {
        if (!knownAssets.has(asset)) return Promise.resolve(null);
        let pending = assetDigests.get(asset);
        if (!pending) {
            pending = (async () => {
                try {
                    const hash = new Bun.CryptoHasher("sha256");
                    for await (const chunk of Bun.file(asset).stream()) hash.update(chunk);
                    return hash.digest("hex");
                } catch {
                    return null;
                }
            })();
            assetDigests.set(asset, pending);
        }
        return pending;
    };
    const key = (entry: string, html: string) =>
        new Bun.CryptoHasher("sha256").update(entry).update("\0").update(html).digest("hex");
    return {
        async get(entry: string, html: string): Promise<CachedPageOutput | undefined> {
            try {
                const record = JSON.parse(
                    await Bun.file(path.join(namespace, `${key(entry, html)}.json`)).text(),
                );
                if (typeof record.html !== "string" || digest(record.html) !== record.digest)
                    return undefined;
                if (!Array.isArray(record.assets)) return undefined;
                if (record.codeStyle !== undefined && typeof record.codeStyle !== "string")
                    return undefined;
                for (const [asset, expected] of record.assets) {
                    if ((await assetDigest(asset)) !== expected) return undefined;
                }
                for (const font of [record.font, record.laterFont]) {
                    if (
                        font &&
                        (!/^page-[a-f\d]+\.woff2$/u.test(font.filename) ||
                            typeof font.sourcePath !== "string" ||
                            !(await Bun.file(font.sourcePath).exists()))
                    )
                        return undefined;
                }
                if (
                    record.diagrams !== undefined &&
                    !(
                        Array.isArray(record.diagrams) &&
                        record.diagrams.every(
                            (name: unknown) =>
                                typeof name === "string" &&
                                /^mermaid-[a-f0-9]{24}\.svg$/u.test(name),
                        )
                    )
                )
                    return undefined;
                return {
                    html: record.html,
                    codeStyle: record.codeStyle,
                    font: record.font,
                    laterFont: record.laterFont,
                    diagrams: record.diagrams,
                };
            } catch {
                // Missing, truncated, or invalid cache entries are rebuilt from source.
                return undefined;
            }
        },
        async set(
            entry: string,
            html: string,
            output: CachedPageOutput,
            referencedAssets: readonly string[] = [],
        ): Promise<void> {
            const target = path.join(namespace, `${key(entry, html)}.json`);
            await Bun.write(
                target,
                JSON.stringify({
                    ...output,
                    digest: digest(output.html),
                    assets: await Promise.all(
                        referencedAssets.map(async (asset) => [asset, await assetDigest(asset)]),
                    ),
                }),
            );
        },
    };
}
