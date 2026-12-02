import { apiRequest, ApiError, resetSessionClient, clearCsrfToken } from "./client";
import type { Credentials } from "./client";

export type UserRole = "MANAGER" | "PICKER";

export interface CurrentUser {
    username: string;
    role: UserRole;
}

export async function getCurrentUser(credentials?: Credentials, signal?: AbortSignal): Promise<CurrentUser> {
    const user = await apiRequest<CurrentUser>("/auth/me", credentials, { signal });
    if (user.role !== "MANAGER" && user.role !== "PICKER") {
        throw new Error("Unsupported user role");
    }
    return user;
}

const LOGIN_TIMEOUT_MS = 15_000;

export async function signIn(username: string, password: string): Promise<CurrentUser> {
    resetSessionClient();
    const signal = AbortSignal.timeout(LOGIN_TIMEOUT_MS);
    try {
        // Authenticate once; the signed token is held in an HttpOnly cookie.
        await apiRequest<void>("/auth/login", undefined, {
            method: "POST",
            signal,
            body: JSON.stringify({ username, password }),
        });
    } finally {
        // Login replaces the access cookie and clears the old CSRF token.
        clearCsrfToken();
    }
    return getCurrentUser(undefined, signal);
}

export async function signOut(username: string): Promise<void> {
    try {
        await apiRequest<void>("/auth/logout", { username }, { method: "POST" });
    } catch (error) {
        // An expired session or a different user in another tab must not be logged out again.
        if (!(error instanceof ApiError) || error.status !== 401) {
            throw error;
        }
    }
    resetSessionClient();
}
