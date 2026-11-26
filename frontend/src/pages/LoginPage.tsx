import { useState } from "react";
import type { SubmitEvent } from "react";
import { getCurrentUser } from "../api/auth";
import type { CurrentUser } from "../api/auth";
import type { Credentials } from "../api/client";
import "./LoginPage.css";

interface LoginPageProps {
    onAuthenticated: (
        credentials: Credentials,
        user: CurrentUser
    ) => void;
}

export default function LoginPage({
                                      onAuthenticated,
                                  }: LoginPageProps) {
    const [username, setUsername] = useState("");
    const [password, setPassword] = useState("");
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");
    const [showPassword, setShowPassword] = useState(false);

    const [fieldErrors, setFieldErrors] = useState<{
        username?: string;
        password?: string;
    }>({});

    async function handleLogin(event: SubmitEvent<HTMLFormElement>) {
        event.preventDefault();

        if (loading) {
            return;
        }

        setError("");

        const credentials: Credentials = {
            username: username.trim(),
            password,
        };

        const errors: {
            username?: string;
            password?: string;
        } = {};

        if (!credentials.username) {
            errors.username = "Username is required.";
        } else if (credentials.username.includes(":")) {
            errors.username = "Invalid username format.";
        }

        if (!credentials.password) {
            errors.password = "Password is required.";
        }

        setFieldErrors(errors);

        if (Object.keys(errors).length > 0) {
            return;
        }

        setLoading(true);

        try {
            const user = await getCurrentUser(credentials);
            onAuthenticated(credentials, user);
        } catch (err) {
            if (err instanceof DOMException && err.name === "TimeoutError") {
                setError(
                    "The server is taking too long to respond. Please try again."
                );
            } else if (err instanceof TypeError) {
                setError(
                    "Unable to connect to the server. Please check your connection."
                );
            } else {
                setError(
                    err instanceof Error
                        ? err.message
                        : "Unable to sign in. Please try again."
                );
            }
        } finally {
            setLoading(false);
        }
    }

    return (
        <main className="login-page">
            <div className="login-container">
                <section className="login-intro">
                    <div className="login-logo">
                        <span>W</span>
                        <strong>PickerRoute</strong>
                    </div>

                    <div className="login-intro-content">
            <span className="login-eyebrow">
              WAREHOUSE MANAGEMENT PLATFORM
            </span>

                        <h1>
                            Optimize every route.
                            <br />
                            Simplify every pick.
                        </h1>

                        <p>
                            A centralized workspace for warehouse managers
                            and order pickers.
                        </p>

                        <div className="login-features">
                            <div>Warehouse management</div>
                            <div>Intelligent route planning</div>
                            <div>Picking operations</div>
                        </div>
                    </div>

                    <small>
                        Warehouse Picker Route Optimization Platform · 2026
                    </small>
                </section>

                <section className="login-form-section">
                    <div className="login-form-container">
                        <span className="login-eyebrow">WELCOME BACK</span>

                        <h2>Sign in to your account</h2>

                        <p>
                            Enter the credentials provided by your
                            warehouse administrator.
                        </p>

                        <form onSubmit={handleLogin} noValidate aria-busy={loading}>
                            <div className="login-field">
                                <label htmlFor="login-username">
                                    Username
                                </label>

                                <input
                                    id="login-username"
                                    name="username"
                                    type="text"
                                    value={username}
                                    autoComplete="username"
                                    autoCapitalize="none"
                                    spellCheck={false}
                                    disabled={loading}
                                    required
                                    aria-invalid={Boolean(fieldErrors.username)}
                                    aria-describedby={
                                        fieldErrors.username
                                            ? "login-username-error"
                                            : undefined
                                    }
                                    onChange={(event) => {
                                        setUsername(event.target.value);
                                        setFieldErrors((previous) => ({
                                            ...previous,
                                            username: undefined,
                                        }));
                                        setError("");
                                    }}
                                    placeholder="Enter your username"
                                />

                                {fieldErrors.username && (
                                    <span
                                        id="login-username-error"
                                        className="login-field-error"
                                        role="alert"
                                    >
                {fieldErrors.username}
            </span>
                                )}
                            </div>

                            <div className="login-field">
                                <label htmlFor="login-password">
                                    Password
                                </label>

                                <div className="login-password-wrapper">
                                    <input
                                        id="login-password"
                                        name="password"
                                        type={showPassword ? "text" : "password"}
                                        value={password}
                                        autoComplete="current-password"
                                        disabled={loading}
                                        required
                                        aria-invalid={Boolean(fieldErrors.password)}
                                        aria-describedby={
                                            fieldErrors.password
                                                ? "login-password-error"
                                                : undefined
                                        }
                                        onChange={(event) => {
                                            setPassword(event.target.value);
                                            setFieldErrors((previous) => ({
                                                ...previous,
                                                password: undefined,
                                            }));
                                            setError("");
                                        }}
                                        placeholder="Enter your password"
                                    />

                                    <button
                                        type="button"
                                        className="login-password-toggle"
                                        disabled={loading}
                                        aria-controls="login-password"
                                        onClick={() => setShowPassword((previous) => !previous)}
                                    >
                                        {showPassword ? "Hide" : "Show"}
                                    </button>
                                </div>

                                {fieldErrors.password && (
                                    <span
                                        id="login-password-error"
                                        className="login-field-error"
                                        role="alert"
                                    >
                {fieldErrors.password}
            </span>
                                )}
                            </div>

                            {error && (
                                <div className="login-error" role="alert">
                                    {error}
                                </div>
                            )}

                            <button type="submit" disabled={loading}>
                                {loading ? "Signing in..." : "Sign in →"}
                            </button>
                        </form>

                        <div className="login-note">
                            Your access level is automatically determined
                            by your account permissions.
                        </div>
                    </div>
                </section>
            </div>
        </main>
    );
}
