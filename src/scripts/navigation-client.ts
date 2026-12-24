import { navigate as astroNavigate } from "astro:transitions/client";

export function navigate(href: string): void {
    if (new URL(href, location.href).href !== location.href) void astroNavigate(href);
}
