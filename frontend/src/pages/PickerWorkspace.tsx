import {useEffect, useState} from "react";
import type {Credentials} from "../api/client";
import type {PickingTask} from "../api/pickingTasks";
import type {RouteComparison} from "../types/route";
import PickingRouteMap, {
    validatePickingMap,
} from "../components/PickingRouteMap";

import {useConfirmDialog} from "../components/useConfirmDialog";
import {
    buildPickingRoute,
    confirmPickingStop,
    restorePickingRoute,
} from "../api/pickingRouteSession";
import type {SavedPickingRoute} from "../api/pickingRouteSession";

import {
    listMyTasks,
    startPickingTask,
    completePickingTask,
} from "../api/pickingTasks";

import "./PickingTasksPage.css";
import "./PickerWorkspace.css";

interface Props {
    credentials: Credentials;
    onUnauthorized?: () => void;
}

type PickingSession = SavedPickingRoute;

function remainingUnits(task: PickingTask) {
    return task.items.reduce(
        (sum, item) =>
            sum + item.requiredQuantity - item.collectedQuantity,
        0
    );
}

function validateRoute(
    task: PickingTask,
    comparison: RouteComparison,
    step: number
) {
    if (
        comparison.taskId !== task.id ||
        comparison.warehouseId !== task.warehouseId
    ) {
        throw new Error("The route does not belong to this task.");
    }

    if (!Number.isSafeInteger(step) || step < 0 || step >= comparison.optimized.stops.length) {
        throw new Error("The saved picking step is invalid.");
    }

    const quantities = new Map<number, number>();

    for (const stop of comparison.optimized.stops.slice(step)) {
        if (stop.productId === null) {
            continue;
        }

        if (
            !Number.isSafeInteger(stop.quantity) ||
            stop.quantity <= 0 ||
            !task.items.some(
                (item) => item.productId === stop.productId
            )
        ) {
            throw new Error("The route contains an invalid pick.");
        }

        quantities.set(
            stop.productId,
            (quantities.get(stop.productId) ?? 0)
            + stop.quantity
        );
    }

    for (const item of task.items) {
        const remaining =
            item.requiredQuantity - item.collectedQuantity;

        if ((quantities.get(item.productId) ?? 0) !== remaining) {
            throw new Error(
                "Route quantities do not match the remaining task items."
            );
        }
    }

    const stops = comparison.optimized.stops;

    if (
        stops.length === 0 ||
        stops[stops.length - 1].productId !== null ||
        stops.slice(0, -1).some(
            (stop) => stop.productId === null
        )
    ) {
        throw new Error("The route has an invalid exit sequence.");
    }
}

function validateSession(task: PickingTask, session: PickingSession) {
    if (!Number.isSafeInteger(session.routeId) || session.routeId <= 0) {
        throw new Error("The saved route identifier is invalid.");
    }

    validateRoute(task, session.comparison, session.step);

    if (session.map.taskId !== task.id || session.map.warehouseId !== task.warehouseId) {
        throw new Error("The map does not belong to this picking task.");
    }

    validatePickingMap(session.map, session.comparison.optimized);
}

export default function PickerWorkspace({
                                            credentials,
                                            onUnauthorized,
                                        }: Props) {
    const [tasks, setTasks] = useState<PickingTask[]>([]);
    const [selectedId, setSelectedId] =
        useState<number | null>(null);

    const [session, setSession] =
        useState<PickingSession | null>(null);

    const [loading, setLoading] = useState(true);
    const [busy, setBusy] = useState(false);
    const [needsRefresh, setNeedsRefresh] = useState(false);
    const [error, setError] = useState("");
    const [success, setSuccess] = useState("");
    const [routeCheckedFor, setRouteCheckedFor] = useState<number | null>(null);
    const [restoreVersion, setRestoreVersion] = useState(0);
    const {confirm, confirmationDialog} = useConfirmDialog();

    useEffect(() => {
        let active = true;

        setLoading(true);
        setSession(null);
        setRouteCheckedFor(null);
        setError("");

        void listMyTasks(credentials)
            .then((result) => {
                if (!active) return;

                setTasks(result);
                setSelectedId(
                    result.find(
                        (task) =>
                            task.status === "IN_PROGRESS"
                    )?.id ??
                    result.find(
                        (task) => task.status === "ASSIGNED"
                    )?.id ??
                    null
                );
                setNeedsRefresh(false);
            })
            .catch((cause: unknown) => {
                if (!active) return;

                const message =
                    cause instanceof Error
                        ? cause.message
                        : "Unable to load tasks.";

                if (message === "Invalid username or password") {
                    onUnauthorized?.();
                } else {
                    setError(message);
                }
            })
            .finally(() => {
                if (active) setLoading(false);
            });

        return () => {
            active = false;
        };
    }, [credentials, onUnauthorized]);

    const activeTasks = tasks.filter(
        (task) =>
            task.status === "ASSIGNED" ||
            task.status === "IN_PROGRESS"
    );

    const selectedTask = tasks.find(
        (task) => task.id === selectedId
    );

    const selectedStatus = selectedTask?.status;
    const routePending = selectedStatus === "IN_PROGRESS" && routeCheckedFor !== selectedId;

    // Rehydrate from the server whenever an active task is opened or refreshed.
    useEffect(() => {
        if (selectedId === null || selectedStatus !== "IN_PROGRESS") return;

        let active = true;
        setSession(null);
        setRouteCheckedFor(null);

        void restorePickingRoute(selectedId, credentials)
            .then((state) => {
                if (!active) return;
                if (state.task.id !== selectedId || state.task.status !== "IN_PROGRESS") {
                    throw new Error("The selected task changed. Refresh tasks.");
                }
                if (state.route) validateSession(state.task, state.route);
                setTasks((previous) => previous.map((task) =>
                    task.id === state.task.id ? state.task : task
                ));
                setSession(state.route);
                setNeedsRefresh(false);
                if (state.route) setSuccess(
                    state.route.step > 0
                        ? "Saved route restored. Resume from the last confirmed location with the products collected on this route."
                        : "Saved route restored. Start from the warehouse entrance."
                );
            })
            .catch((cause: unknown) => {
                if (!active) return;
                setSession(null);
                setNeedsRefresh(true);
                const message = cause instanceof Error ? cause.message : "Unable to restore the route.";
                if (message === "Invalid username or password") onUnauthorized?.();
                else setError(message);
            })
            .finally(() => {
                if (active) setRouteCheckedFor(selectedId);
            });

        return () => {
            active = false;
        };
    }, [selectedId, selectedStatus, credentials, onUnauthorized, restoreVersion]);

    const totalUnits =
        selectedTask?.items.reduce(
            (sum, item) => sum + item.requiredQuantity,
            0
        ) ?? 0;

    const collectedUnits =
        selectedTask?.items.reduce(
            (sum, item) => sum + item.collectedQuantity,
            0
        ) ?? 0;

    const progress =
        totalUnits > 0
            ? Math.round(collectedUnits / totalUnits * 100)
            : 0;

    const route = session?.comparison.optimized;

    const currentStop =
        session
            ? route?.stops[session.step]
            : undefined;

    const currentItem =
        currentStop && currentStop.productId !== null
            ? selectedTask?.items.find(
                (item) =>
                    item.productId === currentStop.productId
            )
            : undefined;

    const canComplete =
        selectedTask?.status === "IN_PROGRESS" &&
        !routePending &&
        totalUnits > 0 &&
        collectedUnits === totalUnits;

    function updateTask(updated: PickingTask) {
        setTasks((previous) =>
            previous.map((task) =>
                task.id === updated.id ? updated : task
            )
        );
    }

    function reportError(cause: unknown) {
        const message =
            cause instanceof Error
                ? cause.message
                : "Operation failed.";

        if (message === "Invalid username or password") {
            onUnauthorized?.();
        } else {
            setError(message);
        }
    }

    function selectTask(id: number) {
        if (busy || routePending || id === selectedId) return;

        setSelectedId(id);
        setSession(null);
        setRouteCheckedFor(null);
        setNeedsRefresh(false);
        setError("");
        setSuccess("");
    }

    async function refresh() {
        if (busy || loading || routePending) return;

        setBusy(true);
        setError("");
        setSuccess("");
        setSession(null);
        setNeedsRefresh(true);

        try {
            const result = await listMyTasks(credentials);
            const active = result.filter((task) =>
                task.status === "IN_PROGRESS" || task.status === "ASSIGNED"
            );
            setTasks(result);
            setSelectedId((previous) =>
                active.some((task) => task.id === previous)
                    ? previous
                    : active.find((task) => task.status === "IN_PROGRESS")?.id ?? active[0]?.id ?? null
            );
            setRouteCheckedFor(null);
            setNeedsRefresh(false);
            setRestoreVersion((version) => version + 1);
        } catch (cause) {
            reportError(cause);
        } finally {
            setBusy(false);
        }
    }

    async function startTask() {
        if (
            !selectedTask ||
            selectedTask.status !== "ASSIGNED" ||
            busy ||
            needsRefresh
        ) {
            return;
        }

        setBusy(true);
        setError("");
        setSuccess("");

        try {
            const updated = await startPickingTask(
                selectedTask.id,
                credentials
            );

            updateTask(updated);
            setSuccess("Picking task started.");
        } catch (cause) {
            reportError(cause);
            setNeedsRefresh(true);
        } finally {
            setBusy(false);
        }
    }

    async function buildRoute() {
        if (!selectedTask || selectedTask.status !== "IN_PROGRESS" ||
            remainingUnits(selectedTask) <= 0 || busy || routePending || needsRefresh || session) return;

        let restartAtEntrance = false;
        if (collectedUnits > 0) {
            restartAtEntrance = await confirm({
                title: "Resume picking task?",
                message: `Order #${selectedTask.id}: ${collectedUnits} of ${totalUnits} units collected.\n\n` +
                    "The original route was not saved. Return to the entrance and secure the previously " +
                    "collected products at the designated handover point before continuing. " +
                    "The new route includes only remaining products and starts with zero carried weight.",
                confirmLabel: "Ready at entrance",
                tone: "warning",
            });
            if (!restartAtEntrance) return;
        }

        setBusy(true);
        setError("");
        setSuccess("");
        try {
            const state = await buildPickingRoute(selectedTask.id, restartAtEntrance, credentials);
            if (state.task.id !== selectedTask.id || !state.route || state.task.status !== "IN_PROGRESS") {
                throw new Error("The server did not return a valid picking route.");
            }
            validateSession(state.task, state.route);
            updateTask(state.task);
            setSession(state.route);
            setSuccess("Picking route saved. You can resume this order after signing in again.");
        } catch (cause) {
            reportError(cause);
            setNeedsRefresh(true);
        } finally {
            setBusy(false);
        }
    }

    async function confirmPick() {
        if (!selectedTask || selectedTask.status !== "IN_PROGRESS" || !session ||
            !currentStop || !currentItem || busy || routePending || needsRefresh) return;

        const quantity = currentStop.quantity;
        if (quantity <= 0 || quantity > currentItem.requiredQuantity - currentItem.collectedQuantity) {
            setError("The route no longer matches the task.");
            setSession(null);
            setNeedsRefresh(true);
            return;
        }

        setBusy(true);
        setError("");
        setSuccess("");
        try {
            // The server derives the item and quantity from the saved stop under a task lock.
            const result = await confirmPickingStop(selectedTask.id, session.routeId, session.step + 1, credentials);
            const updated = result.task;
            const updatedItem = updated.items.find((item) => item.id === currentItem.id);
            if (updated.id !== selectedTask.id || updated.status !== "IN_PROGRESS" ||
                result.step !== session.step + 1 ||
                updatedItem?.collectedQuantity !== currentItem.collectedQuantity + quantity) {
                throw new Error("Task progress changed. Refresh before continuing.");
            }
            const nextSession = {...session, step: result.step};
            validateSession(updated, nextSession);
            updateTask(updated);
            setSession(nextSession);
            setSuccess(`${quantity} × ${currentItem.productName} collected.`);
        } catch (cause) {
            // Never repeat an ambiguous write. Reload authoritative progress first.
            reportError(cause);
            setSession(null);
            setNeedsRefresh(true);
        } finally {
            setBusy(false);
        }
    }

    async function finishTask() {
        if (
            !selectedTask ||
            !canComplete ||
            busy ||
            needsRefresh
        ) {
            return;
        }

        if (!(await confirm({
            title: "Complete picking task?",
            message: `Order #${selectedTask.id}: ${collectedUnits} of ${totalUnits} units collected.\n\n` +
                "Confirm that you have reached the warehouse exit and the order is ready for handover.",
            confirmLabel: "Complete task",
        }))) return;

        setBusy(true);
        setError("");
        setSuccess("");

        try {
            const updated = await completePickingTask(
                selectedTask.id,
                credentials
            );

            updateTask(updated);
            setSession(null);
            setSuccess(
                `Task #${updated.id} completed successfully.`
            );
        } catch (cause) {
            reportError(cause);
            setNeedsRefresh(true);
        } finally {
            setBusy(false);
        }
    }

    return (
        <div className="tasks-page pw-page">
            {confirmationDialog}
            <div className="page-heading">
                <span className="eyebrow">
                    PICKING WORKSPACE
                </span>

                <h1>My Picking Tasks</h1>

                <p>
                    Select an assigned order and follow
                    the recommended picking route.
                </p>
            </div>

            <div className="tasks-stats">
                <div className="tasks-stat">
                    <span>Assigned</span>
                    <strong>
                        {tasks.filter(
                            (task) =>
                                task.status === "ASSIGNED"
                        ).length}
                    </strong>
                </div>

                <div className="tasks-stat">
                    <span>In progress</span>
                    <strong>
                        {tasks.filter(
                            (task) =>
                                task.status === "IN_PROGRESS"
                        ).length}
                    </strong>
                </div>

                <div className="tasks-stat">
                    <span>Completed</span>
                    <strong>
                        {tasks.filter(
                            (task) =>
                                task.status === "COMPLETED"
                        ).length}
                    </strong>
                </div>
            </div>

            {error && (
                <div className="tasks-alert error" role="alert">
                    {error}
                </div>
            )}

            {success && (
                <div className="tasks-alert success" role="status">
                    {success}
                </div>
            )}

            {needsRefresh && (
                <p className="tasks-note">
                    Refresh tasks before continuing.
                    The last operation or route state could not be confirmed.
                </p>
            )}

            <div className="pw-layout">
                <section className="tasks-panel">
                    <div className="tasks-panel-header">
                        <div>
                            <span className="eyebrow">
                                ASSIGNED ORDERS
                            </span>
                            <h2>My orders</h2>
                        </div>

                        <button
                            type="button"
                            className="tasks-secondary"
                            disabled={busy || loading || routePending}
                            onClick={() => void refresh()}
                        >
                            Refresh
                        </button>
                    </div>

                    {loading ? (
                        <p>Loading orders...</p>
                    ) : activeTasks.length === 0 ? (
                        <p className="tasks-note">
                            No active orders assigned to you.
                        </p>
                    ) : (
                        <div className="pw-orders">
                            {activeTasks.map((task) => (
                                <button
                                    key={task.id}
                                    type="button"
                                    className={`pw-order ${
                                        selectedId === task.id
                                            ? "pw-order-selected"
                                            : ""
                                    }`}
                                    disabled={busy || routePending}
                                    onClick={() => selectTask(task.id)}
                                    aria-pressed={selectedId === task.id}
                                >
                                    <strong>Order #{task.id}</strong>

                                    <span>{task.warehouseName}</span>

                                    <small>
                                        {task.status.replaceAll("_", " ")}
                                    </small>

                                    <small>
                                        {remainingUnits(task)} units remaining
                                    </small>
                                </button>
                            ))}
                        </div>
                    )}
                </section>

                <section className="tasks-panel">
                    {!selectedTask ? (
                        <p className="tasks-note">
                            Select a picking order to begin.
                        </p>
                    ) : (
                        <>
                            <span className="eyebrow">
                                CURRENT ORDER
                            </span>

                            <h2>Order #{selectedTask.id}</h2>

                            <p>{selectedTask.warehouseName}</p>

                            <div className="pw-progress">
                                <div className="pw-progress-header">
                                    <strong>
                                        {collectedUnits} / {totalUnits} units
                                    </strong>
                                    <strong>{progress}%</strong>
                                </div>

                                <progress
                                    value={collectedUnits}
                                    max={totalUnits || 1}
                                    aria-label="Picking progress"
                                />
                            </div>

                            {selectedTask.status === "ASSIGNED" && (
                                <button
                                    type="button"
                                    className="primary-button"
                                    disabled={busy || routePending || needsRefresh}
                                    onClick={() => void startTask()}
                                >
                                    {busy ? "Starting..." : "Start task"}
                                </button>
                            )}

                            {routePending && (
                                <p className="tasks-note" role="status">Checking saved picking route...</p>
                            )}

                            {selectedTask.status === "IN_PROGRESS" &&
                                !routePending &&
                                !session &&
                                !canComplete && (
                                    <button
                                        type="button"
                                        className="primary-button"
                                        disabled={busy || routePending || needsRefresh}
                                        onClick={() => void buildRoute()}
                                    >
                                        {busy
                                            ? "Calculating..."
                                            : collectedUnits > 0 ? "Resume picking" : "Build picking route"}
                                    </button>
                                )}

                            {session && route && (
                                <div className="pw-route">
                                    <span className="eyebrow">
                                        RECOMMENDED ROUTE · SAVED
                                    </span>

                                    <div className="pw-metrics">
                                        <div>
                                            <span>Planned distance</span>
                                            <strong>
                                                {route.totalDistanceM} m
                                            </strong>
                                        </div>

                                        <div>
                                            <span>Algorithm</span>
                                            <strong>
                                                {session.comparison
                                                    .recommendedAlgorithm
                                                === "S_SHAPE"
                                                    ? "S-shape"
                                                    : "Optimized"}
                                            </strong>
                                        </div>
                                    </div>

                                    <div className="pw-steps">
                                        {route.stops.map((stop, index) => (
                                            <span
                                                key={`${stop.nodeId}-${index}`}
                                                className={
                                                    index < session.step
                                                        ? "pw-step done"
                                                        : index === session.step
                                                            ? "pw-step current"
                                                            : "pw-step"
                                                }
                                            >
                                                {index < session.step
                                                    ? "✓"
                                                    : stop.productId === null
                                                        ? "Exit"
                                                        : index + 1}
                                            </span>
                                        ))}
                                    </div>

                                    <PickingRouteMap
                                        map={session.map}
                                        route={route}
                                        step={session.step}
                                    />

                                    {currentStop && currentItem && (
                                        <div className="pw-next">
                                            <span className="eyebrow">
                                                NEXT PRODUCT
                                            </span>

                                            <h2>
                                                {currentItem.productName}
                                            </h2>

                                            <p>{currentItem.sku}</p>

                                            <div className="pw-metrics">
                                                <div>
                                                    <span>Storage location</span>

                                                    <strong>
                                                        {session.map.nodes.find(
                                                            (node) => node.id === currentStop.nodeId
                                                        )?.code ?? `#${currentStop.nodeId}`}
                                                    </strong>
                                                </div>

                                                <div>
                                                    <span>Quantity to collect</span>
                                                    <strong>
                                                        {currentStop.quantity}
                                                    </strong>
                                                </div>

                                                <div>
                                                    <span>Planned segment</span>
                                                    <strong>
                                                        {currentStop
                                                            .distanceFromPreviousM} m
                                                    </strong>
                                                </div>

                                                <div>
                                                    <span>Weight after pick</span>
                                                    <strong>
                                                        {currentStop
                                                            .carriedWeightAfterKg} kg
                                                    </strong>
                                                </div>
                                            </div>

                                            <button
                                                type="button"
                                                className="primary-button"
                                                disabled={busy || routePending || needsRefresh}
                                                onClick={() => void confirmPick()}
                                            >
                                                {busy
                                                    ? "Confirming..."
                                                    : "Confirm collection"}
                                            </button>
                                        </div>
                                    )}

                                    {currentStop?.productId === null && (
                                        <div className="pw-next">
                                            <span className="eyebrow">
                                                FINAL STEP
                                            </span>

                                            <h2>Proceed to exit</h2>

                                            <p>
                                                {currentStop
                                                    .distanceFromPreviousM} m
                                                to the planned exit.
                                            </p>
                                        </div>
                                    )}
                                </div>
                            )}

                            {canComplete && (
                                <div className="pw-next">
                                    <h2>All products collected</h2>

                                    <p>
                                        Proceed to the warehouse exit
                                        before completing this task.
                                    </p>

                                    <button
                                        type="button"
                                        className="primary-button"
                                        disabled={busy || routePending || needsRefresh}
                                        onClick={() => void finishTask()}
                                    >
                                        Complete task
                                    </button>
                                </div>
                            )}

                            {selectedTask.status === "COMPLETED" && (
                                <div className="pw-next">
                                    <h2>Task completed</h2>
                                    <p>
                                        All required products were collected.
                                    </p>
                                </div>
                            )}

                            <div className="pw-checklist">
                                <h3>Order checklist</h3>

                                {selectedTask.items.map((item) => (
                                    <div
                                        className="pw-checklist-item"
                                        key={item.id}
                                    >
                                        <div>
                                            <strong>
                                                {item.productName}
                                            </strong>
                                            <small>{item.sku}</small>
                                        </div>

                                        <span>
                                            {item.collectedQuantity}/
                                            {item.requiredQuantity}
                                            {item.collectedQuantity ===
                                            item.requiredQuantity
                                                ? " ✓"
                                                : ""}
                                        </span>
                                    </div>
                                ))}
                            </div>
                        </>
                    )}
                </section>
            </div>
        </div>
    );
}
