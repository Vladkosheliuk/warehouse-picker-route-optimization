import { useEffect, useMemo, useState } from "react";
import type { Credentials } from "../api/client";
import { listMyTasks } from "../api/pickingTasks";
import type { PickingTask } from "../api/pickingTasks";
import "./PickerDashboard.css";

interface Props {
    username: string;
    credentials: Credentials;
    onRoutes: () => void;
    onCompleted: () => void;
    onUnauthorized?: () => void;
}

function quantities(task: PickingTask) {
    const required = task.items.reduce(
        (sum, item) => sum + item.requiredQuantity,
        0
    );

    const collected = task.items.reduce(
        (sum, item) => sum + item.collectedQuantity,
        0
    );

    return {
        required,
        collected,
        remaining: Math.max(0, required - collected)
    };
}

function durationMs(task: PickingTask): number | null {
    if (!task.startedAt || !task.completedAt) return null;

    const duration =
        Date.parse(task.completedAt) - Date.parse(task.startedAt);

    return Number.isFinite(duration) && duration >= 0
        ? duration
        : null;
}

function formatDuration(ms: number | null) {
    if (ms === null) return "—";

    const seconds = Math.floor(ms / 1000);
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);

    if (hours > 0) return `${hours}h ${minutes}m`;
    if (minutes > 0) return `${minutes}m ${seconds % 60}s`;

    return `${seconds}s`;
}

function activityTime(task: PickingTask) {
    const time = Date.parse(
        task.completedAt ??
        task.startedAt ??
        task.createdAt ??
        ""
    );

    return Number.isFinite(time) ? time : 0;
}

function formatDate(time: number) {
    if (!time) return "—";

    return new Intl.DateTimeFormat("en-GB", {
        dateStyle: "medium",
        timeStyle: "short",
    }).format(new Date(time));
}

const numberFormat = new Intl.NumberFormat("en-GB");

export default function PickerDashboard({
                                            username,
                                            credentials,
                                            onRoutes,
                                            onCompleted,
                                            onUnauthorized,
                                        }: Props) {
    const [tasks, setTasks] = useState<PickingTask[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [refreshKey, setRefreshKey] = useState(0);

    useEffect(() => {
        let active = true;

        setLoading(true);
        setError("");

        void listMyTasks(credentials)
            .then((result) => {
                if (active) setTasks(result);
            })
            .catch((cause: unknown) => {
                if (!active) return;

                const message = cause instanceof Error
                    ? cause.message
                    : "Unable to load picking statistics.";

                setTasks([]);

                if (
                    message === "Invalid username or password" &&
                    onUnauthorized
                ) {
                    onUnauthorized();
                    return;
                }

                setError(message);
            })
            .finally(() => {
                if (active) setLoading(false);
            });

        return () => {
            active = false;
        };
    }, [credentials, onUnauthorized, refreshKey]);

    const stats = useMemo(() => {
        const assigned = tasks.filter(
            (task) => task.status === "ASSIGNED"
        );

        const inProgress = tasks.filter(
            (task) => task.status === "IN_PROGRESS"
        );

        const completed = tasks.filter(
            (task) => task.status === "COMPLETED"
        );

        const active = [...inProgress, ...assigned];

        const durations = completed
            .map(durationMs)
            .filter((ms): ms is number => ms !== null);

        const totals = active.reduce((sum, task) => {
            const units = quantities(task);

            return {
                required: sum.required + units.required,
                collected: sum.collected + units.collected,
                remaining: sum.remaining + units.remaining,
            };
        }, {
            required: 0,
            collected: 0,
            remaining: 0
        });

        return {
            assigned: assigned.length,
            inProgress: inProgress.length,
            completed: completed.length,

            completedUnits: completed.reduce(
                (sum, task) => sum + quantities(task).collected,
                0
            ),

            averageDuration: durations.length
                ? durations.reduce((sum, ms) => sum + ms, 0) /
                durations.length
                : null,

            active: active.length,
            ...totals,

            recent: [...active, ...completed]
                .sort(
                    (a, b) =>
                        activityTime(b) - activityTime(a) ||
                        b.id - a.id
                )
                .slice(0, 5),
        };
    }, [tasks]);

    const available = !loading && !error;

    const progress = stats.required > 0
        ? Math.min(
            100,
            Math.round(stats.collected / stats.required * 100)
        )
        : 0;

    const metrics = [
        {
            label: "Assigned",
            value: stats.assigned,
            description: "Ready to start",
            kind: "assigned"
        },
        {
            label: "In progress",
            value: stats.inProgress,
            description: "Currently being picked",
            kind: "progress"
        },
        {
            label: "Completed",
            value: stats.completed,
            description: "Successfully finished",
            kind: "completed"
        },
        {
            label: "Remaining units",
            value: stats.remaining,
            description: "Across active orders",
            kind: "remaining"
        },
        {
            label: "Collected units",
            value: stats.completedUnits,
            description: "From completed orders",
            kind: "units"
        },
        {
            label: "Average task duration",
            value: formatDuration(stats.averageDuration),
            description: "From start to completion",
            kind: "duration"
        },
    ];

    return (
        <div className="pd-page">
            <div className="pd-heading">
                <div className="page-heading">
                    <span className="eyebrow">
                        PICKING WORKSPACE
                    </span>

                    <h1>Picker Dashboard</h1>

                    <p>
                        Welcome back, {username}. Manage your orders
                        and track your picking performance.
                    </p>
                </div>

                <button
                    className="pd-secondary"
                    type="button"
                    disabled={loading}
                    onClick={() => setRefreshKey((value) => value + 1)}
                >
                    {loading ? "Loading…" : "Refresh"}
                </button>
            </div>

            {loading && (
                <p className="pd-message" role="status">
                    Loading picking statistics...
                </p>
            )}

            {error && (
                <p className="pd-error" role="alert">
                    {error} Refresh to try again.
                </p>
            )}

            <section
                className="pd-stats"
                aria-label="Picking statistics"
            >
                {metrics.map((metric) => (
                    <article
                        className={`pd-stat pd-stat-${metric.kind}`}
                        key={metric.kind}
                    >
                        <span>{metric.label}</span>

                        <strong>
                            {available
                                ? typeof metric.value === "number"
                                    ? numberFormat.format(metric.value)
                                    : metric.value
                                : "—"}
                        </strong>

                        <small>{metric.description}</small>
                    </article>
                ))}
            </section>

            <section
                className="pd-panel pd-workload"
                aria-labelledby="pd-workload-heading"
            >
                <div className="pd-section-heading">
                    <div>
                        <span className="eyebrow">
                            CURRENT WORKLOAD
                        </span>

                        <h2 id="pd-workload-heading">
                            Active order progress
                        </h2>
                    </div>

                    <button
                        type="button"
                        className="pd-primary"
                        onClick={onRoutes}
                    >
                        Open picking workspace →
                    </button>
                </div>

                {!available ? (
                    <p className="pd-message">
                        {loading
                            ? "Loading active orders..."
                            : "Active order data unavailable."}
                    </p>
                ) : stats.active === 0 ? (
                    <p className="pd-message">
                        No active orders assigned to you.
                    </p>
                ) : (
                    <>
                        <div className="pd-progress-label">
                            <strong>
                                {numberFormat.format(stats.collected)} /{" "}
                                {numberFormat.format(stats.required)} units
                            </strong>

                            <strong>{progress}%</strong>
                        </div>

                        <div
                            className="pd-track"
                            role="progressbar"
                            aria-label="Active order collection progress"
                            aria-valuemin={0}
                            aria-valuemax={100}
                            aria-valuenow={progress}
                        >
                            <div style={{ width: `${progress}%` }} />
                        </div>

                        <p className="pd-message">
                            {stats.active} active{" "}
                            {stats.active === 1 ? "order" : "orders"} ·{" "}
                            {numberFormat.format(stats.remaining)} units
                            remaining
                        </p>
                    </>
                )}
            </section>

            <div className="dashboard-grid pd-actions">
                <article className="dashboard-card">
                    <div className="dashboard-card-icon">☷</div>

                    <h2>My Picking Tasks</h2>

                    <p>
                        Start assigned orders, follow the recommended
                        route and confirm product collection.
                    </p>

                    <button
                        onClick={onRoutes}
                        type="button"
                    >
                        View my orders →
                    </button>
                </article>

                <article className="dashboard-card">
                    <div className="dashboard-card-icon">✓</div>

                    <h2>Completed Orders</h2>

                    <p>
                        Review finished orders, collected products
                        and actual task execution times.
                    </p>

                    <button
                        onClick={onCompleted}
                        type="button"
                    >
                        View order history →
                    </button>
                </article>
            </div>

            <section
                className="pd-panel"
                aria-labelledby="pd-recent-heading"
            >
                <div className="pd-section-heading">
                    <div>
                        <span className="eyebrow">
                            ORDER ACTIVITY
                        </span>

                        <h2 id="pd-recent-heading">
                            Recent orders
                        </h2>
                    </div>

                    <span className="pd-muted">
                        Up to 5 orders
                    </span>
                </div>

                {!available ? (
                    <p className="pd-message">
                        {loading
                            ? "Loading recent orders..."
                            : "Recent order data unavailable."}
                    </p>
                ) : stats.recent.length === 0 ? (
                    <p className="pd-message">
                        Your assigned and completed orders will appear here.
                    </p>
                ) : (
                    <div className="pd-table-scroll">
                        <table className="pd-table">
                            <thead>
                            <tr>
                                <th scope="col">Order</th>
                                <th scope="col">Warehouse</th>
                                <th scope="col">Status</th>
                                <th scope="col">Collected</th>
                                <th scope="col">Activity date</th>
                                <th scope="col">Workspace</th>
                            </tr>
                            </thead>

                            <tbody>
                            {stats.recent.map((task) => {
                                const units = quantities(task);
                                const completed =
                                    task.status === "COMPLETED";

                                return (
                                    <tr key={task.id}>
                                        <td>
                                            <strong>#{task.id}</strong>
                                        </td>

                                        <td>{task.warehouseName}</td>

                                        <td>
                                                <span
                                                    className={`pd-status pd-status-${task.status.toLowerCase()}`}
                                                >
                                                    {task.status.replaceAll("_", " ")}
                                                </span>
                                        </td>

                                        <td>
                                            {numberFormat.format(units.collected)} /{" "}
                                            {numberFormat.format(units.required)}
                                        </td>

                                        <td>
                                            {formatDate(activityTime(task))}
                                        </td>

                                        <td>
                                            <button
                                                type="button"
                                                className="pd-link"
                                                onClick={
                                                    completed
                                                        ? onCompleted
                                                        : onRoutes
                                                }
                                                aria-label={
                                                    completed
                                                        ? "Open completed orders"
                                                        : "Open my picking tasks"
                                                }
                                            >
                                                {completed
                                                    ? "History"
                                                    : "My tasks"} →
                                            </button>
                                        </td>
                                    </tr>
                                );
                            })}
                            </tbody>
                        </table>
                    </div>
                )}
            </section>
        </div>
    );
}