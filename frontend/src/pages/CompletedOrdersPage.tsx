import { useEffect, useMemo, useState } from "react";

import type { Credentials } from "../api/client";
import type { PickingTask } from "../api/pickingTasks";
import { listMyTasks } from "../api/pickingTasks";

import "./PickingTasksPage.css";
import "./CompletedOrdersPage.css";

interface Props {
    credentials: Credentials;
    onUnauthorized?: () => void;
}

function formatDate(value: string | null) {
    if (!value) return "—";

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) return "—";

    return new Intl.DateTimeFormat("en-GB", {
        dateStyle: "medium",
        timeStyle: "short",
    }).format(date);
}

function durationMs(task: PickingTask): number | null {
    if (!task.startedAt || !task.completedAt) {
        return null;
    }

    const duration =
        new Date(task.completedAt).getTime() -
        new Date(task.startedAt).getTime();

    return Number.isFinite(duration) && duration >= 0
        ? duration
        : null;
}

function formatDuration(value: number | null) {
    if (value === null) return "—";

    const seconds = Math.floor(value / 1000);
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    const remainingSeconds = seconds % 60;

    if (hours > 0) {
        return `${hours}h ${minutes}m`;
    }

    if (minutes > 0) {
        return `${minutes}m ${remainingSeconds}s`;
    }

    return `${remainingSeconds}s`;
}

function collectedUnits(task: PickingTask) {
    return task.items.reduce(
        (sum, item) => sum + item.collectedQuantity,
        0
    );
}

function completionTime(task: PickingTask) {
    const time = Date.parse(task.completedAt ?? "");

    return Number.isFinite(time) ? time : 0;
}

export default function CompletedOrdersPage({
                                                credentials,
                                                onUnauthorized,
                                            }: Props) {
    const [tasks, setTasks] = useState<PickingTask[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [query, setQuery] = useState("");
    const [refreshKey, setRefreshKey] = useState(0);

    useEffect(() => {
        let active = true;

        setLoading(true);
        setError("");

        void listMyTasks(credentials)
            .then((result) => {
                if (!active) return;

                setTasks(
                    result
                        .filter(
                            (task) => task.status === "COMPLETED"
                        )
                        .sort(
                            (a, b) =>
                                completionTime(b) -
                                completionTime(a) ||
                                b.id - a.id
                        )
                );
            })
            .catch((cause: unknown) => {
                if (!active) return;

                const message =
                    cause instanceof Error
                        ? cause.message
                        : "Unable to load completed orders.";

                setTasks([]);

                if (message === "Invalid username or password") {
                    onUnauthorized?.();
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

    const statistics = useMemo(() => {
        const durations = tasks
            .map(durationMs)
            .filter(
                (value): value is number => value !== null
            );

        return {
            orders: tasks.length,

            units: tasks.reduce(
                (sum, task) => sum + collectedUnits(task),
                0
            ),

            warehouses: new Set(
                tasks.map((task) => task.warehouseId)
            ).size,

            averageDuration:
                durations.length > 0
                    ? durations.reduce(
                    (sum, value) => sum + value,
                    0
                ) / durations.length
                    : null,
        };
    }, [tasks]);

    const visibleTasks = useMemo(() => {
        const term = query.trim().toLowerCase();

        if (!term) return tasks;

        return tasks.filter((task) => {
            const searchable = [
                String(task.id),
                `order #${task.id}`,
                task.warehouseName,
                ...task.items.flatMap((item) => [
                    item.productName,
                    item.sku,
                ]),
            ]
                .join(" ")
                .toLowerCase();

            return searchable.includes(term);
        });
    }, [tasks, query]);

    return (
        <div className="tasks-page co-page">
            <header className="page-heading">
                <span className="eyebrow">
                    PICKING HISTORY
                </span>

                <h1>Completed Orders</h1>

                <p>
                    Review your completed picking orders,
                    collected products and task execution times.
                </p>
            </header>

            <div className="co-stats">
                <article className="tasks-stat">
                    <span>Completed orders</span>
                    <strong>
                        {loading || error ? "—" : statistics.orders}
                    </strong>
                    <small>Successfully finished</small>
                </article>

                <article className="tasks-stat">
                    <span>Collected units</span>
                    <strong>
                        {loading || error ? "—" : statistics.units}
                    </strong>
                    <small>Total products collected</small>
                </article>

                <article className="tasks-stat">
                    <span>Warehouses</span>
                    <strong>
                        {loading || error
                            ? "—"
                            : statistics.warehouses}
                    </strong>
                    <small>Warehouses visited</small>
                </article>

                <article className="tasks-stat">
                    <span>Average task duration</span>
                    <strong>
                        {loading || error
                            ? "—"
                            : formatDuration(
                                statistics.averageDuration
                            )}
                    </strong>
                    <small>From start to completion</small>
                </article>
            </div>

            {error && (
                <div className="tasks-alert error" role="alert">
                    {error}
                </div>
            )}

            <section className="tasks-panel">
                <div className="tasks-panel-header">
                    <div>
                        <span className="eyebrow">
                            ORDER HISTORY
                        </span>

                        <h2>Finished picking orders</h2>
                    </div>

                    <button
                        type="button"
                        className="tasks-secondary"
                        disabled={loading}
                        onClick={() =>
                            setRefreshKey((value) => value + 1)
                        }
                    >
                        Refresh
                    </button>
                </div>

                <div className="co-search">
                    <label htmlFor="completed-order-search">
                        Search completed orders
                    </label>

                    <input
                        id="completed-order-search"
                        type="search"
                        placeholder="Search by order, warehouse, product or SKU"
                        value={query}
                        onChange={(event) =>
                            setQuery(event.target.value)
                        }
                    />
                </div>

                {loading ? (
                    <p className="tasks-note" role="status">
                        Loading completed orders...
                    </p>
                ) : error ? (
                    <p className="tasks-note">
                        Refresh to try loading your history again.
                    </p>
                ) : tasks.length === 0 ? (
                    <div className="co-empty">
                        <div className="co-empty-icon">✓</div>

                        <h3>No completed orders yet</h3>

                        <p>
                            Your finished picking tasks will
                            appear here automatically.
                        </p>
                    </div>
                ) : visibleTasks.length === 0 ? (
                    <p className="tasks-note">
                        No completed orders match your search.
                    </p>
                ) : (
                    <>
                        <p className="co-result-count">
                            Showing {visibleTasks.length} of{" "}
                            {tasks.length} completed orders
                        </p>

                        <div className="co-orders">
                            {visibleTasks.map((task) => (
                                <article
                                    className="co-order"
                                    key={task.id}
                                >
                                    <div className="co-order-header">
                                        <div>
                                            <h3>Order #{task.id}</h3>

                                            <p>
                                                {task.warehouseName}
                                            </p>
                                        </div>

                                        <span className="co-status">
                                            ✓ Completed
                                        </span>
                                    </div>

                                    <div className="co-order-metrics">
                                        <div>
                                            <span>Started</span>
                                            <strong>
                                                {formatDate(task.startedAt)}
                                            </strong>
                                        </div>

                                        <div>
                                            <span>Completed</span>
                                            <strong>
                                                {formatDate(task.completedAt)}
                                            </strong>
                                        </div>

                                        <div>
                                            <span>Duration</span>
                                            <strong>
                                                {formatDuration(
                                                    durationMs(task)
                                                )}
                                            </strong>
                                        </div>

                                        <div>
                                            <span>Collected units</span>
                                            <strong>
                                                {collectedUnits(task)}
                                            </strong>
                                        </div>
                                    </div>

                                    <details className="co-details">
                                        <summary>
                                            View collected products
                                            ({task.items.length})
                                        </summary>

                                        <div className="co-products">
                                            {task.items.map((item) => (
                                                <div
                                                    className="co-product"
                                                    key={item.id}
                                                >
                                                    <div>
                                                        <strong>
                                                            {item.productName}
                                                        </strong>

                                                        <small>
                                                            {item.sku}
                                                        </small>
                                                    </div>

                                                    <span>
                                                        {item.collectedQuantity}
                                                        {" / "}
                                                        {item.requiredQuantity}
                                                        {" "}
                                                        {item.collectedQuantity
                                                        === item.requiredQuantity
                                                            ? "✓"
                                                            : ""}
                                                    </span>
                                                </div>
                                            ))}
                                        </div>
                                    </details>
                                </article>
                            ))}
                        </div>
                    </>
                )}
            </section>
        </div>
    );
}
