import { fireEvent, render, screen, waitFor, act } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import LoginPage from "../pages/LoginPage";
import { signIn } from "../api/auth";
import type { CurrentUser } from "../api/auth";
import { ApiError } from "../api/client";

vi.mock("../api/auth", () => ({ signIn: vi.fn() }));

const signInMock = vi.mocked(signIn);
const password = "TestPassword123!";

function renderLogin() {
    const onAuthenticated = vi.fn();
    render(<LoginPage onAuthenticated={onAuthenticated} />);
    return onAuthenticated;
}

function enterCredentials(username: string, value: string) {
    fireEvent.change(screen.getByLabelText("Username", { exact: true }), {
        target: { value: username },
    });
    fireEvent.change(screen.getByLabelText("Password", { exact: true }), {
        target: { value },
    });
}

function submit() {
    fireEvent.click(screen.getByRole("button", { name: /sign in/i }));
}

beforeEach(() => {
    signInMock.mockReset();
});

describe("LoginPage", () => {
    it("displays the login form", () => {
        renderLogin();
        expect(screen.getByRole("heading", { name: "Sign in to your account" })).toBeInTheDocument();
        expect(screen.getByLabelText("Username", { exact: true })).toBeInTheDocument();
        expect(screen.getByLabelText("Password", { exact: true })).toHaveAttribute("type", "password");
    });

    it("rejects empty credentials", () => {
        const onAuthenticated = renderLogin();
        submit();
        expect(screen.getByText("Username is required.")).toBeInTheDocument();
        expect(signInMock).not.toHaveBeenCalled();
        expect(onAuthenticated).not.toHaveBeenCalled();
    });

    it("rejects a whitespace-only username", () => {
        renderLogin();
        enterCredentials("   ", password);
        submit();
        expect(screen.getByText("Username is required.")).toBeInTheDocument();
        expect(signInMock).not.toHaveBeenCalled();
    });

    it("rejects a username containing a colon", () => {
        renderLogin();
        enterCredentials("test:manager", password);
        submit();
        expect(screen.getByText("Invalid username format.")).toBeInTheDocument();
        expect(signInMock).not.toHaveBeenCalled();
    });

    it("clears validation errors when input changes", () => {
        renderLogin();
        enterCredentials("test_manager", "");
        submit();
        expect(screen.getByText("Password is required.")).toBeInTheDocument();
        expect(signInMock).not.toHaveBeenCalled();
        fireEvent.change(screen.getByLabelText("Password", { exact: true }), { target: { value: password } });
        expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });

    it("allows the password to be shown and hidden", () => {
        renderLogin();
        const input = screen.getByLabelText("Password", { exact: true });
        expect(input).toHaveAttribute("type", "password");
        fireEvent.click(screen.getByRole("button", { name: "Show" }));
        expect(input).toHaveAttribute("type", "text");
        fireEvent.click(screen.getByRole("button", { name: "Hide" }));
        expect(input).toHaveAttribute("type", "password");
        expect(signInMock).not.toHaveBeenCalled();
    });

    it.each(["MANAGER", "PICKER"] as const)("authenticates a valid %s account", async (role) => {
        const user: CurrentUser = { username: "test_user", role };
        signInMock.mockResolvedValueOnce(user);
        const onAuthenticated = renderLogin();
        enterCredentials(" test_user ", password);
        submit();
        await waitFor(() => expect(onAuthenticated).toHaveBeenCalledWith({ username: "test_user" }, user));
        expect(signInMock).toHaveBeenCalledWith("test_user", password);
        expect(signInMock).toHaveBeenCalledTimes(1);
        expect(onAuthenticated).toHaveBeenCalledTimes(1);
        expect(screen.getByLabelText("Password", { exact: true })).toHaveValue("");
    });

    it("displays an authentication error", async () => {
        signInMock.mockRejectedValueOnce(new ApiError(401, "Invalid username or password"));
        const onAuthenticated = renderLogin();
        enterCredentials("test_manager", "WrongPassword123!");
        submit();
        expect(await screen.findByText("Invalid username or password")).toBeInTheDocument();
        expect(onAuthenticated).not.toHaveBeenCalled();
        expect(screen.getByRole("button", { name: /sign in/i })).toBeEnabled();
    });

    it("disables the form while authentication is pending", async () => {
        let resolve!: (user: CurrentUser) => void;
        signInMock.mockReturnValueOnce(new Promise<CurrentUser>((done) => { resolve = done; }));
        const onAuthenticated = renderLogin();
        enterCredentials("test_manager", password);
        submit();
        expect(screen.getByLabelText("Username", { exact: true })).toBeDisabled();
        expect(screen.getByLabelText("Password", { exact: true })).toBeDisabled();
        expect(screen.getByRole("button", { name: "Show" })).toBeDisabled();
        const submitButton = screen.getByRole("button", { name: /signing in/i });
        expect(submitButton).toBeDisabled();
        fireEvent.click(submitButton);
        expect(signInMock).toHaveBeenCalledTimes(1);
        const user: CurrentUser = { username: "test_manager", role: "MANAGER" };
        await act(async () => { resolve(user); });
        expect(onAuthenticated).toHaveBeenCalledWith({ username: user.username }, user);
        expect(screen.getByLabelText("Username", { exact: true })).toBeEnabled();
    });

    it("handles network connection errors", async () => {
        signInMock.mockRejectedValueOnce(new TypeError("Failed to fetch"));
        const onAuthenticated = renderLogin();
        enterCredentials("test_manager", password);
        submit();
        expect(await screen.findByText("Unable to connect to the server. Please check your connection.")).toBeInTheDocument();
        expect(onAuthenticated).not.toHaveBeenCalled();
    });

    it("handles authentication timeouts", async () => {
        signInMock.mockRejectedValueOnce(new DOMException("The operation timed out", "TimeoutError"));
        const onAuthenticated = renderLogin();
        enterCredentials("test_manager", password);
        submit();
        expect(await screen.findByText("The server is taking too long to respond. Please try again.")).toBeInTheDocument();
        expect(onAuthenticated).not.toHaveBeenCalled();
        expect(screen.getByRole("button", { name: /sign in/i })).toBeEnabled();
    });
});