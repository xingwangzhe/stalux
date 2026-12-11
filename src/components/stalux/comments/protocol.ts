import type { GetCommentResponse, UserInfo, WalineComment, WalineCommentData } from "@waline/api";
import { type CommentsConfig, type SortOrder, sortFields } from "./config";

export type { UserInfo, WalineComment, WalineCommentData };

type Update = Partial<WalineCommentData> & {
    like?: boolean;
    sticky?: 0 | 1;
    status?: "approved" | "spam" | "waiting";
};

export class WalineError extends Error {
    constructor(
        readonly status: number,
        message: string,
    ) {
        super(message);
    }
}

export function walineClient(config: CommentsConfig, lifetime: AbortSignal) {
    async function request<T>(
        route: string,
        options: {
            method?: "GET" | "POST" | "PUT" | "DELETE";
            token?: string | undefined;
            query?: Record<string, string>;
            body?: unknown;
            signal?: AbortSignal;
        } = {},
    ): Promise<T> {
        const url = new URL(`${config.serverURL}/${route}`);
        url.search = new URLSearchParams({ lang: config.lang, ...options.query }).toString();
        const headers = new Headers();
        if (options.token) headers.set("Authorization", `Bearer ${options.token}`);
        if (options.body !== undefined) headers.set("Content-Type", "application/json");
        const signals = [lifetime, AbortSignal.timeout(15000)];
        if (options.signal) signals.push(options.signal);
        const response = await fetch(url, {
            method: options.method ?? "GET",
            headers,
            ...(options.body !== undefined && { body: JSON.stringify(options.body) }),
            signal: AbortSignal.any(signals),
            credentials: "omit",
            redirect: "error",
        });
        const result = (await response.json()) as { errno?: number; errmsg?: string; data: T };
        if (!response.ok || result?.errno) {
            throw new WalineError(
                response.status,
                typeof result?.errmsg === "string" ? result.errmsg : "",
            );
        }
        return result.data;
    }

    const commentRoute = (id: string | number) => `api/comment/${encodeURIComponent(id)}`;

    return {
        list: (page: number, order: SortOrder, token: string | undefined, signal: AbortSignal) =>
            request<GetCommentResponse>("api/comment", {
                query: {
                    path: config.path,
                    page: String(page),
                    pageSize: String(config.pageSize),
                    sortBy: sortFields[order],
                },
                signal,
                token,
            }),
        post: (body: WalineCommentData, token?: string) =>
            request<WalineComment>("api/comment", { method: "POST", body, token }),
        update: (id: string | number, body: Update, token?: string) =>
            request<WalineComment>(commentRoute(id), { method: "PUT", body, token }),
        remove: (id: string | number, token: string) =>
            request<unknown>(commentRoute(id), { method: "DELETE", token }),
        profile: (token: string) => request<Omit<UserInfo, "token">>("token", { token }),
        counters: (type: string) =>
            request<Record<string, number>[]>("api/article", {
                query: { path: config.path, type },
            }),
        vote: (type: string, action: "inc" | "desc") =>
            request("api/article", { method: "POST", body: { path: config.path, type, action } }),
    };
}
