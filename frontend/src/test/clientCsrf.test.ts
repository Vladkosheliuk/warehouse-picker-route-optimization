import {
    afterEach,
    beforeEach,
    describe,
    expect,
    it,
    vi,
} from "vitest";

import {
    apiRequest,
    resetSessionClient,
} from "../api/client";

const credentials = {
    username: "manager",
};

const endpoint = "/catalog/warehouses/1/inventory/8";

const request: RequestInit = {
    method: "PUT",
    body: JSON.stringify({
        name: "Updated product",
    }),
};

const fetchMock = vi.fn<typeof fetch>();

function csrfResponse(token: string): Response {
    return new Response(
        JSON.stringify({
            headerName: "X-XSRF-TOKEN",
            token,
        }),
        {
            status: 200,
            headers: {
                "Content-Type": "application/json",
            },
        }
    );
}

function csrfError(): Response {
    return new Response(null, {
        status: 403,
        headers: {
            "X-CSRF-Error": "true",
        },
    });
}

function successResponse(): Response {
    return new Response(null, {
        status: 204,
    });
}

beforeEach(() => {
    resetSessionClient();
    fetchMock.mockReset();

    vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
    resetSessionClient();
    vi.unstubAllGlobals();
});

describe("CSRF token handling", () => {
    it("obtains a fresh token before each update", async () => {
        fetchMock
            .mockResolvedValueOnce(csrfResponse("first-token"))
            .mockResolvedValueOnce(successResponse())
            .mockResolvedValueOnce(csrfResponse("second-token"))
            .mockResolvedValueOnce(successResponse());

        await apiRequest(endpoint, credentials, request);
        await apiRequest(endpoint, credentials, request);

        expect(fetchMock).toHaveBeenCalledTimes(4);

        const firstHeaders = new Headers(
            fetchMock.mock.calls[1][1]?.headers
        );

        const secondHeaders = new Headers(
            fetchMock.mock.calls[3][1]?.headers
        );

        expect(
            firstHeaders.get("X-XSRF-TOKEN")
        ).toBe("first-token");

        expect(
            secondHeaders.get("X-XSRF-TOKEN")
        ).toBe("second-token");
    });

    it("refreshes the token and retries a rejected request", async () => {
        fetchMock
            .mockResolvedValueOnce(csrfResponse("old-token"))
            .mockResolvedValueOnce(csrfError())
            .mockResolvedValueOnce(csrfResponse("new-token"))
            .mockResolvedValueOnce(successResponse());

        await expect(
            apiRequest(endpoint, credentials, request)
        ).resolves.toBeUndefined();

        expect(fetchMock).toHaveBeenCalledTimes(4);

        const retryOptions = fetchMock.mock.calls[3][1];
        const retryHeaders = new Headers(retryOptions?.headers);

        expect(
            retryHeaders.get("X-XSRF-TOKEN")
        ).toBe("new-token");

        expect(retryOptions?.method).toBe("PUT");
        expect(retryOptions?.body).toBe(request.body);
    });

    it("does not retry a normal forbidden response", async () => {
        fetchMock
            .mockResolvedValueOnce(csrfResponse("valid-token"))
            .mockResolvedValueOnce(
                new Response(null, {
                    status: 403,
                })
            );

        await expect(
            apiRequest(endpoint, credentials, request)
        ).rejects.toMatchObject({
            status: 403,
            message: "You do not have permission",
        });

        expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it("does not retry indefinitely", async () => {
        fetchMock
            .mockResolvedValueOnce(csrfResponse("old-token"))
            .mockResolvedValueOnce(csrfError())
            .mockResolvedValueOnce(csrfResponse("new-token"))
            .mockResolvedValueOnce(csrfError());

        await expect(
            apiRequest(endpoint, credentials, request)
        ).rejects.toMatchObject({
            status: 403,
        });

        expect(fetchMock).toHaveBeenCalledTimes(4);
    });

    it("does not repeat a request after a network error", async () => {
        fetchMock
            .mockResolvedValueOnce(csrfResponse("valid-token"))
            .mockRejectedValueOnce(
                new TypeError("Network error")
            );

        await expect(
            apiRequest(endpoint, credentials, request)
        ).rejects.toThrow("Network error");

        expect(fetchMock).toHaveBeenCalledTimes(2);
    });
});
