import { useEffect, useMemo, useRef, useState } from "react";
import type { KeyboardEvent, PointerEvent } from "react";

import type { PickingMap } from "../api/pickingMap";
import type { RouteResult } from "../types/route";

import "./PickingRouteMap.css";

interface Props {
    map: PickingMap;
    route: RouteResult;
    step: number;
}

export function validatePickingMap(
    map: PickingMap,
    route: RouteResult
) {
    const nodes = new Map(
        map.nodes.map((node) => [node.id, node])
    );

    if (
        nodes.size !== map.nodes.length ||
        nodes.size === 0 ||
        map.nodes.some(
            (node) =>
                !Number.isFinite(node.x) ||
                !Number.isFinite(node.y)
        )
    ) {
        throw new Error("Warehouse map contains invalid nodes.");
    }

    const connections = new Set<string>();

    for (const edge of map.edges) {
        if (
            !nodes.has(edge.fromNodeId) ||
            !nodes.has(edge.toNodeId)
        ) {
            throw new Error("Warehouse map contains an invalid edge.");
        }

        connections.add(
            `${edge.fromNodeId}:${edge.toNodeId}`
        );

        if (edge.bidirectional) {
            connections.add(
                `${edge.toNodeId}:${edge.fromNodeId}`
            );
        }
    }

    const path = route.fullPathNodeIds;

    if (
        path.length === 0 ||
        path.some((id) => !nodes.has(id))
    ) {
        throw new Error("Route does not match the warehouse map.");
    }

    for (let i = 1; i < path.length; i++) {
        if (
            !connections.has(
                `${path[i - 1]}:${path[i]}`
            )
        ) {
            throw new Error("Route contains an invalid connection.");
        }
    }

    if (
        nodes.get(path[0])?.type !== "ENTRANCE" ||
        nodes.get(path[path.length - 1])?.type !== "EXIT"
    ) {
        throw new Error("Route has an invalid entrance or exit.");
    }

    getStopIndexes(route);
}

function getStopIndexes(route: RouteResult) {
    let cursor = 0;

    return route.stops.map((stop) => {
        const index = route.fullPathNodeIds.indexOf(
            stop.nodeId,
            cursor
        );

        if (index === -1) {
            throw new Error(
                "Picking stop is missing from the route."
            );
        }

        cursor = index;
        return index;
    });
}

const MAP_WIDTH = 840;
const MAP_HEIGHT = 480;
const MIN_ZOOM = 1;
const MAX_ZOOM = 6;
const ZOOM_FACTOR = 1.25;

interface Camera {
    zoom: number;
    x: number;
    y: number;
}

const INITIAL_CAMERA: Camera = { zoom: 1, x: 0, y: 0 };

function clamp(value: number, min: number, max: number) {
    return Math.max(min, Math.min(max, value));
}

function constrainCamera(camera: Camera): Camera {
    const zoom = clamp(camera.zoom, MIN_ZOOM, MAX_ZOOM);

    return {
        zoom,
        x: clamp(camera.x, MAP_WIDTH * (1 - zoom), 0),
        y: clamp(camera.y, MAP_HEIGHT * (1 - zoom), 0),
    };
}

function zoomAt(camera: Camera, factor: number, x: number, y: number) {
    const zoom = clamp(camera.zoom * factor, MIN_ZOOM, MAX_ZOOM);
    const ratio = zoom / camera.zoom;

    return constrainCamera({
        zoom,
        x: x - (x - camera.x) * ratio,
        y: y - (y - camera.y) * ratio,
    });
}

function svgPoint(svg: SVGSVGElement, clientX: number, clientY: number) {
    const matrix = svg.getScreenCTM();
    if (!matrix) return null;

    const point = svg.createSVGPoint();
    point.x = clientX;
    point.y = clientY;

    return point.matrixTransform(matrix.inverse());
}

export default function PickingRouteMap({
                                            map,
                                            route,
                                            step,
                                        }: Props) {
    const width = MAP_WIDTH;
    const height = MAP_HEIGHT;
    const padding = 45;

    const [camera, setCamera] = useState<Camera>(INITIAL_CAMERA);
    const [dragging, setDragging] = useState(false);
    const [fullscreen, setFullscreen] = useState(false);
    const [fullscreenError, setFullscreenError] = useState("");
    const panelRef = useRef<HTMLElement>(null);
    const svgRef = useRef<SVGSVGElement>(null);
    const dragRef = useRef<{ id: number; x: number; y: number } | null>(null);

    useEffect(() => {
        setCamera(INITIAL_CAMERA);
        dragRef.current = null;
        setDragging(false);
    }, [route, map]);

    useEffect(() => {
        const svg = svgRef.current;
        if (!svg) return;

        const handleWheel = (event: WheelEvent) => {
            event.preventDefault();
            if (event.deltaY === 0) return;

            const point = svgPoint(svg, event.clientX, event.clientY);
            if (!point) return;

            const factor = event.deltaY < 0
                ? ZOOM_FACTOR
                : 1 / ZOOM_FACTOR;

            setCamera((previous) => zoomAt(previous, factor, point.x, point.y));
        };

        svg.addEventListener("wheel", handleWheel, { passive: false });
        return () => svg.removeEventListener("wheel", handleWheel);
    }, []);

    useEffect(() => {
        function syncFullscreen() {
            setFullscreen(document.fullscreenElement === panelRef.current);
        }

        document.addEventListener("fullscreenchange", syncFullscreen);
        return () => document.removeEventListener("fullscreenchange", syncFullscreen);
    }, []);

    function zoomBy(factor: number) {
        setCamera((previous) => zoomAt(previous, factor, width / 2, height / 2));
    }

    function resetView() {
        setCamera(INITIAL_CAMERA);
    }

    async function toggleFullscreen() {
        const panel = panelRef.current;
        if (!panel) return;

        setFullscreenError("");

        try {
            if (document.fullscreenElement === panel) {
                await document.exitFullscreen();
            } else if (panel.requestFullscreen && document.fullscreenEnabled) {
                await panel.requestFullscreen();
            } else {
                setFullscreenError("Fullscreen is not supported by this browser.");
            }
        } catch {
            setFullscreenError("Unable to change fullscreen mode.");
        }
    }

    function handlePointerDown(event: PointerEvent<SVGSVGElement>) {
        if (event.button !== 0 || !event.isPrimary || camera.zoom <= MIN_ZOOM) return;

        const point = svgPoint(event.currentTarget, event.clientX, event.clientY);
        if (!point) return;

        event.currentTarget.setPointerCapture(event.pointerId);
        dragRef.current = { id: event.pointerId, x: point.x, y: point.y };
        setDragging(true);
    }

    function handlePointerMove(event: PointerEvent<SVGSVGElement>) {
        const drag = dragRef.current;
        if (!drag || drag.id !== event.pointerId) return;

        const point = svgPoint(event.currentTarget, event.clientX, event.clientY);
        if (!point) return;

        const dx = point.x - drag.x;
        const dy = point.y - drag.y;

        dragRef.current = { id: event.pointerId, x: point.x, y: point.y };
        setCamera((previous) => constrainCamera({
            ...previous,
            x: previous.x + dx,
            y: previous.y + dy,
        }));
    }

    function endDrag(event: PointerEvent<SVGSVGElement>) {
        if (dragRef.current?.id !== event.pointerId) return;

        dragRef.current = null;
        setDragging(false);

        if (event.currentTarget.hasPointerCapture(event.pointerId)) {
            event.currentTarget.releasePointerCapture(event.pointerId);
        }
    }

    function handleMapKeyDown(event: KeyboardEvent<SVGSVGElement>) {
        if (event.key === "+" || event.key === "=") {
            event.preventDefault();
            zoomBy(ZOOM_FACTOR);
            return;
        }

        if (event.key === "-") {
            event.preventDefault();
            zoomBy(1 / ZOOM_FACTOR);
            return;
        }

        if (event.key === "Home") {
            event.preventDefault();
            resetView();
            return;
        }

        const distance = 40;
        let dx = 0;
        let dy = 0;

        switch (event.key) {
            case "ArrowLeft": dx = distance; break;
            case "ArrowRight": dx = -distance; break;
            case "ArrowUp": dy = distance; break;
            case "ArrowDown": dy = -distance; break;
            default: return;
        }

        event.preventDefault();
        setCamera((previous) => constrainCamera({
            ...previous,
            x: previous.x + dx,
            y: previous.y + dy,
        }));
    }

    const points = useMemo(() => {
        const minX = Math.min(...map.nodes.map((node) => node.x));
        const maxX = Math.max(...map.nodes.map((node) => node.x));

        const minY = Math.min(...map.nodes.map((node) => node.y));
        const maxY = Math.max(...map.nodes.map((node) => node.y));

        const rangeX = Math.max(maxX - minX, 1);
        const rangeY = Math.max(maxY - minY, 1);

        const scale = Math.min(
            (width - padding * 2) / rangeX,
            (height - padding * 2) / rangeY
        );

        const offsetX =
            (width - (maxX - minX) * scale) / 2;

        const offsetY =
            (height - (maxY - minY) * scale) / 2;

        return new Map(
            map.nodes.map((node) => [
                node.id,
                {
                    x: offsetX + (node.x - minX) * scale,
                    y: height - offsetY - (node.y - minY) * scale,
                },
            ])
        );
    }, [map]);

    const stopIndexes = useMemo(
        () => getStopIndexes(route),
        [route]
    );

    const confirmedIndex =
        step > 0
            ? stopIndexes[
            Math.min(step - 1, stopIndexes.length - 1)
            ] ?? 0
            : 0;

    const nextIndex =
        stopIndexes[step] ??
        route.fullPathNodeIds.length - 1;

    function pathPoints(ids: number[]) {
        return ids
            .map((id) => {
                const point = points.get(id);

                return point
                    ? `${point.x},${point.y}`
                    : "";
            })
            .filter(Boolean)
            .join(" ");
    }

    const confirmedPath = pathPoints(
        route.fullPathNodeIds.slice(0, confirmedIndex + 1)
    );

    const remainingPath = pathPoints(
        route.fullPathNodeIds.slice(confirmedIndex)
    );

    const nextSegment = pathPoints(
        route.fullPathNodeIds.slice(
            confirmedIndex,
            nextIndex + 1
        )
    );

    const currentStop = route.stops[step];

    const stopNumbers = useMemo(() => {
        const numbers = new Map<number, number[]>();

        route.stops.forEach((stop, index) => {
            if (stop.productId === null) return;

            const existing = numbers.get(stop.nodeId) ?? [];
            numbers.set(stop.nodeId, [...existing, index + 1]);
        });

        return numbers;
    }, [route]);

    const completedNodes = new Set(
        route.stops
            .slice(0, step)
            .map((stop) => stop.nodeId)
    );

    const pendingNodes = new Set(
        route.stops
            .slice(step)
            .map((stop) => stop.nodeId)
    );

    const nextNode = map.nodes.find(
        (node) => node.id === currentStop?.nodeId
    );

    return (
        <section className="prm-panel" ref={panelRef}>
            <div className="prm-header">
                <div>
                    <span className="eyebrow">
                        WAREHOUSE NAVIGATION
                    </span>

                    <h3>Picking route map</h3>
                </div>

                <span className="prm-step-count">
                    Step {Math.min(step + 1, route.stops.length)}
                    {" / "}
                    {route.stops.length}
                </span>
            </div>

            <div className="prm-toolbar" role="group" aria-label="Map controls">
                <div className="prm-zoom-controls">
                    <button
                        type="button"
                        aria-label="Zoom in"
                        title="Zoom in"
                        disabled={camera.zoom >= MAX_ZOOM}
                        onClick={() => zoomBy(ZOOM_FACTOR)}
                    >+</button>
                    <span className="prm-zoom-level">{Math.round(camera.zoom * 100)}%</span>
                    <button
                        type="button"
                        aria-label="Zoom out"
                        title="Zoom out"
                        disabled={camera.zoom <= MIN_ZOOM}
                        onClick={() => zoomBy(1 / ZOOM_FACTOR)}
                    >−</button>
                </div>
                <div className="prm-view-controls">
                    <button type="button" onClick={resetView}>Reset view</button>
                    <button type="button" onClick={() => void toggleFullscreen()}>
                        {fullscreen ? "Exit fullscreen" : "Fullscreen"}
                    </button>
                </div>
            </div>

            {fullscreenError && <p className="prm-error" role="alert">{fullscreenError}</p>}

            <div className={`prm-map${dragging ? " prm-dragging" : camera.zoom > MIN_ZOOM ? " prm-zoomed" : ""}`}>
                <svg
                    ref={svgRef}
                    viewBox={`0 0 ${width} ${height}`}
                    role="img"
                    tabIndex={0}
                    aria-label="Warehouse layout and recommended picking route. Use plus and minus to zoom, arrow keys to pan, and Home to reset."
                    onPointerDown={handlePointerDown}
                    onPointerMove={handlePointerMove}
                    onPointerUp={endDrag}
                    onPointerCancel={endDrag}
                    onLostPointerCapture={endDrag}
                    onKeyDown={handleMapKeyDown}
                >
                    <g transform={`translate(${camera.x} ${camera.y}) scale(${camera.zoom})`}>
                        {map.edges.map((edge, index) => {
                            const from = points.get(edge.fromNodeId);
                            const to = points.get(edge.toNodeId);

                            if (!from || !to) return null;

                            return (
                                <line
                                    key={index}
                                    x1={from.x}
                                    y1={from.y}
                                    x2={to.x}
                                    y2={to.y}
                                    className="prm-edge"
                                />
                            );
                        })}

                        <polyline
                            points={confirmedPath}
                            className="prm-confirmed-path"
                        />

                        <polyline
                            points={remainingPath}
                            className="prm-remaining-path"
                        />

                        <polyline
                            points={nextSegment}
                            className="prm-next-segment"
                        />

                        {map.nodes.map((node) => {
                            const point = points.get(node.id);

                            if (!point) return null;

                            const current =
                                node.id === currentStop?.nodeId;

                            const completed =
                                completedNodes.has(node.id) &&
                                !pendingNodes.has(node.id);

                            const pending =
                                pendingNodes.has(node.id);

                            const entrance =
                                node.type === "ENTRANCE";

                            const exit =
                                node.type === "EXIT";

                            const fill = current
                                ? "#f59e0b"
                                : completed
                                    ? "#16a34a"
                                    : entrance
                                        ? "#16a34a"
                                        : exit
                                            ? "#ef4444"
                                            : pending
                                                ? "#4166d5"
                                                : "#a6b3c5";

                            const numbers = stopNumbers.get(node.id) ?? [];
                            const radius = current
                                ? 12
                                : numbers.length > 0
                                    ? 9
                                    : completed || pending || entrance || exit
                                        ? 7
                                        : 4;

                            return (
                                <g key={node.id}>
                                    {current && (
                                        <circle
                                            cx={point.x}
                                            cy={point.y}
                                            r={17}
                                            fill="#f59e0b"
                                            opacity={0.2}
                                        />
                                    )}

                                    <circle
                                        cx={point.x}
                                        cy={point.y}
                                        r={radius}
                                        fill={fill}
                                        stroke="#fff"
                                        strokeWidth={1.5}
                                    >
                                        <title>
                                            {node.code} — {node.type}
                                            {numbers.length > 0 ? ` — Stops ${numbers.join(", ")}` : ""}
                                        </title>
                                    </circle>

                                    {numbers.length > 0 && (
                                        <text
                                            x={point.x}
                                            y={point.y}
                                            dy="0.35em"
                                            textAnchor="middle"
                                            className="prm-stop-number"
                                        >
                                            {numbers.length === 1 ? numbers[0] : `${numbers[0]}+`}
                                        </text>
                                    )}
                                    {numbers.length > 1 && (
                                        <text
                                            x={point.x + radius + 4}
                                            y={point.y + 4}
                                            className="prm-node-label prm-shared-label"
                                        >
                                            {numbers.join(", ")}
                                        </text>
                                    )}

                                    {(current || entrance || exit) && (
                                        <text
                                            x={point.x}
                                            y={point.y - 21}
                                            textAnchor="middle"
                                            className="prm-node-label"
                                        >
                                            {current
                                                ? node.code
                                                : entrance
                                                    ? "Start"
                                                    : "Exit"}
                                        </text>
                                    )}
                                </g>
                            );
                        })}
                    </g>
                </svg>
            </div>

            <div className="prm-legend">
                <span>
                    <i style={{ background: "#16a34a" }} />
                    Confirmed picks
                </span>

                <span>
                    <i style={{ background: "#4166d5" }} />
                    Remaining route
                </span>

                <span>
                    <i style={{ background: "#f59e0b" }} />
                    Next segment
                </span>

                <span>
                    <i style={{ background: "#a6b3c5" }} />
                    Warehouse nodes
                </span>
            </div>

            {nextNode && (
                <div className="prm-location">
                    <span>
                        {currentStop?.productId === null
                            ? "Proceed to exit"
                            : "Next storage location"}
                    </span>

                    <strong>{nextNode.code}</strong>
                </div>
            )}

            <p className="prm-note prm-map-help">
                Use the zoom buttons or mouse wheel to zoom. Drag the map when zoomed in.
                Numbered markers show picking stops; shared locations display multiple stop numbers.
            </p>

            <p className="prm-note">
                Planned navigation based on confirmed picking
                steps. The map does not track your live position.
            </p>
        </section>
    );
}
