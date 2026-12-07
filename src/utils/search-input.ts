export function normalizeSearch(value: string) {
    return value.normalize("NFKC").toLowerCase();
}

export function searchInput(raw: string) {
    const quoted = /^"(?<phrase>.+)"$/u.exec(raw.trim());
    const term = normalizeSearch(quoted?.groups?.phrase ?? raw).trim();
    return {
        term,
        quoted: Boolean(quoted),
        terms: quoted ? [term] : term.split(/\s+/u).filter(Boolean),
    };
}
