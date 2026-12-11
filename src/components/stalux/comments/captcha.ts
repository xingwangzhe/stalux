import type { CommentsConfig } from "./config";

type CaptchaWindow = Window & {
    grecaptcha?: {
        ready: (callback: () => void) => void;
        execute: (key: string, options: { action: string }) => Promise<string>;
    };
    turnstile?: {
        render: (
            element: HTMLElement,
            options: {
                sitekey: string;
                action: string;
                size: "compact";
                callback: (token: string) => void;
                "error-callback": () => void;
                "expired-callback": () => void;
            },
        ) => string;
        remove: (id: string) => void;
    };
};

const scripts = new Map<string, Promise<void>>();
function loadScript(url: string) {
    const existing = scripts.get(url);
    if (existing) return existing;
    const pending = new Promise<void>((resolve, reject) => {
        const script = document.createElement("script");
        const timer = setTimeout(fail, 12000);
        function fail() {
            clearTimeout(timer);
            script.remove();
            scripts.delete(url);
            reject(new Error("CAPTCHA script unavailable"));
        }
        script.src = url;
        script.async = true;
        script.onload = () => {
            clearTimeout(timer);
            resolve();
        };
        script.onerror = fail;
        document.head.append(script);
    });
    scripts.set(url, pending);
    return pending;
}

export async function verifyCaptcha(
    config: CommentsConfig,
    container: HTMLElement | null,
    lifetime: AbortSignal,
) {
    const host: CaptchaWindow = window;
    const tokens: { recaptchaV3?: string; turnstile?: string } = {};
    if (config.recaptchaV3Key) {
        await loadScript(
            `https://www.recaptcha.net/recaptcha/api.js?render=${encodeURIComponent(config.recaptchaV3Key)}`,
        );
        const api = host.grecaptcha;
        if (!api) throw new Error("reCAPTCHA unavailable");
        tokens.recaptchaV3 = await new Promise<string>((resolve, reject) => {
            const signal = AbortSignal.any([lifetime, AbortSignal.timeout(15000)]);
            signal.addEventListener("abort", () => reject(signal.reason), { once: true });
            signal.throwIfAborted();
            api.ready(() => {
                if (!signal.aborted)
                    api.execute(config.recaptchaV3Key, { action: "social" }).then(resolve, reject);
            });
        });
    }
    if (config.turnstileKey && container) {
        await loadScript("https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit");
        const api = host.turnstile;
        if (!api) throw new Error("Turnstile unavailable");
        const signal = AbortSignal.any([lifetime, AbortSignal.timeout(120000)]);
        let widget: string | undefined;
        try {
            tokens.turnstile = await new Promise<string>((resolve, reject) => {
                signal.addEventListener("abort", () => reject(signal.reason), { once: true });
                signal.throwIfAborted();
                const fail = () => reject(new Error("Turnstile verification failed"));
                widget = api.render(container, {
                    sitekey: config.turnstileKey,
                    action: "social",
                    size: "compact",
                    callback: resolve,
                    "error-callback": fail,
                    "expired-callback": fail,
                });
            });
        } finally {
            if (widget !== undefined) api.remove(widget);
        }
    }
    return tokens;
}
