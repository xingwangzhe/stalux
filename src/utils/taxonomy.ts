import type { GetStaticPathsResult } from "astro";

import { getRuntimeCacheKey } from "../internal/runtime-cache-key";
import { getPostContentIndex, type TaxonomyKey } from "./content-index";

export interface TaxonomyPageProps {
    name: string;
}

/** Prerender discovery sends only the bucket name to Astro's render workers. */
export async function buildTaxonomyStaticPaths(key: TaxonomyKey): Promise<GetStaticPathsResult> {
    const index = await getPostContentIndex();
    const paramName = key === "tags" ? "tag" : "category";
    const runtimeKey = getRuntimeCacheKey();

    return [...index[key]].map(([name, entry]) => ({
        params: { [paramName]: name },
        cacheKey: `${entry.cacheKey}|${runtimeKey}`,
        props: { name } satisfies TaxonomyPageProps,
    }));
}

export async function getTaxonomyPosts(key: TaxonomyKey, name: string) {
    const index = await getPostContentIndex();
    const bucket = index[key].get(name);
    if (!bucket) throw new Error(`Missing ${key} bucket: ${name}`);
    return bucket.posts;
}
