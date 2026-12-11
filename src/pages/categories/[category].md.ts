import {
    getSite,
    isMarkdownExportEnabled,
    loadConfig,
    renderTaxonomyPageMd,
} from "@utils/ai-discovery";
import {
    buildTaxonomyStaticPaths,
    getTaxonomyPosts,
    type TaxonomyPageProps,
} from "@utils/taxonomy";
import type { APIRoute } from "astro";

export const prerender = true;

export async function getStaticPaths() {
    const config = await loadConfig();
    if (!isMarkdownExportEnabled(config)) return [];

    return buildTaxonomyStaticPaths("categories");
}

export const GET: APIRoute = async (context) => {
    const config = await loadConfig();
    const exportMd = isMarkdownExportEnabled(config);
    if (!exportMd) return new Response(null, { status: 404 });

    const { name } = context.props as TaxonomyPageProps;
    const posts = await getTaxonomyPosts("categories", name);
    const site = getSite(config, context.site?.toString());
    const text = renderTaxonomyPageMd(name, posts, site, "categories", exportMd);
    return new Response(text, {
        headers: {
            "Content-Type": "text/markdown; charset=utf-8",
            Vary: "Accept, Accept-Encoding",
        },
    });
};
