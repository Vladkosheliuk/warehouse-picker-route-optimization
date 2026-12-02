import { useState } from "react";
import type { FormEvent } from "react";
import { signIn } from "../api/auth";
import type { CurrentUser } from "../api/auth";
import type { Credentials } from "../api/client";
import "./LoginPage.css";

interface LoginPageProps {
    onAuthenticated: (
        credentials: Credentials,
        user: CurrentUser
    ) => void;
}

export default function LoginPage({ onAuthenticated }: LoginPageProps) {
    const [username, setUsername] = useState("");
    const [password, setPassword] = useState("");
    const [showPassword, setShowPassword] = useState(false);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");

    async function handleLogin(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (loading) return;

        const loginUsername = username.trim();
        if (!loginUsername) {
            setError("Username is required.");
            return;
        }
        if (loginUsername.includes(":")) {
            setError("Invalid username format.");
            return;
        }
        if (!password.trim()) {
            setError("Password is required.");
            return;
        }

        setLoading(true);
        setError("");

        try {
            const user = await signIn(loginUsername, password);
            setPassword("");
            onAuthenticated({username: user.username}, user);

        } catch (err) {
            const errorName =
                typeof err === "object" &&
                err !== null &&
                "name" in err
                    ? err.name
                    : undefined;

            if (
                errorName === "AbortError" ||
                errorName === "TimeoutError"
            ) {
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
                        : "Unable to sign in."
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
                            <label htmlFor="login-username">Username</label>
                            <input
                                id="login-username"
                                type="text"
                                value={username}
                                autoComplete="username"
                                onChange={(event) => {
                                    setUsername(event.target.value);
                                    setError("");
                                }}
                                placeholder="Enter your username"
                                disabled={loading}
                                required
                            />

                            <label htmlFor="login-password">Password</label>
                            <div className="login-password-field">
                                <input
                                    id="login-password"
                                    type={showPassword ? "text" : "password"}
                                    value={password}
                                    autoComplete="current-password"
                                    onChange={(event) => {
                                        setPassword(event.target.value);
                                        setError("");
                                    }}
                                    placeholder="Enter your password"
                                    disabled={loading}
                                    required
                                />
                                <button
                                    className="login-password-toggle"
                                    type="button"
                                    aria-controls="login-password"
                                    aria-pressed={showPassword}
                                    disabled={loading}
                                    onClick={() => setShowPassword((visible) => !visible)}
                                >
                                    {showPassword ? "Hide" : "Show"}
                                </button>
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
