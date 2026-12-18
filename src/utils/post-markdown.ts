interface MarkdownPostData {
    title: string;
    tags?: string[] | undefined;
    categories?: string[] | undefined;
    date: string;
    updated?: string | undefined;
    desc: string;
    abbrlink: string | number;
    draft?: boolean;
    cc?: string | undefined;
    cover?: string | undefined;
    "og:image"?: string | undefined;
}

/** Serialize the collection's parsed metadata as block-style YAML; preserve the original Markdown body. */
export function reconstructMarkdown(data: MarkdownPostData, body = "", canonical?: string): string {
    const frontmatter = {
        title: data.title,
        ...(canonical ? { canonical } : {}),
        ...(data.tags?.length ? { tags: data.tags } : {}),
        ...(data.categories?.length ? { categories: data.categories } : {}),
        date: data.date,
        ...(data.updated ? { updated: data.updated } : {}),
        desc: data.desc,
        abbrlink: String(data.abbrlink),
        ...(data.draft ? { draft: true } : {}),
        ...(data.cc && data.cc !== "CC-BY-NC-SA-4.0" ? { cc: data.cc } : {}),
        ...(data.cover ? { cover: data.cover } : {}),
        ...(data["og:image"] ? { "og:image": data["og:image"] } : {}),
    };
    return `---\n${Bun.YAML.stringify(frontmatter, null, 2)}\n---\n${body}${body.endsWith("\n") ? "" : "\n"}`;
}
