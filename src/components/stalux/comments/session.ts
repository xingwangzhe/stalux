export function browserStorage(kind: "localStorage" | "sessionStorage", key: string) {
    return {
        read() {
            try {
                return window[kind].getItem(key);
            } catch {
                return null;
            }
        },
        write(value: string | null) {
            try {
                if (value === null) window[kind].removeItem(key);
                else window[kind].setItem(key, value);
            } catch {
                // Storage can be blocked. Keep the current page usable.
            }
        },
    };
}

export function popupCredentials(event: MessageEvent, origin: string, popup: Window | null) {
    if (
        !popup ||
        event.origin !== origin ||
        event.source !== popup ||
        event.data?.type !== "userInfo"
    )
        return;
    const { token, remember } = event.data.data ?? {};
    return typeof token === "string" && token.length > 0 && token.length <= 4096
        ? { token, remember: remember === true }
        : undefined;
}
