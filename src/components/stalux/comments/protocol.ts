import { type CommentsConfig, type SortOrder, sortFields } from "./config";

type CommentId = string | number;
type Status = "approved" | "spam" | "waiting";
type Role = "administrator" | "guest";

// These types describe the fields this client reads and writes on the Waline wire API.
export interface UserInfo {
    objectId: CommentId;
    display_name: string;
    email: string;
    url: string;
    avatar: string;
    type: Role;
    token: string;
}

export interface WalineCommentData {
    nick: string;
    mail?: string;
    link?: string;
    comment: string;
    ua: string;
    url: string;
    pid?: CommentId;
    rid?: CommentId;
    at?: string;
    recaptchaV3?: string;
    turnstile?: string;
}

interface CommentItem {
    objectId: CommentId;
    user_id?: CommentId;
    nick: string;
    link: string;
    avatar: string;
    type?: Role;
    label?: string;
    time: number;
    like: number;
    comment: string;
    orig: string;
    status?: Status;
    addr?: string;
    browser?: string;
    os?: string;
}

interface Reply extends CommentItem {
    rid: CommentId;
    reply_user?: { nick: string };
}

interface Thread extends CommentItem {
    sticky: boolean;
    children: Reply[];
}

export type WalineComment = Thread | Reply;

interface GetCommentResponse {
    count: number;
    totalPages: number;
    data: Thread[];
}

type Update = Partial<WalineCommentData> & {
    like?: boolean;
    sticky?: 0 | 1;
    status?: Status;
};

export class WalineError extends Error {
    constructor(
        readonly status: number,
        message: string,
        readonly validation?: { field?: string; rule?: string },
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
        const result = (await response.json()) as {
            errno?: number;
            errmsg?: string;
            field?: string;
            rule?: string;
            data?: T;
        };
        // Waline can return validation details directly with HTTP 200.
        const validation =
            result &&
            typeof result === "object" &&
            !("data" in result) &&
            (typeof result.field === "string" || typeof result.rule === "string")
                ? {
                      ...(result.field !== undefined && { field: result.field }),
                      ...(result.rule !== undefined && { rule: result.rule }),
                  }
                : undefined;
        if (!response.ok || result?.errno || validation) {
            throw new WalineError(
                response.status,
                typeof result?.errmsg === "string" ? result.errmsg : "",
                validation,
            );
        }
        return result.data as T;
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
