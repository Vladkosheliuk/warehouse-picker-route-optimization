import {
    fireEvent,
    render,
    screen,
    waitFor,
} from "@testing-library/react";

import {
    beforeEach,
    describe,
    expect,
    it,
    vi,
} from "vitest";

import LoginPage from "../pages/LoginPage";
import { getCurrentUser } from "../api/auth";

vi.mock("../api/auth", () => ({
    getCurrentUser: vi.fn(),
}));

const mockedGetCurrentUser = vi.mocked(getCurrentUser);

describe("LoginPage", () => {

    beforeEach(() => {
        vi.resetAllMocks();
    });

    function fillCredentials(
        username: string,
        password: string
    ) {
        fireEvent.change(screen.getByLabelText("Username"), {
            target: { value: username },
        });

        fireEvent.change(screen.getByLabelText("Password"), {
            target: { value: password },
        });
    }

    function submitLogin() {
        fireEvent.click(
            screen.getByRole("button", { name: /sign in/i })
        );
    }

    it("displays the login form", () => {
        render(<LoginPage onAuthenticated={vi.fn()} />);

        expect(
            screen.getByLabelText("Username")
        ).toBeInTheDocument();

        expect(
            screen.getByLabelText("Password")
        ).toBeInTheDocument();

        expect(
            screen.getByRole("button", { name: /sign in/i })
        ).toBeEnabled();
    });

    it("rejects empty credentials", () => {
        render(<LoginPage onAuthenticated={vi.fn()} />);

        submitLogin();

        expect(
            screen.getByText("Username is required.")
        ).toBeInTheDocument();

        expect(
            screen.getByText("Password is required.")
        ).toBeInTheDocument();

        expect(mockedGetCurrentUser).not.toHaveBeenCalled();
    });

    it("rejects a whitespace-only username", () => {
        render(<LoginPage onAuthenticated={vi.fn()} />);

        fillCredentials("   ", "TestPassword123!");
        submitLogin();

        expect(
            screen.getByText("Username is required.")
        ).toBeInTheDocument();

        expect(mockedGetCurrentUser).not.toHaveBeenCalled();
    });

    it("rejects a username containing a colon", () => {
        render(<LoginPage onAuthenticated={vi.fn()} />);

        fillCredentials("test:manager", "TestPassword123!");
        submitLogin();

        expect(
            screen.getByText("Invalid username format.")
        ).toBeInTheDocument();

        expect(mockedGetCurrentUser).not.toHaveBeenCalled();
    });

    it("clears validation errors when input changes", () => {
        render(<LoginPage onAuthenticated={vi.fn()} />);

        submitLogin();

        fireEvent.change(screen.getByLabelText("Username"), {
            target: { value: "test_manager" },
        });

        expect(
            screen.queryByText("Username is required.")
        ).not.toBeInTheDocument();

        expect(
            screen.getByText("Password is required.")
        ).toBeInTheDocument();
    });

    it("allows the password to be shown and hidden", () => {
        render(<LoginPage onAuthenticated={vi.fn()} />);

        const password = screen.getByLabelText("Password");

        expect(password).toHaveAttribute("type", "password");

        fireEvent.click(
            screen.getByRole("button", { name: "Show" })
        );

        expect(password).toHaveAttribute("type", "text");

        fireEvent.click(
            screen.getByRole("button", { name: "Hide" })
        );

        expect(password).toHaveAttribute("type", "password");
    });

    it.each(["MANAGER", "PICKER"] as const)(
        "authenticates a valid %s account",
        async (role) => {

            const onAuthenticated = vi.fn();

            const user = {
                username: "test_user",
                role,
            };

            mockedGetCurrentUser.mockResolvedValueOnce(user);

            render(
                <LoginPage onAuthenticated={onAuthenticated} />
            );

            fillCredentials(" test_user ", "TestPassword123!");
            submitLogin();

            await waitFor(() => {
                expect(onAuthenticated).toHaveBeenCalledWith(
                    {
                        username: "test_user",
                        password: "TestPassword123!",
                    },
                    user
                );
            });
        }
    );

    it("displays an authentication error", async () => {
        const onAuthenticated = vi.fn();

        mockedGetCurrentUser.mockRejectedValueOnce(
            new Error("Invalid username or password")
        );

        render(<LoginPage onAuthenticated={onAuthenticated} />);

        fillCredentials("test_manager", "WrongPassword123!");
        submitLogin();

        expect(
            await screen.findByText("Invalid username or password")
        ).toBeInTheDocument();

        expect(onAuthenticated).not.toHaveBeenCalled();

        expect(
            screen.getByRole("button", { name: /sign in/i })
        ).toBeEnabled();
    });

    it("disables the form while authentication is pending", async () => {
        mockedGetCurrentUser.mockReturnValueOnce(
            new Promise(() => {})
        );

        render(<LoginPage onAuthenticated={vi.fn()} />);

        fillCredentials("test_manager", "TestPassword123!");
        submitLogin();

        expect(
            screen.getByLabelText("Username")
        ).toBeDisabled();

        expect(
            screen.getByLabelText("Password")
        ).toBeDisabled();

        expect(
            screen.getByRole("button", { name: /signing in/i })
        ).toBeDisabled();

        expect(mockedGetCurrentUser).toHaveBeenCalledTimes(1);
    });

    it("handles network connection errors", async () => {
        mockedGetCurrentUser.mockRejectedValueOnce(
            new TypeError("Failed to fetch")
        );

        render(<LoginPage onAuthenticated={vi.fn()} />);

        fillCredentials("test_manager", "TestPassword123!");
        submitLogin();

        expect(
            await screen.findByText(
                "Unable to connect to the server. Please check your connection."
            )
        ).toBeInTheDocument();
    });

    it("handles authentication timeouts", async () => {
        mockedGetCurrentUser.mockRejectedValueOnce(
            new DOMException(
                "Request timed out",
                "TimeoutError"
            )
        );

        render(<LoginPage onAuthenticated={vi.fn()} />);

        fillCredentials("test_manager", "TestPassword123!");
        submitLogin();

        expect(
            await screen.findByText(
                "The server is taking too long to respond. Please try again."
            )
        ).toBeInTheDocument();
    });
});