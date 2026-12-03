import {useEffect, useMemo, useState} from "react";
import type {Credentials} from "../api/client";
import PickerWorkspace from "./PickerWorkspace";
import {getInventory} from "../api/inventory";
import type {InventoryItem} from "../types/inventory";
import {
    percentImprovement,
    kpiStatus,
} from "../utils/routeKpi";

import {
    calculateTaskRoute,
    listMyTasks,
    listTasks,
} from "../api/pickingTasks";
import type {PickingTask} from "../api/pickingTasks";
import type {
    RouteComparison,
    RouteResult,
} from "../types/route";

import "./RoutePlannerPage.css";

type Role = "MANAGER" | "PICKER";
type Algorithm = "optimized" | "sShape";

interface Props {
    credentials: Credentials;
    role: Role;
    onUnauthorized?: () => void;
}

function formatMetric(value: number) {
    return new Intl.NumberFormat("en-US", {
        maximumFractionDigits: 2,
    }).format(value);
}

function formatDifference(value: number | null) {
    if (value === null) {
        return "N/A";
    }

    const sign =
        value > 0
            ? "−"
            : value < 0
                ? "+"
                : "";

    return `${sign}${formatMetric(Math.abs(value))}%`;
}

function formatStatus(status: string) {
    return status.replaceAll("_", " ");
}

function isUsable(task: PickingTask, role: Role) {
    if (
        task.status === "CANCELLED" ||
        task.status === "COMPLETED"
    ) {
        return false;
    }

    if (role === "PICKER") {
        return (
            task.status === "ASSIGNED" ||
            task.status === "IN_PROGRESS"
        );
    }

    return true;
}

function AlgorithmSummary({
                              title,
                              description,
                              route,
                              baseline,
                              primary,
                              onSelect,
                              selected,
                          }: {
    title: string;
    description: string;
    route: RouteResult;
    baseline: RouteResult | null;
    primary: boolean;
    selected: boolean;
    onSelect: () => void;
}) {
    const maxDistance = Math.max(
        route.totalDistanceM,
        baseline?.totalDistanceM ?? 0,
        1
    );

    const width =
        (route.totalDistanceM / maxDistance) * 100;

    return (
        <button
            type="button"
            className={`rp-algorithm ${
                selected ? "rp-algorithm--selected" : ""
            }`}
            onClick={onSelect}
            aria-pressed={selected}
        >
            <div className="rp-algorithm__top">
                <span className="rp-algorithm__name">
                    {title}
                </span>

                <span className="rp-algorithm__tag">
                    {primary
                        ? "RECOMMENDED"
                        : title === "Optimized route"
                            ? "FALLBACK"
                            : "BASELINE"}
                </span>
            </div>

            <p>{description}</p>

            <strong>
                {formatMetric(route.totalDistanceM)}{" "}
                <small>m</small>
            </strong>

            <div
                className="rp-algorithm__track"
                aria-hidden="true"
            >
                <span style={{width: `${width}%`}}/>
            </div>

            <div className="rp-algorithm__bottom">
                <span>Load-distance</span>

                <b>
                    {formatMetric(route.loadDistanceKgM)} kg·m
                </b>
            </div>
        </button>
    );
}

function UnavailableBaseline() {
    return (
        <div className="rp-algorithm">
            <div className="rp-algorithm__top">
                <span className="rp-algorithm__name">
                    S-shape route
                </span>

                <span className="rp-algorithm__tag">
                    UNAVAILABLE
                </span>
            </div>

            <p>Standard warehouse traversal</p>

            <strong>N/A</strong>

            <p>
                S-shape could not build a feasible route
                for the current warehouse graph.
            </p>
        </div>
    );
}

function RouteJourney({
                          route,
                          task,
                      }: {
    route: RouteResult;
    task: PickingTask;
}) {
    const names = new Map(
        task.items.map((item) => [
            item.productId,
            item.productName,
        ])
    );

    return (
        <>
            <div
                className="rp-journey"
                aria-label="Picking sequence"
            >
                <div className="rp-journey__start">
                    <span className="rp-journey__dot">
                        S
                    </span>

                    <span>Start</span>
                </div>

                {route.stops.map((stop, index) => {
                    const exit = stop.productId === null;

                    return (
                        <div
                            className="rp-journey__step"
                            key={`${index}-${stop.nodeId}`}
                        >
                            <span
                                className="rp-journey__connector"
                                aria-hidden="true"
                            />

                            <span
                                className={`rp-journey__dot ${
                                    exit
                                        ? "rp-journey__dot--exit"
                                        : ""
                                }`}
                            >
                                {exit ? "✓" : index + 1}
                            </span>

                            <span>
                                {exit
                                    ? "Exit"
                                    : `Pick ${index + 1}`}
                            </span>
                        </div>
                    );
                })}
            </div>

            <div className="rp-picking-list">
                {route.stops.map((stop, index) => {
                    const exit = stop.productId === null;

                    const name =
                        stop.productId === null
                            ? "Warehouse exit"
                            : names.get(stop.productId) ??
                            `Product #${stop.productId}`;

                    return (
                        <div
                            className="rp-picking-stop"
                            key={`${index}-${stop.nodeId}`}
                        >
                            <span
                                className={`rp-picking-stop__number ${
                                    exit
                                        ? "rp-picking-stop__number--exit"
                                        : ""
                                }`}
                            >
                                {exit ? "✓" : index + 1}
                            </span>

                            <div className="rp-picking-stop__body">
                                <strong>{name}</strong>

                                <span>
                                    {exit
                                        ? "Finish picking"
                                        : `Pick ${stop.quantity} unit${
                                            stop.quantity === 1
                                                ? ""
                                                : "s"
                                        }`}

                                    {` · Location node #${stop.nodeId}`}
                                </span>

                                <small>
                                    Carried weight:{" "}
                                    {formatMetric(
                                        stop.carriedWeightAfterKg
                                    )}{" "}
                                    kg
                                </small>
                            </div>

                            <div className="rp-picking-stop__distance">
                                <strong>
                                    {formatMetric(
                                        stop.distanceFromPreviousM
                                    )}{" "}
                                    m
                                </strong>

                                <span>from previous</span>
                            </div>
                        </div>
                    );
                })}
            </div>

            <details className="rp-path-details">
                <summary>
                    Technical details: all traversed nodes
                </summary>

                <div className="rp-path-nodes">
                    {route.fullPathNodeIds.map((id, index) => (
                        <span key={`${id}-${index}`}>
                            {index > 0 ? " → " : ""}
                            {id}
                        </span>
                    ))}
                </div>
            </details>
        </>
    );
}

function RouteInputs({
                         task,
                         credentials,
                     }: {
    task: PickingTask;
    credentials: Credentials;
}) {
    const [inventory, setInventory] =
        useState<InventoryItem[] | null>(null);

    const [error, setError] = useState("");

    useEffect(() => {
        let active = true;

        setInventory(null);
        setError("");

        void getInventory(task.warehouseId, credentials)
            .then((items) => {
                if (active) setInventory(items);
            })
            .catch(() => {
                if (active) {
                    setError("Unable to load product weights.");
                }
            });

        return () => {
            active = false;
        };
    }, [task.warehouseId, credentials]);

    const weights = new Map(
        (inventory ?? []).map((item) => [
            item.productId,
            item.weightKg,
        ])
    );

    const totalWeight = task.items.every(
        (item) => weights.has(item.productId)
    )
        ? task.items.reduce(
            (sum, item) =>
                sum + (weights.get(item.productId) ?? 0)
                * item.requiredQuantity,
            0
        )
        : null;

    function formatWeight(weight: number) {
        return new Intl.NumberFormat("en-US", {
            maximumFractionDigits: 3,
        }).format(weight);
    }

    return (
        <div className="rp-inputs">
            <h3>Route inputs</h3>

            {inventory === null && !error && (
                <p role="status">Loading product weights...</p>
            )}

            {error && <p role="alert">{error}</p>}

            <div className="rp-inputs-table-wrap">
                <table className="rp-inputs-table">
                    <thead>
                    <tr>
                        <th>Product</th>
                        <th>Quantity</th>
                        <th>Unit weight</th>
                        <th>Total weight</th>
                    </tr>
                    </thead>

                    <tbody>
                    {task.items.map((item) => {
                        const weight = weights.get(item.productId);

                        return (
                            <tr key={item.id}>
                                <td>{item.productName}</td>
                                <td>{item.requiredQuantity}</td>
                                <td>
                                    {weight === undefined
                                        ? "—"
                                        : `${formatWeight(weight)} kg`}
                                </td>
                                <td>
                                    {weight === undefined
                                        ? "—"
                                        : `${formatWeight(
                                            weight * item.requiredQuantity
                                        )} kg`}
                                </td>
                            </tr>
                        );
                    })}
                    </tbody>
                </table>
            </div>

            <div className="rp-inputs-summary">
                <span>Total order weight</span>
                <strong>
                    {totalWeight === null
                        ? "Unavailable"
                        : `${formatWeight(totalWeight)} kg`}
                </strong>
            </div>

            <div className="rp-inputs-summary">
                <span>Load-weighting coefficient</span>
                <strong>0.1 (fixed)</strong>
            </div>

            <p className="rp-helper">
                Product weight influences the cost of carrying
                items between picking locations. Order quantities,
                storage locations and warehouse connections also
                affect the calculated route.
            </p>

            <p className="rp-helper">
                Configure product weights in{" "}
                <a href="#/inventory">Products &amp; Inventory</a>
                {" "}before creating an order in{" "}
                <a href="#/tasks">Picking Tasks</a>.
                Products used in active orders are protected from
                conflicting inventory changes.
            </p>
        </div>
    );
}

function ManagerRoutePlannerPage({
                                     credentials,
                                     role,
                                     onUnauthorized,
                                 }: Props) {
    const [tasks, setTasks] =
        useState<PickingTask[]>([]);

    const [selectedId, setSelectedId] =
        useState<number | null>(null);

    const [query, setQuery] =
        useState("");

    const [loadingTasks, setLoadingTasks] =
        useState(true);

    const [calculating, setCalculating] =
        useState(false);

    const [error, setError] =
        useState("");

    const [result, setResult] =
        useState<RouteComparison | null>(null);

    const [algorithm, setAlgorithm] =
        useState<Algorithm>("optimized");

    useEffect(() => {
        let active = true;

        setLoadingTasks(true);
        setError("");

        const load =
            role === "MANAGER"
                ? listTasks(credentials)
                : listMyTasks(credentials);

        void load
            .then((items) => {
                if (!active) {
                    return;
                }

                setTasks(items);

                setSelectedId((current) =>
                    items.some(
                        (task) =>
                            task.id === current &&
                            isUsable(task, role)
                    )
                        ? current
                        : items.find(
                        (task) => isUsable(task, role)
                    )?.id ?? null
                );
            })
            .catch((cause: unknown) => {
                if (!active) {
                    return;
                }

                const message =
                    cause instanceof Error
                        ? cause.message
                        : "Could not load picking tasks.";

                if (
                    message === "Invalid username or password"
                ) {
                    onUnauthorized?.();
                } else {
                    setError(message);
                }
            })
            .finally(() => {
                if (active) {
                    setLoadingTasks(false);
                }
            });

        return () => {
            active = false;
        };
    }, [credentials, role, onUnauthorized]);

    const availableTasks = useMemo(
        () =>
            tasks.filter(
                (task) => isUsable(task, role)
            ),
        [tasks, role]
    );

    const matchingTasks = useMemo(() => {
        const term = query.trim().toLowerCase();

        if (!term) {
            return availableTasks;
        }

        return availableTasks.filter((task) => {
            const searchable = [
                String(task.id),
                task.warehouseName,
                task.assignedPickerUsername ?? "",
                ...task.items.flatMap((item) => [
                    item.productName,
                    item.sku,
                ]),
            ]
                .join(" ")
                .toLowerCase();

            return searchable.includes(term);
        });
    }, [availableTasks, query]);

    const selectedTask = availableTasks.find(
        (task) => task.id === selectedId
    );

    const baseline = result?.sShape ?? null;

    const usesBaselineFallback =
        result?.recommendedAlgorithm === "S_SHAPE"
        && baseline !== null;

    const selectedAlgorithm =
        algorithm === "sShape" && baseline
            ? "sShape"
            : "optimized";

    const currentRoute =
        selectedAlgorithm === "sShape"
            ? baseline
            : result?.optimized ?? null;

    const distanceDifference =
        result && baseline
            ? percentImprovement(
                result.optimized.totalDistanceM,
                baseline.totalDistanceM
            )
            : null;

    const loadDifference =
        result && baseline
            ? percentImprovement(
                result.optimized.loadDistanceKgM,
                baseline.loadDistanceKgM
            )
            : null;

    const equalResults =
        result !== null &&
        baseline !== null &&
        result.optimized.totalDistanceM ===
        baseline.totalDistanceM &&
        result.optimized.loadDistanceKgM ===
        baseline.loadDistanceKgM;

    function selectTask(id: number) {
        if (calculating) {
            return;
        }

        setSelectedId(id);
        setResult(null);
        setAlgorithm("optimized");
        setError("");
    }

    async function calculate() {
        if (!selectedTask || calculating) {
            return;
        }

        setCalculating(true);
        setResult(null);
        setError("");

        try {
            const comparison =
                await calculateTaskRoute(
                    selectedTask.id,
                    credentials
                );

            setResult(comparison);

            setAlgorithm(
                comparison.recommendedAlgorithm === "S_SHAPE"
                && comparison.sShape !== null
                    ? "sShape"
                    : "optimized"
            );

        } catch (cause) {
            const message =
                cause instanceof Error
                    ? cause.message
                    : "Unable to calculate route.";

            if (
                message === "Invalid username or password"
            ) {
                onUnauthorized?.();
            } else {
                setError(message);
            }

        } finally {
            setCalculating(false);
        }
    }

    return (
        <div className="rp-page">
            <header className="page-heading">
                <span className="eyebrow">
                    SMART PICKING
                </span>

                <h1>Route Planner</h1>

                <p>
                    Select a picking order, compare available
                    routes and follow the recommended picking
                    sequence.
                </p>
            </header>

            <div className="rp-layout">
                <section className="rp-panel rp-orders">
                    <div className="rp-section-heading">
                        <div>
                            <span className="eyebrow">
                                STEP 01
                            </span>

                            <h2>
                                {role === "MANAGER"
                                    ? "Choose an order"
                                    : "My active orders"}
                            </h2>
                        </div>

                        <span className="rp-count">
                            {availableTasks.length}
                        </span>
                    </div>

                    <label htmlFor="rp-search">
                        Find a picking order
                    </label>

                    <input
                        id="rp-search"
                        className="rp-search"
                        type="search"
                        placeholder="Search by product, warehouse or employee"
                        value={query}
                        onChange={(event) =>
                            setQuery(event.target.value)
                        }
                    />

                    {loadingTasks ? (
                        <div className="rp-empty">
                            Loading orders...
                        </div>

                    ) : availableTasks.length === 0 ? (
                        <div className="rp-empty">
                            {role === "MANAGER"
                                ? "No active orders. Create one in Picking Tasks."
                                : "You have no assigned orders yet."}
                        </div>

                    ) : matchingTasks.length === 0 ? (
                        <div className="rp-empty">
                            No orders match your search.
                        </div>

                    ) : (
                        <div className="rp-order-list">
                            {matchingTasks.map((task) => (
                                <button
                                    type="button"
                                    key={task.id}
                                    className={`rp-order ${
                                        selectedId === task.id
                                            ? "rp-order--selected"
                                            : ""
                                    }`}
                                    onClick={() =>
                                        selectTask(task.id)
                                    }
                                    disabled={calculating}
                                >
                                    <div className="rp-order__header">
                                        <strong>
                                            Order #{task.id}
                                        </strong>

                                        <span>
                                            {formatStatus(task.status)}
                                        </span>
                                    </div>

                                    <p>{task.warehouseName}</p>

                                    {role === "MANAGER" && (
                                        <small>
                                            Assigned:{" "}
                                            {task.assignedPickerUsername ??
                                                "Not assigned"}
                                        </small>
                                    )}

                                    <div className="rp-order__products">
                                        {task.items
                                            .slice(0, 3)
                                            .map((item) => (
                                                <span key={item.id}>
                                                    {item.productName} ×{" "}
                                                    {item.requiredQuantity}
                                                </span>
                                            ))}

                                        {task.items.length > 3 && (
                                            <span>
                                                +{task.items.length - 3} more
                                            </span>
                                        )}
                                    </div>
                                </button>
                            ))}
                        </div>
                    )}
                </section>

                <div className="rp-right">
                    <section className="rp-panel rp-selected">
                        <div className="rp-section-heading">
                            <div>
                                <span className="eyebrow">
                                    STEP 02
                                </span>

                                <h2>Build the route</h2>
                            </div>
                        </div>

                        {selectedTask ? (
                            <>
                                <div className="rp-selected__meta">
                                    <div>
                                        <span>Selected order</span>

                                        <strong>
                                            #{selectedTask.id}
                                        </strong>
                                    </div>

                                    <div>
                                        <span>Warehouse</span>

                                        <strong>
                                            {selectedTask.warehouseName}
                                        </strong>
                                    </div>

                                    <div>
                                        <span>Products</span>

                                        <strong>
                                            {selectedTask.items.length} {selectedTask.items.length === 1 ? "type" : "types"}
                                        </strong>
                                    </div>
                                </div>

                                <RouteInputs
                                    key={selectedTask.id}
                                    task={selectedTask}
                                    credentials={credentials}
                                />

                                <button
                                    type="button"
                                    className="rp-calculate"
                                    onClick={() => void calculate()}
                                    disabled={
                                        calculating || loadingTasks
                                    }
                                >
                                    {calculating
                                        ? "Calculating route..."
                                        : "Calculate & compare routes →"}
                                </button>

                                <p className="rp-helper">
                                    The optimizer considers warehouse
                                    connections, available stock,
                                    product quantities and weight.
                                    The recommended route is compared
                                    with the standard S-shape route
                                    when available.
                                </p>
                            </>

                        ) : (
                            <div className="rp-empty">
                                Select an order on the left
                                to continue.
                            </div>
                        )}
                    </section>

                    {error && (
                        <div
                            className="rp-error"
                            role="alert"
                        >
                            {error}
                        </div>
                    )}

                    {result && selectedTask && (
                        <section className="rp-panel rp-results">
                            <div className="rp-section-heading">
                                <div>
                                    <span className="eyebrow">
                                        STEP 03 · RESULTS
                                    </span>

                                    <h2>Route comparison</h2>
                                </div>

                                <span className="rp-ready">
                                    Ready
                                </span>
                            </div>


                            <div className="rp-impact">
                                <div>
                                    <span>
                                        Walking distance versus S-shape
                                    </span>

                                    <strong>
                                        {formatDifference(distanceDifference)}
                                    </strong>

                                    <small>
                                        Target: ≥ 10% reduction
                                    </small>

                                    <small>
                                        {kpiStatus(distanceDifference, 10)}
                                    </small>
                                </div>

                                <div>
                                    <span>
                                        Load-distance versus S-shape
                                    </span>

                                    <strong>
                                        {formatDifference(loadDifference)}
                                    </strong>

                                    <small>
                                        Target: ≥ 5% reduction
                                    </small>

                                    <small>
                                        {kpiStatus(loadDifference, 5)}
                                    </small>
                                </div>
                            </div>

                            <div className="rp-algorithms">
                                <AlgorithmSummary
                                    title="Optimized route"
                                    description={
                                        usesBaselineFallback
                                            ? "Using the S-shape route as fallback"
                                            : "Inventory-aware, weight-aware optimization"
                                    }
                                    route={result.optimized}
                                    baseline={baseline}
                                    selected={selectedAlgorithm === "optimized"}
                                    primary={!usesBaselineFallback}
                                    onSelect={() => setAlgorithm("optimized")}
                                />

                                {baseline ? (
                                    <AlgorithmSummary
                                        title="S-shape route"
                                        description="Standard warehouse traversal"
                                        route={baseline}
                                        baseline={result.optimized}
                                        selected={
                                            selectedAlgorithm === "sShape"
                                        }
                                        primary={usesBaselineFallback}
                                        onSelect={() =>
                                            setAlgorithm("sShape")
                                        }
                                    />

                                ) : (
                                    <UnavailableBaseline/>
                                )}
                            </div>

                            {!baseline && (
                                <p className="rp-helper">
                                    A feasible recommended route was
                                    calculated. Percentage improvements
                                    cannot be reported because the
                                    S-shape route is unavailable.
                                </p>
                            )}

                            {usesBaselineFallback && (
                                <p className="rp-helper">
                                    The S-shape route is recommended because
                                    no alternative route provides a measurable
                                    improvement without increasing walking
                                    distance or load-distance.
                                </p>
                            )}

                            {equalResults && !usesBaselineFallback && (
                                <p className="rp-helper">
                                    Both algorithms produced routes with
                                    the same walking distance and
                                    load-distance. No measurable
                                    improvement was found for this order.
                                </p>
                            )}

                            {currentRoute && (
                                <div className="rp-route-detail">
                                    <div className="rp-section-heading">
                                        <div>
                                            <span className="eyebrow">
                                                PICKING DIRECTIONS
                                            </span>

                                            <h3>
                                                {selectedAlgorithm === "sShape"
                                                    ? usesBaselineFallback
                                                        ? "Recommended picking order (S-shape)"
                                                        : "S-shape picking order"
                                                    : usesBaselineFallback
                                                        ? "Fallback picking order (S-shape)"
                                                        : "Recommended picking order"}
                                            </h3>
                                        </div>

                                        <span className="rp-count">
                                            {
                                                currentRoute.stops.filter(
                                                    (stop) =>
                                                        stop.productId !== null
                                                ).length
                                            }{" "}
                                            picks
                                        </span>
                                    </div>

                                    <RouteJourney
                                        route={currentRoute}
                                        task={selectedTask}
                                    />
                                </div>
                            )}

                            <p className="rp-helper">
                                Load-distance is calculated by
                                multiplying the carried weight by
                                the distance travelled on each
                                route segment.
                            </p>

                            <p className="rp-helper">
                                This is a sequence diagram,
                                not a floor-plan overlay.
                            </p>
                        </section>
                    )}
                </div>
            </div>
        </div>
    );
}

export default function RoutePlannerPage(props: Props) {
    if (props.role === "PICKER") {
        return (
            <PickerWorkspace
                credentials={props.credentials}
                onUnauthorized={props.onUnauthorized}
            />
        );
    }

    return <ManagerRoutePlannerPage {...props} />;
}
