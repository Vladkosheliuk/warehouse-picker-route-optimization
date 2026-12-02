import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { apiRequest, resetSessionClient, SESSION_EXPIRED_EVENT } from "../api/client";
import { getCurrentUser, signIn, signOut } from "../api/auth";

const picker = { username: "picker", role: "PICKER" };
const csrf = { headerName: "X-XSRF-TOKEN", token: "test-csrf-token" };
const fetchMock = vi.fn<typeof fetch>();

function json(value: unknown, status = 200) {
    return new Response(JSON.stringify(value), {
        status,
        headers: { "Content-Type": "application/json" },
    });
}

function headers(index: number) {
    return new Headers(fetchMock.mock.calls[index]?.[1]?.headers);
}

beforeEach(() => {
    resetSessionClient();
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
    vi.unstubAllGlobals();
});

describe("browser JWT authentication", () => {
    it("authenticates using JSON login, CSRF and an HttpOnly JWT cookie", async () => {
        fetchMock.mockResolvedValueOnce(json(csrf))
            .mockResolvedValueOnce(new Response(null, { status: 204 }))
            .mockResolvedValueOnce(json(picker));

        await expect(signIn("picker", "test-password")).resolves.toEqual(picker);
        expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
            "/api/auth/csrf", "/api/auth/login", "/api/auth/me",
        ]);
        expect(headers(1).get("X-XSRF-TOKEN")).toBe(csrf.token);
        expect(headers(1).get("Authorization")).toBeNull();
        expect(JSON.parse(String(fetchMock.mock.calls[1][1]?.body))).toEqual({ username: "picker", password: "test-password" });
        expect(headers(1).get("Content-Type")).toBe("application/json");
        expect(fetchMock.mock.calls[2][1]?.credentials).toBe("same-origin");
        expect(headers(2).get("Authorization")).toBeNull();
    });

    it("restores a session without a username or password", async () => {
        fetchMock.mockResolvedValueOnce(json(picker));
        await expect(getCurrentUser()).resolves.toEqual(picker);
        expect(fetchMock).toHaveBeenCalledTimes(1);
        expect(headers(0).get("Authorization")).toBeNull();
    });

    it("obtains a fresh CSRF token for each session mutation", async () => {
        fetchMock
            .mockResolvedValueOnce(json(csrf))
            .mockResolvedValueOnce(new Response(null, { status: 204 }))
            .mockResolvedValueOnce(json({
                ...csrf,
                token: "new-token",
            }))
            .mockResolvedValueOnce(new Response(null, { status: 204 }));

        const credentials = {
            username: "picker",
        };

        await apiRequest("/tasks/1/start", credentials, {
            method: "POST",
        });

        await apiRequest("/tasks/1/complete", credentials, {
            method: "POST",
        });

        expect(fetchMock).toHaveBeenCalledTimes(4);

        expect(fetchMock.mock.calls[0][0])
            .toBe("/api/auth/csrf");

        expect(fetchMock.mock.calls[2][0])
            .toBe("/api/auth/csrf");

        const firstHeaders = new Headers(
            fetchMock.mock.calls[1][1]?.headers
        );

        const secondHeaders = new Headers(
            fetchMock.mock.calls[3][1]?.headers
        );

        expect(firstHeaders.get(csrf.headerName))
            .toBe(csrf.token);

        expect(secondHeaders.get(csrf.headerName))
            .toBe("new-token");
    });

    it("refreshes CSRF and retries a rejected mutation once", async () => {
        fetchMock
            .mockResolvedValueOnce(json(csrf))
            .mockResolvedValueOnce(
                new Response(null, {
                    status: 403,
                    headers: {
                        "X-CSRF-Error": "true",
                    },
                })
            )
            .mockResolvedValueOnce(json({
                ...csrf,
                token: "new-token",
            }))
            .mockResolvedValueOnce(
                new Response(null, {
                    status: 204,
                })
            );

        await expect(
            apiRequest(
                "/tasks/1/start",
                { username: "picker" },
                { method: "POST" }
            )
        ).resolves.toBeUndefined();

        expect(fetchMock).toHaveBeenCalledTimes(4);

        expect(fetchMock.mock.calls[0][0])
            .toBe("/api/auth/csrf");

        expect(fetchMock.mock.calls[1][0])
            .toBe("/api/tasks/1/start");

        expect(fetchMock.mock.calls[2][0])
            .toBe("/api/auth/csrf");

        expect(fetchMock.mock.calls[3][0])
            .toBe("/api/tasks/1/start");

        const retryOptions = fetchMock.mock.calls[3][1];
        const retryHeaders = new Headers(retryOptions?.headers);

        expect(retryOptions?.method).toBe("POST");

        expect(retryHeaders.get(csrf.headerName))
            .toBe("new-token");

        expect(retryHeaders.has("Authorization"))
            .toBe(false);
    });

    it("clears the browser workspace when a session is unauthorized", async () => {
        const expired = vi.fn();
        window.addEventListener(SESSION_EXPIRED_EVENT, expired);
        try {
            fetchMock.mockResolvedValueOnce(new Response(null, { status: 401 }));
            await expect(apiRequest("/tasks/my", { username: "picker" }))
                .rejects.toMatchObject({ status: 401 });
            expect(expired).toHaveBeenCalledOnce();
        } finally {
            window.removeEventListener(SESSION_EXPIRED_EVENT, expired);
        }
    });

    it("logs out with a CSRF-protected POST and no Basic header", async () => {
        fetchMock.mockResolvedValueOnce(json(csrf))
            .mockResolvedValueOnce(new Response(null, { status: 204 }));
        await signOut("picker");
        expect(fetchMock.mock.calls[1][0]).toBe("/api/auth/logout");
        expect(fetchMock.mock.calls[1][1]?.method).toBe("POST");
        expect(headers(1).get("X-XSRF-TOKEN")).toBe(csrf.token);
        expect(headers(1).get("Authorization")).toBeNull();
    });

    it("preserves explicit Basic API-client compatibility", async () => {
        fetchMock.mockResolvedValueOnce(json(picker));
        await getCurrentUser({ username: "picker", password: "test-password" });
        expect(headers(0).get("Authorization")).toBe(`Basic ${btoa("picker:test-password")}`);
        expect(fetchMock.mock.calls[0][1]?.credentials).toBe("omit");
    });
});
