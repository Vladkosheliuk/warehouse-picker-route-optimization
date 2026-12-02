import {useEffect, useRef, useState} from "react";
import type {ChangeEvent} from "react";
import type {Credentials} from "../api/client";
import {getWarehouses} from "../api/warehouses";
import {getWarehouseMap, importWarehouseMap} from "../api/warehouseMaps";
import type {Warehouse} from "../types/warehouse";
import type {
    WarehouseMap,
    WarehouseMapEdge,
    WarehouseMapNode,
    WarehouseNodeType,
} from "../types/warehouseMap";
import InteractiveWarehouseMap from "../components/InteractiveWarehouseMap";
import WarehouseLayoutGenerator from "../components/WarehouseLayoutGenerator";
import "./WarehouseMapsPage.css";

type Props = { credentials: Credentials };

const nodeTypes: WarehouseNodeType[] = [
    "ENTRANCE", "EXIT", "INTERSECTION", "STORAGE",
];
const MAX_FILE_SIZE = 2 * 1024 * 1024;

function isObject(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

function validDecimal(value: unknown): value is number {
    return typeof value === "number" && Number.isFinite(value) &&
        Math.abs(value) < 100000000 &&
        Math.abs(value * 100 - Math.round(value * 100)) < 0.000001;
}

function reachable(start: string, graph: Map<string, Set<string>>) {
    const visited = new Set<string>();
    const queue = [start];
    visited.add(start);

    for (let i = 0; i < queue.length; i++) {
        for (const next of graph.get(queue[i]) ?? []) {
            if (!visited.has(next)) {
                visited.add(next);
                queue.push(next);
            }
        }
    }
    return visited;
}

function validateConnectivity(nodes: WarehouseMapNode[], edges: WarehouseMapEdge[]) {
    const entrance = nodes.find((node) => node.type === "ENTRANCE")!;
    const exit = nodes.find((node) => node.type === "EXIT")!;
    const forward = new Map<string, Set<string>>();
    const reverse = new Map<string, Set<string>>();

    for (const node of nodes) {
        forward.set(node.code, new Set());
        reverse.set(node.code, new Set());
    }
    for (const edge of edges) {
        forward.get(edge.from)!.add(edge.to);
        reverse.get(edge.to)!.add(edge.from);
        if (edge.bidirectional) {
            forward.get(edge.to)!.add(edge.from);
            reverse.get(edge.from)!.add(edge.to);
        }
    }
    if (reachable(entrance.code, forward).size !== nodes.length ||
        reachable(exit.code, reverse).size !== nodes.length) {
        throw new Error("Every node must be reachable from the entrance and must have a path to the exit.");
    }
}

function parseMapJson(value: unknown): WarehouseMap {
    if (!isObject(value) || !Array.isArray(value.nodes) || !Array.isArray(value.edges)) {
        throw new Error("JSON must contain nodes and edges arrays.");
    }
    if (value.nodes.length < 3 || value.nodes.length > 1000) {
        throw new Error("Map must contain between 3 and 1000 nodes.");
    }
    if (value.edges.length < 1 || value.edges.length > 5000) {
        throw new Error("Map must contain between 1 and 5000 edges.");
    }

    const nodes: WarehouseMapNode[] = value.nodes.map((item: unknown, i: number) => {
        if (!isObject(item) || typeof item.code !== "string" ||
            !/^[A-Za-z0-9_-]{1,50}$/.test(item.code)) {
            throw new Error(`Invalid node code at position ${i + 1}.`);
        }
        if (typeof item.type !== "string" ||
            !nodeTypes.includes(item.type as WarehouseNodeType)) {
            throw new Error(`Invalid node type: ${item.code}.`);
        }
        if (!validDecimal(item.x) || !validDecimal(item.y)) {
            throw new Error(`Invalid coordinates: ${item.code}.`);
        }
        return {
            code: item.code,
            type: item.type as WarehouseNodeType,
            x: item.x,
            y: item.y,
        };
    });

    const codes = new Set(nodes.map((node) => node.code));
    if (codes.size !== nodes.length) {
        throw new Error("The map contains duplicate node codes.");
    }
    if (nodes.filter((node) => node.type === "ENTRANCE").length !== 1) {
        throw new Error("The map must have exactly one ENTRANCE.");
    }
    if (nodes.filter((node) => node.type === "EXIT").length !== 1) {
        throw new Error("The map must have exactly one EXIT.");
    }
    if (!nodes.some((node) => node.type === "STORAGE")) {
        throw new Error("The map must contain at least one STORAGE node.");
    }

    const edgeKeys = new Set<string>();
    const edges: WarehouseMapEdge[] = value.edges.map((item: unknown, i: number) => {
        if (!isObject(item) || typeof item.from !== "string" ||
            typeof item.to !== "string" || !codes.has(item.from) || !codes.has(item.to)) {
            throw new Error(`Edge ${i + 1} references an unknown node.`);
        }
        if (item.from === item.to) {
            throw new Error("An edge cannot connect a node to itself.");
        }
        if (!validDecimal(item.distanceM) || item.distanceM <= 0) {
            throw new Error(`Invalid distance for edge ${i + 1}.`);
        }
        if (typeof item.bidirectional !== "boolean") {
            throw new Error(`Invalid direction for edge ${i + 1}.`);
        }
        const key = `${item.from}\u0000${item.to}`;
        if (edgeKeys.has(key)) {
            throw new Error(`Duplicate edge: ${item.from} → ${item.to}.`);
        }
        edgeKeys.add(key);
        return {
            from: item.from,
            to: item.to,
            distanceM: item.distanceM,
            bidirectional: item.bidirectional,
        };
    });

    validateConnectivity(nodes, edges);
    return {nodes, edges};
}

function sameMap(first: WarehouseMap, second: WarehouseMap): boolean {
    // Database queries may return the same nodes and edges in a different order.
    const nodeKeys = (map: WarehouseMap) => map.nodes.map((node) =>
        JSON.stringify([node.code, node.type, node.x, node.y])
    ).sort();
    const edgeKeys = (map: WarehouseMap) => map.edges.map((edge) =>
        JSON.stringify([edge.from, edge.to, edge.distanceM, edge.bidirectional])
    ).sort();

    return JSON.stringify(nodeKeys(first)) === JSON.stringify(nodeKeys(second)) &&
        JSON.stringify(edgeKeys(first)) === JSON.stringify(edgeKeys(second));
}

function isUncertainImport(cause: unknown): boolean {
    return cause instanceof TypeError || (isObject(cause) &&
        (cause.name === "TimeoutError" || cause.name === "AbortError"));
}

export default function WarehouseMapsPage({credentials}: Props) {
    const [warehouses, setWarehouses] = useState<Warehouse[]>([]);
    const [warehouseId, setWarehouseId] = useState("");
    const [savedMap, setSavedMap] = useState<WarehouseMap | null>(null);
    const [previewMap, setPreviewMap] = useState<WarehouseMap | null>(null);
    const [fileName, setFileName] = useState("");
    const [generatorOpen, setGeneratorOpen] = useState(false);
    const [warehousesLoading, setWarehousesLoading] = useState(true);
    const [warehousesError, setWarehousesError] = useState("");
    const [warehousesRefresh, setWarehousesRefresh] = useState(0);
    const [mapRefresh, setMapRefresh] = useState(0);
    const [loading, setLoading] = useState(false);
    const [mapLoadError, setMapLoadError] = useState("");
    const [reading, setReading] = useState(false);
    const [importing, setImporting] = useState(false);
    const [checkingImport, setCheckingImport] = useState(false);
    const [error, setError] = useState("");
    const [success, setSuccess] = useState("");
    const fileInputRef = useRef<HTMLInputElement>(null);

    const hasSavedMap = Boolean(savedMap && (savedMap.nodes.length > 0 || savedMap.edges.length > 0));
    const displayedMap = previewMap ?? savedMap;
    const busy = reading || importing;
    const canImport = Boolean(warehouseId && savedMap && !hasSavedMap &&
        !loading && !busy && !mapLoadError && !warehousesError && !warehousesLoading);

    useEffect(() => {
        let active = true;
        setWarehousesLoading(true);
        setWarehousesError("");
        getWarehouses(credentials)
            .then((data) => {
                if (active) setWarehouses(data);
            })
            .catch((cause: unknown) => {
                if (active) setWarehousesError(
                    cause instanceof Error ? cause.message : "Cannot load warehouses."
                );
            })
            .finally(() => {
                if (active) setWarehousesLoading(false);
            });
        return () => {
            active = false;
        };
    }, [credentials, warehousesRefresh]);

    useEffect(() => {
        if (!warehouseId) return;
        let active = true;
        setLoading(true);
        setMapLoadError("");
        getWarehouseMap(Number(warehouseId), credentials)
            .then((map) => {
                if (active) setSavedMap(map);
            })
            .catch((cause: unknown) => {
                if (active) {
                    setSavedMap(null);
                    setMapLoadError(cause instanceof Error ? cause.message : "Cannot load warehouse map.");
                }
            })
            .finally(() => {
                if (active) setLoading(false);
            });
        return () => {
            active = false;
        };
    }, [warehouseId, credentials, mapRefresh]);

    function clearPreview() {
        setPreviewMap(null);
        setFileName("");
    }

    function changeWarehouse(id: string) {
        if (busy || generatorOpen || id === warehouseId) return;
        setWarehouseId(id);
        setLoading(Boolean(id));
        setSavedMap(null);
        clearPreview();
        setMapLoadError("");
        setError("");
        setSuccess("");
    }

    function refreshMap() {
        if (!warehouseId || busy || loading || previewMap) return;
        setLoading(true);
        setSavedMap(null);
        clearPreview();
        setMapLoadError("");
        setError("");
        setSuccess("");
        setMapRefresh((previous) => previous + 1);
    }

    async function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
        const file = event.target.files?.[0];
        event.target.value = "";
        if (!file || !canImport || generatorOpen) return;

        setReading(true);
        setError("");
        setSuccess("");
        clearPreview();
        try {
            if (!file.name.toLowerCase().endsWith(".json")) {
                throw new Error("Please select a .json file.");
            }
            if (file.size > MAX_FILE_SIZE) {
                throw new Error("JSON file must not exceed 2 MB.");
            }
            let value: unknown;
            try {
                value = JSON.parse(await file.text());
            } catch {
                throw new Error("The selected file could not be read as valid JSON.");
            }
            const map = parseMapJson(value);
            setPreviewMap(map);
            setFileName(file.name);
        } catch (cause) {
            setError(cause instanceof Error ? cause.message : "Cannot read map file.");
        } finally {
            setReading(false);
        }
    }

    async function confirmImport() {
        if (!canImport || !previewMap) return;
        const submittedMap = previewMap;
        const selectedId = Number(warehouseId);
        const successMessage = generatorOpen
            ? "Generated map imported successfully."
            : `Map from "${fileName}" imported successfully.`;

        setImporting(true);
        setError("");
        setSuccess("");
        try {
            const imported = await importWarehouseMap(selectedId, submittedMap, credentials);
            setSavedMap(imported);
            setSuccess(successMessage);
        } catch (cause) {
            // A failed response does not necessarily mean the transaction failed.
            setSavedMap(null);
            if (isUncertainImport(cause)) {
                setCheckingImport(true);
                try {
                    const actualMap = await getWarehouseMap(selectedId, credentials);
                    if (sameMap(submittedMap, actualMap)) {
                        setSavedMap(actualMap);
                        setSuccess(successMessage);
                    } else if (actualMap.nodes.length > 0 || actualMap.edges.length > 0) {
                        setSavedMap(actualMap);
                        setError("A different map is saved in this warehouse. Your import could not be confirmed.");
                    } else {
                        setError("The import result is not confirmed yet. The server may still be processing the map.");
                        setMapLoadError("Refresh the map before trying another import.");
                    }
                } catch {
                    setError("The import result could not be verified. Refresh the warehouse map to check whether it was saved.");
                    setMapLoadError("Refresh the map before trying another import.");
                }
            } else {
                setError(cause instanceof Error ? cause.message : "Map import failed.");
                setMapLoadError("Refresh the map before trying another import.");
            }
        } finally {
            setGeneratorOpen(false);
            clearPreview();
            setCheckingImport(false);
            setImporting(false);
        }
    }

    function exportMap() {
        if (!savedMap || !warehouseId || !hasSavedMap || loading || busy) return;
        const blob = new Blob([JSON.stringify(savedMap, null, 2)], {type: "application/json"});
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = `warehouse-${warehouseId}-map.json`;
        document.body.appendChild(link);
        link.click();
        link.remove();
        URL.revokeObjectURL(url);
    }

    return (
        <div className="warehouse-maps-page">
            <div className="page-heading">
                <span className="eyebrow">WAREHOUSE LAYOUT</span>
                <h1>Warehouse Maps</h1>
                <p>Generate, import, inspect and export warehouse layouts stored in PostgreSQL.</p>
            </div>

            <section className="warehouse-map-panel">
                <div className="warehouse-map-header">
                    <div>
                        <span className="eyebrow">SELECT WAREHOUSE</span>
                        <h2>Warehouse layout</h2>
                    </div>
                    {hasSavedMap && <span className="warehouse-map-saved">Saved in database</span>}
                </div>
                <label className="warehouse-map-label" htmlFor="warehouse-map-select">Warehouse</label>
                <select
                    id="warehouse-map-select"
                    className="warehouse-map-select"
                    value={warehouseId}
                    onChange={(event) => changeWarehouse(event.target.value)}
                    disabled={busy || generatorOpen || warehousesLoading || Boolean(warehousesError)}
                >
                    <option value="">Select a warehouse</option>
                    {warehouses.map((warehouse) => (
                        <option key={warehouse.id} value={warehouse.id}>#{warehouse.id} — {warehouse.name}</option>
                    ))}
                </select>
                {warehousesLoading && <p role="status" className="warehouse-map-help">Loading warehouses...</p>}
                {warehousesError && (
                    <>
                        <div className="warehouse-map-alert error" role="alert">{warehousesError}</div>
                        <button className="warehouse-map-secondary warehouse-map-button" type="button"
                                onClick={() => setWarehousesRefresh((previous) => previous + 1)}>
                            Retry loading warehouses
                        </button>
                    </>
                )}
                {!warehousesLoading && !warehousesError && warehouses.length === 0 && (
                    <p className="warehouse-map-help">Create a warehouse before importing a map.</p>
                )}
            </section>

            {error && <div className="warehouse-map-alert error" role="alert">{error}</div>}
            {success && <div className="warehouse-map-alert success" role="status">{success}</div>}

            {generatorOpen && (
                <div hidden={Boolean(previewMap)}>
                    <WarehouseLayoutGenerator
                        validateMap={parseMapJson}
                        onPreview={(map) => {
                            if (!canImport) return;
                            setPreviewMap(map);
                            setFileName("Generated layout");
                            setError("");
                            setSuccess("");
                        }}
                        onCancel={() => setGeneratorOpen(false)}
                    />
                </div>
            )}

            {warehouseId && (!generatorOpen || previewMap) && (
                <div className="warehouse-map-layout">
                    <section className="warehouse-map-panel">
                        <div className="warehouse-map-header">
                            <div>
                                <span className="eyebrow">GRAPH VISUALIZATION</span>
                                <h2>{previewMap ? "Map preview" : "Saved warehouse map"}</h2>
                            </div>
                            <button type="button" className="warehouse-map-secondary warehouse-map-refresh"
                                    onClick={refreshMap} disabled={loading || busy || Boolean(previewMap)}>
                                Refresh
                            </button>
                        </div>
                        {loading ? (
                            <div className="warehouse-map-empty" role="status">Loading map...</div>
                        ) : mapLoadError ? (
                            <div className="warehouse-map-empty" role="alert">{mapLoadError}</div>
                        ) : displayedMap && displayedMap.nodes.length > 0 ? (
                            <>
                                <div className="warehouse-map-stats">
                                    <span>{displayedMap.nodes.length} nodes</span>
                                    <span>{displayedMap.edges.length} edges</span>
                                </div>
                                {previewMap && !importing &&
                                    <p className="warehouse-map-warning">Preview only. This map has not been saved.</p>}
                                {importing && <p className="warehouse-map-help" role="status">
                                    {checkingImport ? "Checking whether the map was saved..." : "Saving the map to the database. Large layouts may take longer."}
                                </p>}
                                <InteractiveWarehouseMap
                                    key={`${warehouseId}-${previewMap ? "preview" : "saved"}-${mapRefresh}`}
                                    map={displayedMap}/>
                                <div className="warehouse-map-legend">
                                    <span>● Entrance</span><span>● Exit</span><span>● Storage</span><span>● Intersection</span>
                                </div>
                            </>
                        ) : savedMap && !hasSavedMap ? (
                            <div className="warehouse-map-empty">This warehouse has no map yet. Generate a layout or
                                choose a JSON file to preview.</div>
                        ) : (
                            <div className="warehouse-map-empty">No map available to display.</div>
                        )}
                    </section>

                    <section className="warehouse-map-panel">
                        <span className="eyebrow">JSON OPERATIONS</span>
                        <h2>Import / Export</h2>
                        <p className="warehouse-map-help">Select a JSON file to validate and preview the layout before
                            importing it into the database.</p>
                        <input ref={fileInputRef} type="file" accept=".json,application/json"
                               aria-label="Warehouse map JSON file" onChange={handleFileChange}
                               disabled={!canImport || Boolean(previewMap)} hidden/>
                        <button className="primary-button warehouse-map-button" type="button"
                                disabled={!canImport || Boolean(previewMap)}
                                onClick={() => fileInputRef.current?.click()}>
                            {reading ? "Validating JSON..." : "Choose JSON Map"}
                        </button>
                        <button className="warehouse-map-secondary" type="button"
                                disabled={!canImport || Boolean(previewMap)}
                                onClick={() => {
                                    setError("");
                                    setSuccess("");
                                    setGeneratorOpen(true);
                                }}>
                            Generate warehouse layout
                        </button>
                        {fileName && <p className="warehouse-map-filename">Selected: {fileName}</p>}
                        {previewMap && (
                            <div className="warehouse-map-preview-actions">
                                <button type="button" className="primary-button warehouse-map-button"
                                        disabled={!canImport} onClick={() => void confirmImport()}>
                                    {checkingImport ? "Checking saved map..." : importing ? "Importing map..." : "Confirm import"}
                                </button>
                                <button type="button" className="warehouse-map-secondary" disabled={busy}
                                        onClick={clearPreview}>{generatorOpen ? "Back to generator" : "Cancel preview"}</button>
                            </div>
                        )}
                        {hasSavedMap &&
                            <p className="warehouse-map-warning">This warehouse already has a map. Import is disabled to
                                protect existing data.</p>}
                        <button className="warehouse-map-secondary warehouse-map-export" type="button"
                                onClick={exportMap} disabled={!hasSavedMap || loading || busy}>
                            Export saved JSON
                        </button>
                        <p className="warehouse-map-help">The Spring Boot Backend validates the map again before saving
                            it. Existing maps cannot be overwritten.</p>
                    </section>
                </div>
            )}
        </div>
    );
}
