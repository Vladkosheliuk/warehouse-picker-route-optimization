import {useCallback, useEffect, useState} from "react";

import LoginPage from "./pages/LoginPage";
import ManagerDashboard from "./pages/ManagerDashboard";
import PickerDashboard from "./pages/PickerDashboard";
import WarehousesPage from "./pages/WarehousesPage";
import UsersPage from "./pages/UsersPage";
import WarehouseMapsPage from "./pages/WarehouseMapsPage";
import PickingTasksPage from "./pages/PickingTasksPage";
import PickerWorkspace from "./pages/PickerWorkspace";
import RoutePlannerPage from "./pages/RoutePlannerPage";
import ProductsInventoryPage from "./pages/ProductsInventoryPage";
import CompletedOrdersPage from "./pages/CompletedOrdersPage";

import {ApiError, resetSessionClient, SESSION_EXPIRED_EVENT} from "./api/client";
import type {Credentials} from "./api/client";
import {getCurrentUser, signOut} from "./api/auth";
import type {CurrentUser} from "./api/auth";

import "./App.css";

type Page =
    | "dashboard"
    | "planner"
    | "warehouses"
    | "maps"
    | "inventory"
    | "users"
    | "tasks"
    | "completed"
    | "about";

const pages: readonly Page[] = [
    "dashboard",
    "planner",
    "warehouses",
    "maps",
    "inventory",
    "users",
    "tasks",
    "completed",
    "about",
];

function readPageFromUrl(): Page {
    const path = window.location.hash.slice(2);

    return pages.find((page) => page === path) ?? "dashboard";
}

function AboutAlgorithms() {
    return (
        <>
            <div className="page-heading">
                <span className="eyebrow">METHODOLOGY</span>

                <h1>Routing algorithms</h1>

                <p>
                    Compare an inventory-aware and weight-aware
                    hybrid optimization algorithm against the
                    standard S-shape baseline.
                </p>
            </div>

            <div className="about-grid">
                <article className="info-panel">
                    <span className="algorithm-tag">01</span>

                    <h2>Hybrid route optimization</h2>

                    <p>
                        Combines dynamic programming for smaller
                        problems with heuristic search and local
                        optimization for larger picking orders.
                    </p>

                    <p>
                        The algorithm considers walking distance
                        and accumulated load-distance when
                        determining the picking sequence.
                    </p>
                </article>

                <article className="info-panel">
                    <span className="algorithm-tag">02</span>

                    <h2>Dijkstra shortest paths</h2>

                    <p>
                        Represents the warehouse as a weighted
                        graph of nodes and connections.
                    </p>

                    <p>
                        Dijkstra's algorithm calculates shortest
                        paths between picking locations while
                        respecting one-way and bidirectional
                        connections.
                    </p>
                </article>

                <article className="info-panel">
                    <span className="algorithm-tag">03</span>

                    <h2>Inventory-aware optimization</h2>

                    <p>
                        Evaluates alternative storage locations
                        based on available stock, required
                        quantities and product weight.
                    </p>

                    <p>
                        Products can be collected from different
                        locations when sufficient stock is
                        available.
                    </p>
                </article>

                <article className="info-panel">
                    <span className="algorithm-tag">04</span>

                    <h2>S-shape baseline</h2>

                    <p>
                        Groups picking locations by aisle
                        coordinates and alternates traversal
                        direction between aisles.
                    </p>

                    <p>
                        Provides a reference route for evaluating
                        the performance of the hybrid optimizer.
                    </p>
                </article>

                <article className="info-panel">
                    <span className="algorithm-tag">05</span>

                    <h2>Route recommendation</h2>

                    <p>
                        Compares the optimized route with the
                        S-shape baseline using walking distance
                        and load-distance.
                    </p>

                    <p>
                        When a feasible baseline is available,
                        the optimized route is recommended only
                        if neither metric is worse. Otherwise,
                        the baseline is selected.
                    </p>
                </article>

                <article className="info-panel">
                    <span className="algorithm-tag">06</span>

                    <h2>Performance metrics</h2>

                    <p>
                        Walking distance measures the total
                        length of the planned picking route
                        in metres.
                    </p>

                    <p>
                        Load-distance is the sum of the carried
                        product weight multiplied by the
                        distance travelled on each segment,
                        expressed in kg·m.
                    </p>

                    <p>
                        Improvements depend on the warehouse
                        layout, stock distribution and order
                        composition. Global optimality is not
                        guaranteed for every order.
                    </p>
                </article>
            </div>
        </>
    );
}

export default function App() {
    const [page, setActivePage] = useState<Page>(readPageFromUrl);
    const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

    const setPage = useCallback((nextPage: Page) => {
        const hash = `#/${nextPage}`;

        if (window.location.hash !== hash) {
            window.location.hash = hash;
        }

        setActivePage(nextPage);
        setMobileMenuOpen(false);
    }, []);

    useEffect(() => {
        function handleNavigation() {
            setActivePage(readPageFromUrl());
            setMobileMenuOpen(false);
        }

        window.addEventListener("hashchange", handleNavigation);

        return () => {
            window.removeEventListener("hashchange", handleNavigation);
        };
    }, []);

    const [credentials, setCredentials] =
        useState<Credentials | null>(null);

    const [currentUser, setCurrentUser] =
        useState<CurrentUser | null>(null);

    const [checkingSession, setCheckingSession] = useState(true);
    const [sessionError, setSessionError] = useState("");
    const [sessionAttempt, setSessionAttempt] = useState(0);
    const [loggingOut, setLoggingOut] = useState(false);
    const [logoutError, setLogoutError] = useState("");

    const clearAuthentication = useCallback(() => {
        resetSessionClient();
        setCredentials(null);
        setCurrentUser(null);
        setLogoutError("");
    }, []);

    useEffect(() => {
        const onExpired = () => clearAuthentication();
        window.addEventListener(SESSION_EXPIRED_EVENT, onExpired);
        return () => window.removeEventListener(SESSION_EXPIRED_EVENT, onExpired);
    }, [clearAuthentication]);

    useEffect(() => {
        let active = true;
        setCheckingSession(true);
        setSessionError("");
        void getCurrentUser()
            .then((user) => {
                if (!active) return;
                setCredentials({username: user.username});
                setCurrentUser(user);
            })
            .catch((cause: unknown) => {
                if (!active) return;
                if (cause instanceof ApiError && cause.status === 401) {
                    clearAuthentication();
                } else {
                    setSessionError("Unable to verify your session. Check the connection and retry.");
                }
            })
            .finally(() => {
                if (active) setCheckingSession(false);
            });
        return () => {
            active = false;
        };
    }, [sessionAttempt, clearAuthentication]);

    async function handleLogout() {
        if (!currentUser || loggingOut) return;
        setLoggingOut(true);
        setLogoutError("");
        try {
            await signOut(currentUser.username);
            clearAuthentication();
        } catch (cause) {
            setLogoutError(cause instanceof Error
                ? `Unable to sign out: ${cause.message}`
                : "Unable to sign out. Please retry.");
        } finally {
            setLoggingOut(false);
        }
    }

    if (checkingSession || sessionError) {
        return (
            <main className="login-page">
                <section className="login-form-container" role="status">
                    <h2>{sessionError ? "Connection unavailable" : "Checking your session..."}</h2>
                    {sessionError && (
                        <>
                            <p>{sessionError}</p>
                            <button type="button" onClick={() => setSessionAttempt((n) => n + 1)}>
                                Retry
                            </button>
                        </>
                    )}
                </section>
            </main>
        );
    }

    if (!credentials || !currentUser) {
        return (
            <LoginPage
                onAuthenticated={(_loginCredentials, user) => {
                    setCredentials({username: user.username});
                    setCurrentUser(user);

                    if (!window.location.hash.startsWith("#/")) {
                        setPage("dashboard");
                    }
                }}
            />
        );
    }

    const isManager = currentUser.role === "MANAGER";

    const titles: Record<Page, string> = {
        dashboard: isManager
            ? "Manager Dashboard"
            : "Picker Dashboard",
        planner: "Route Planner",
        warehouses: "Warehouses",
        maps: "Warehouse Maps",
        inventory: "Products & Inventory",
        users: "User Management",
        tasks: isManager
            ? "Picking Tasks"
            : "My Picking Tasks",
        completed: "Completed Orders",
        about: "Algorithms",
    };

    const pageTitle = titles[page];

    return (
        <div className="app-shell">
            <aside className="sidebar">
                <div className="brand">
                    <div className="brand-mark">W</div>

                    <div>
                        <strong>PickerRoute</strong>
                        <span>Warehouse intelligence</span>
                    </div>
                </div>

                <button
                    type="button"
                    className="mobile-menu-toggle"
                    aria-expanded={mobileMenuOpen}
                    aria-controls="main-navigation"
                    onClick={() => setMobileMenuOpen((open) => !open)}
                >
                    <span aria-hidden="true">
                        {mobileMenuOpen ? "✕" : "☰"}
                    </span>

                    {mobileMenuOpen ? "Close menu" : "Menu"}
                </button>

                <div className="sidebar-label">
                    WORKSPACE
                </div>

                <nav
                    id="main-navigation"
                    className={`side-nav ${mobileMenuOpen ? "is-open" : ""}`}
                    aria-label="Main navigation"
                >
                    <button
                        type="button"
                        className={`nav-button ${
                            page === "dashboard" ? "active" : ""
                        }`}
                        onClick={() => setPage("dashboard")}
                    >
                        <span className="nav-symbol">⌂</span>
                        Dashboard
                    </button>

                    {isManager && (
                        <button
                            type="button"
                            className={`nav-button ${
                                page === "planner" ? "active" : ""
                            }`}
                            onClick={() => setPage("planner")}
                        >
                            <span className="nav-symbol">▦</span>
                            Route Planner
                        </button>
                    )}

                    <button
                        type="button"
                        className={`nav-button ${
                            page === "tasks" ? "active" : ""
                        }`}
                        onClick={() => setPage("tasks")}
                    >
                        <span className="nav-symbol">☷</span>

                        {isManager
                            ? "Picking Tasks"
                            : "My Picking Tasks"}
                    </button>

                    {!isManager && (
                        <button
                            type="button"
                            className={`nav-button ${
                                page === "completed" ? "active" : ""
                            }`}
                            onClick={() => setPage("completed")}
                        >
                            <span className="nav-symbol">✓</span>
                            Completed Orders
                        </button>
                    )}

                    {isManager && (
                        <>
                            <button
                                type="button"
                                className={`nav-button ${
                                    page === "warehouses"
                                        ? "active"
                                        : ""
                                }`}
                                onClick={() =>
                                    setPage("warehouses")
                                }
                            >
                                <span className="nav-symbol">
                                    ▤
                                </span>

                                Warehouses
                            </button>

                            <button
                                type="button"
                                className={`nav-button ${
                                    page === "maps" ? "active" : ""
                                }`}
                                onClick={() => setPage("maps")}
                            >
                                <span className="nav-symbol">
                                    ▦
                                </span>

                                Warehouse Maps
                            </button>

                            <button
                                type="button"
                                className={`nav-button ${
                                    page === "inventory"
                                        ? "active"
                                        : ""
                                }`}
                                onClick={() =>
                                    setPage("inventory")
                                }
                            >
                                <span className="nav-symbol">
                                    ▣
                                </span>

                                Products &amp; Inventory
                            </button>

                            <button
                                type="button"
                                className={`nav-button ${
                                    page === "users" ? "active" : ""
                                }`}
                                onClick={() => setPage("users")}
                            >
                                <span className="nav-symbol">
                                    ♙
                                </span>

                                User Management
                            </button>
                        </>
                    )}

                    <button
                        type="button"
                        className={`nav-button ${
                            page === "about" ? "active" : ""
                        }`}
                        onClick={() => setPage("about")}
                    >
                        <span className="nav-symbol">ⓘ</span>

                        About algorithms
                    </button>
                </nav>

                <div className="sidebar-bottom">
                    <div className="sidebar-info">
                        <span className="status-dot"/>

                        Spring Boot API
                    </div>

                    <small>Java 21 · React · PostgreSQL</small>

                    <small>Academic project · 2026</small>
                </div>
            </aside>

            <div className="main-shell">
                <header className="topbar">
                    <div className="breadcrumb">
                        Workspace <span>/</span>{" "}
                        <strong>{pageTitle}</strong>
                    </div>

                    <div className="topbar-right">
                        <span className="environment-label">
                            LOCAL ENVIRONMENT
                        </span>

                        <button
                            className="logout-button"
                            onClick={() => void handleLogout()}
                            disabled={loggingOut}
                            type="button"
                        >
                            {loggingOut ? "Disconnecting..." : "Disconnect"}
                        </button>
                    </div>
                </header>

                <main className="main-content">
                    {logoutError && <div className="error-message" role="alert">{logoutError}</div>}
                    {page === "dashboard" ? (
                        isManager ? (
                            <ManagerDashboard
                                username={currentUser.username}
                                credentials={credentials}
                                onWarehouses={() =>
                                    setPage("warehouses")
                                }
                                onUsers={() => setPage("users")}
                                onRoutes={() => setPage("planner")}
                                onMaps={() => setPage("maps")}
                                onTasks={() => setPage("tasks")}
                            />
                        ) : (
                            <PickerDashboard
                                username={currentUser.username}
                                credentials={credentials}
                                onRoutes={() => setPage("tasks")}
                                onCompleted={() => setPage("completed")}
                                onUnauthorized={clearAuthentication}
                            />
                        )
                    ) : page === "tasks" ? (
                        isManager ? (
                            <PickingTasksPage credentials={credentials} role="MANAGER"/>
                        ) : (
                            <PickerWorkspace credentials={credentials} onUnauthorized={clearAuthentication}/>
                        )
                    ) : page === "completed" && !isManager ? (
                        <CompletedOrdersPage
                            credentials={credentials}
                            onUnauthorized={clearAuthentication}
                        />
                    ) : page === "inventory" && isManager ? (
                        <ProductsInventoryPage
                            credentials={credentials}
                        />
                    ) : page === "maps" && isManager ? (
                        <WarehouseMapsPage
                            credentials={credentials}
                        />
                    ) : page === "warehouses" && isManager ? (
                        <WarehousesPage
                            credentials={credentials}
                        />
                    ) : page === "users" && isManager ? (
                        <UsersPage
                            credentials={credentials}
                        />
                    ) : page === "planner" && isManager ? (
                        <RoutePlannerPage
                            credentials={credentials}
                            role="MANAGER"
                            onUnauthorized={clearAuthentication}
                        />
                    ) : page === "about" ? (
                        <AboutAlgorithms/>
                    ) : (
                        <div
                            className="error-message"
                            role="alert"
                        >
                            Access denied.
                        </div>
                    )}
                </main>

                <footer className="footer">
                    Warehouse Picker Route Optimization Platform

                    <span>Bachelor's project · 2026</span>
                </footer>
            </div>
        </div>
    );
}
