import { useEffect, useState } from "react";

import { getWarehouses } from "../api/warehouses";
import { getUsers } from "../api/users";
import { listTasks } from "../api/pickingTasks";
import type { Credentials } from "../api/client";

interface Props {
    username: string;
    credentials: Credentials;
    onWarehouses: () => void;
    onUsers: () => void;
    onRoutes: () => void;
    onMaps: () => void;
    onTasks: () => void;
}

interface DashboardStats {
    totalWarehouses: number;
    activePickers: number;
    totalTasks: number;
    newTasks: number;
    assignedTasks: number;
    inProgressTasks: number;
    completedTasks: number;
    cancelledTasks: number;
}

export default function ManagerDashboard({
                                             username,
                                             credentials,
                                             onWarehouses,
                                             onUsers,
                                             onRoutes,
                                             onMaps,
                                             onTasks,
                                         }: Props) {
    const [stats, setStats] = useState<DashboardStats | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [refreshKey, setRefreshKey] = useState(0);

    useEffect(() => {
        let cancelled = false;

        async function loadDashboard() {
            setLoading(true);
            setError("");

            try {
                const [warehouses, users, tasks] = await Promise.all([
                    getWarehouses(credentials),
                    getUsers(credentials),
                    listTasks(credentials),
                ]);

                if (cancelled) {
                    return;
                }

                setStats({
                    totalWarehouses: warehouses.length,

                    activePickers: users.filter(
                        (user) => user.role === "PICKER" && user.active
                    ).length,

                    totalTasks: tasks.length,

                    newTasks: tasks.filter(
                        (task) => task.status === "NEW"
                    ).length,

                    assignedTasks: tasks.filter(
                        (task) => task.status === "ASSIGNED"
                    ).length,

                    inProgressTasks: tasks.filter(
                        (task) => task.status === "IN_PROGRESS"
                    ).length,

                    completedTasks: tasks.filter(
                        (task) => task.status === "COMPLETED"
                    ).length,

                    cancelledTasks: tasks.filter(
                        (task) => task.status === "CANCELLED"
                    ).length,
                });
            } catch (err) {
                if (!cancelled) {
                    setStats(null);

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
                                : "Unable to load dashboard statistics."
                        );
                    }
                }
            } finally {
                if (!cancelled) {
                    setLoading(false);
                }
            }
        }

        void loadDashboard();

        return () => {
            cancelled = true;
        };
    }, [credentials, refreshKey]);

    const activeTasks = stats
        ? stats.newTasks + stats.assignedTasks + stats.inProgressTasks
        : 0;

    const taskStatuses = stats
        ? [
            {
                label: "New",
                count: stats.newTasks,
                color: "#94a3b8",
            },
            {
                label: "Assigned",
                count: stats.assignedTasks,
                color: "#4169e1",
            },
            {
                label: "In progress",
                count: stats.inProgressTasks,
                color: "#e5a93d",
            },
            {
                label: "Completed",
                count: stats.completedTasks,
                color: "#22a06b",
            },
            {
                label: "Cancelled",
                count: stats.cancelledTasks,
                color: "#dc5263",
            },
        ]
        : [];

    return (
        <div>
            <div className="page-heading">
                <span className="eyebrow">
                    MANAGEMENT WORKSPACE
                </span>

                <h1>Manager Dashboard</h1>

                <p>
                    Welcome back, {username}. Manage your warehouse
                    operations from one workspace.
                </p>
            </div>

            <section
                className="dashboard-overview"
                aria-busy={loading}
            >
                <div className="dashboard-section-header">
                    <div>
                        <h2>Operations overview</h2>

                        <p>
                            Monitor the current state of your warehouse
                            operations.
                        </p>
                    </div>

                    <button
                        className="dashboard-refresh-button"
                        type="button"
                        disabled={loading}
                        onClick={() =>
                            setRefreshKey((previous) => previous + 1)
                        }
                    >
                        {loading ? "Refreshing..." : "Refresh data"}
                    </button>
                </div>

                {loading && (
                    <div
                        className="dashboard-loading"
                        role="status"
                    >
                        Loading dashboard statistics...
                    </div>
                )}

                {!loading && error && (
                    <div
                        className="dashboard-error"
                        role="alert"
                    >
                        <strong>Unable to load statistics</strong>

                        <p>{error}</p>

                        <button
                            type="button"
                            onClick={() =>
                                setRefreshKey((previous) => previous + 1)
                            }
                        >
                            Try again
                        </button>
                    </div>
                )}

                {!loading && !error && stats && (
                    <>
                        <div className="dashboard-stats-grid">
                            <article className="dashboard-stat-card">
                                <span className="dashboard-stat-label">
                                    Total warehouses
                                </span>

                                <strong className="dashboard-stat-value">
                                    {stats.totalWarehouses}
                                </strong>

                                <small>
                                    Registered warehouse facilities
                                </small>
                            </article>

                            <article className="dashboard-stat-card">
                                <span className="dashboard-stat-label">
                                    Active pickers
                                </span>

                                <strong className="dashboard-stat-value">
                                    {stats.activePickers}
                                </strong>

                                <small>
                                    Enabled picker accounts
                                </small>
                            </article>

                            <article className="dashboard-stat-card">
                                <span className="dashboard-stat-label">
                                    Active tasks
                                </span>

                                <strong
                                    className="dashboard-stat-value stat-warning"
                                >
                                    {activeTasks}
                                </strong>

                                <small>
                                    New, assigned and in progress
                                </small>
                            </article>

                            <article className="dashboard-stat-card">
                                <span className="dashboard-stat-label">
                                    Completed tasks
                                </span>

                                <strong
                                    className="dashboard-stat-value stat-success"
                                >
                                    {stats.completedTasks}
                                </strong>

                                <small>
                                    Successfully completed tasks
                                </small>
                            </article>
                        </div>

                        <div className="dashboard-task-overview">
                            <div className="dashboard-section-header">
                                <div>
                                    <h3>Picking task overview</h3>

                                    <p>
                                        Total picking tasks: {stats.totalTasks}
                                    </p>
                                </div>

                                <button
                                    className="dashboard-refresh-button"
                                    type="button"
                                    onClick={onTasks}
                                >
                                    View all tasks →
                                </button>
                            </div>

                            {stats.totalTasks === 0 ? (
                                <div className="dashboard-empty">
                                    No picking tasks have been created yet.
                                </div>
                            ) : (
                                <div
                                    className="dashboard-status-bar"
                                    aria-hidden="true"
                                >
                                    {taskStatuses.map((status) => (
                                        <div
                                            key={status.label}
                                            style={{
                                                width: `${
                                                    status.count /
                                                    stats.totalTasks *
                                                    100
                                                }%`,
                                                backgroundColor: status.color,
                                            }}
                                            title={`${status.label}: ${status.count}`}
                                        />
                                    ))}
                                </div>
                            )}

                            <div className="dashboard-status-list">
                                {taskStatuses.map((status) => (
                                    <div
                                        className="dashboard-status-item"
                                        key={status.label}
                                    >
                                        <span
                                            className="dashboard-status-dot"
                                            style={{
                                                backgroundColor: status.color,
                                            }}
                                            aria-hidden="true"
                                        />

                                        <span>{status.label}</span>

                                        <strong>{status.count}</strong>
                                    </div>
                                ))}
                            </div>
                        </div>
                    </>
                )}
            </section>

            <div className="dashboard-modules-heading">
                <h2>Warehouse operations</h2>

                <p>
                    Access warehouse management tools and picking operations.
                </p>
            </div>

            <div className="dashboard-grid">
                <article className="dashboard-card">
                    <div className="dashboard-card-icon">▤</div>

                    <h2>Warehouse Management</h2>

                    <p>Create, edit and manage warehouse records.</p>

                    <button onClick={onWarehouses} type="button">
                        Manage warehouses →
                    </button>
                </article>

                <article className="dashboard-card">
                    <div className="dashboard-card-icon">♙</div>

                    <h2>User Management</h2>

                    <p>
                        Create manager and picker accounts,
                        and view warehouse employees.
                    </p>

                    <button onClick={onUsers} type="button">
                        Manage employees →
                    </button>
                </article>

                <article className="dashboard-card">
                    <div className="dashboard-card-icon">⌁</div>

                    <h2>Route Optimization</h2>

                    <p>
                        Calculate routes and compare
                        weight-aware and S-shape algorithms.
                    </p>

                    <button onClick={onRoutes} type="button">
                        Open route planner →
                    </button>
                </article>

                <article className="dashboard-card">
                    <div className="dashboard-card-icon">▦</div>

                    <h2>Warehouse Maps</h2>

                    <p>
                        Import warehouse layouts from JSON,
                        preview nodes and connections,
                        and export stored maps.
                    </p>

                    <button onClick={onMaps} type="button">
                        Open warehouse maps →
                    </button>
                </article>

                <article className="dashboard-card">
                    <div className="dashboard-card-icon">☷</div>

                    <h2>Picking Tasks</h2>

                    <p>
                        Create picking tasks, assign pickers
                        and monitor picking progress.
                    </p>

                    <button onClick={onTasks} type="button">
                        Manage picking tasks →
                    </button>
                </article>
            </div>
        </div>
    );
}