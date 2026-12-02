export interface Credentials {
    username: string;
    password?: string;
}

export class ApiError extends Error {
    public readonly status: number;

    constructor(status: number, message: string) {
        super(message);

        this.name = "ApiError";
        this.status = status;
    }
}

export const SESSION_EXPIRED_EVENT =
    "pickerroute:session-expired";

interface CsrfToken {
    headerName: string;
    token: string;
}

let csrfPromise: Promise<CsrfToken> | undefined;
let sessionGeneration = 0;

export function clearCsrfToken() {
    csrfPromise = undefined;
}

export function resetSessionClient() {
    clearCsrfToken();
    sessionGeneration += 1;
}

async function fetchCsrfToken(
    signal?: AbortSignal
): Promise<CsrfToken> {
    const response = await fetch("/api/auth/csrf", {
        credentials: "same-origin",
        cache: "no-store",
        signal,
        headers: {
            "X-Requested-With": "XMLHttpRequest",
        },
    });

    if (!response.ok) {
        throw new ApiError(
            response.status,
            "Unable to obtain a CSRF token."
        );
    }

    const token = (await response.json()) as CsrfToken;

    if (
        typeof token.headerName !== "string" ||
        typeof token.token !== "string" ||
        !token.headerName ||
        !token.token
    ) {
        throw new Error("Invalid CSRF response.");
    }

    return token;
}

export function getCsrfToken(
    signal?: AbortSignal
): Promise<CsrfToken> {
    if (signal) {
        return fetchCsrfToken(signal);
    }

    if (!csrfPromise) {
        const pending = fetchCsrfToken();

        csrfPromise = pending;

        function clearPending() {
            if (csrfPromise === pending) {
                clearCsrfToken();
            }
        }

        void pending.then(clearPending, clearPending);
    }

    return csrfPromise;
}

function isCsrfError(response: Response): boolean {
    return (
        response.status === 403 &&
        response.headers.get("X-CSRF-Error") === "true"
    );
}

export async function apiRequest<T>(
    endpoint: string,
    credentials?: Credentials,
    options: RequestInit = {}
): Promise<T> {
    const generation = sessionGeneration;
    const basic = credentials?.password !== undefined;

    const method = (options.method ?? "GET").toUpperCase();

    const requiresCsrf =
        !basic &&
        !["GET", "HEAD", "OPTIONS", "TRACE"].includes(method);

    const headers = new Headers(options.headers);

    headers.set("X-Requested-With", "XMLHttpRequest");

    if (basic && credentials) {
        const bytes = new TextEncoder().encode(
            `${credentials.username}:${credentials.password}`
        );

        const binary = Array.from(
            bytes,
            byte => String.fromCharCode(byte)
        ).join("");

        headers.set(
            "Authorization",
            `Basic ${btoa(binary)}`
        );
    } else {
        headers.delete("Authorization");

        if (credentials?.username) {
            headers.set(
                "X-Session-User",
                encodeURIComponent(credentials.username)
            );
        }
    }

    if (
        options.body &&
        !headers.has("Content-Type") &&
        !(options.body instanceof FormData)
    ) {
        headers.set("Content-Type", "application/json");
    }

    function checkSession() {
        if (!basic && generation !== sessionGeneration) {
            throw new Error(
                "The session changed while this request was running."
            );
        }
    }

    async function sendRequest(): Promise<Response> {
        checkSession();

        const requestHeaders = new Headers(headers);

        if (requiresCsrf) {
            const csrf = await getCsrfToken(
                options.signal ?? undefined
            );

            requestHeaders.set(
                csrf.headerName,
                csrf.token
            );
        }

        checkSession();

        return fetch(`/api${endpoint}`, {
            ...options,
            headers: requestHeaders,
            credentials: basic ? "omit" : "same-origin",
            cache: "no-store",
        });
    }

    let response = await sendRequest();

    checkSession();

    const canRetry =
        !(options.body instanceof ReadableStream);

    if (requiresCsrf && isCsrfError(response) && canRetry) {
        clearCsrfToken();

        response = await sendRequest();

        checkSession();
    }

    if (!response.ok) {
        let message = `Request failed: HTTP ${response.status}`;

        if (response.status === 401) {
            message = "Invalid username or password";

            if (
                !basic &&
                credentials &&
                generation === sessionGeneration
            ) {
                resetSessionClient();

                window.dispatchEvent(
                    new CustomEvent(SESSION_EXPIRED_EVENT)
                );
            }
        } else if (response.status === 403) {
            if (!basic && isCsrfError(response)) {
                clearCsrfToken();

                message =
                    "Unable to refresh the security token. Please try again.";
            } else {
                message = "You do not have permission";
            }
        } else {
            try {
                const error = await response.json();

                if (typeof error.message === "string") {
                    message = error.message;
                }
            } catch {
            }
        }

        throw new ApiError(response.status, message);
    }

    if (response.status === 204) {
        return undefined as T;
    }

    const result = (await response.json()) as T;

    checkSession();

    return result;
}
