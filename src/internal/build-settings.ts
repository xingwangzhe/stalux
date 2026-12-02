import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { parse } from "yaml";
import type { StaluxOptions } from "../config";
import { promoteSchema, siteSchema } from "../schemas/config";

/** The integration and sitemap need these sections before Astro loads content collections. */
export function readBuildSettings(options: StaluxOptions, root: string) {
    if (options.settings) return options.settings;
    const directory = path.resolve(root, options.contentDir ?? "stalux", "config");
    function read(name: string) {
        const file = path.join(directory, name);
        return existsSync(file) ? parse(readFileSync(file, "utf8")) : undefined;
    }
    const site = read("site.yml");
    const promote = read("promote.yml");
    return {
        site: site === undefined ? undefined : siteSchema.pick({ url: true }).parse(site),
        promote:
            promote === undefined
                ? undefined
                : promoteSchema.pick({ export_md: true }).parse(promote),
    };
}
