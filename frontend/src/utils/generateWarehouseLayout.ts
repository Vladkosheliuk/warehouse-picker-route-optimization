import type {WarehouseMap, WarehouseMapNode, WarehouseMapEdge} from "../types/warehouseMap";

export interface LayoutOptions {
    aisles: number;
    locationsPerAisle: number;
    aisleSpacing: number;
    locationSpacing: number;
    exitSide: "front" | "back";
}

export const DEFAULT_LAYOUT: LayoutOptions = {
    aisles: 4,
    locationsPerAisle: 10,
    aisleSpacing: 4,
    locationSpacing: 2,
    exitSide: "back",
};

export function generateWarehouseLayout(options: LayoutOptions): WarehouseMap {
    const {aisles, locationsPerAisle, aisleSpacing, locationSpacing, exitSide} = options;
    if (!Number.isInteger(aisles) || aisles < 1 || aisles > 50) {
        throw new Error("Number of aisles must be an integer between 1 and 50.");
    }
    if (!Number.isInteger(locationsPerAisle) || locationsPerAisle < 1 || locationsPerAisle > 100) {
        throw new Error("Locations per aisle must be an integer between 1 and 100.");
    }

    function toCentimeters(value: number): number {
        const scaled = value * 100;
        if (!Number.isFinite(value) || value < 0.1 || value > 100 ||
            Math.abs(scaled - Math.round(scaled)) > 0.000001) {
            throw new Error("Spacing must be between 0.1 and 100 m, with at most two decimal places.");
        }
        return Math.round(scaled);
    }

    const dx = toCentimeters(aisleSpacing);
    const dy = toCentimeters(locationSpacing);
    if (exitSide !== "front" && exitSide !== "back") {
        throw new Error("Select a valid exit position.");
    }
    const nodeCount = aisles * (locationsPerAisle + 2) + 2;
    if (nodeCount > 1000) {
        throw new Error("Generated layout must not exceed 1000 nodes. Reduce the number of aisles or locations.");
    }

    const nodes: WarehouseMapNode[] = [];
    const edges: WarehouseMapEdge[] = [];

    function node(code: string, type: WarehouseMapNode["type"], x: number, y: number) {
        const item = {code, type, x: x / 100, y: y / 100};
        nodes.push(item);
        return item;
    }

    function connect(from: WarehouseMapNode, to: WarehouseMapNode) {
        edges.push({
            from: from.code, to: to.code,
            distanceM: Math.round(Math.hypot(to.x - from.x, to.y - from.y) * 100) / 100,
            bidirectional: true
        });
    }

    const length = (locationsPerAisle + 1) * dy;
    const entry = node("ENTRY", "ENTRANCE", 0, 0);
    const front: WarehouseMapNode[] = [];
    const back: WarehouseMapNode[] = [];
    for (let i = 1; i <= aisles; i++) {
        const prefix = `A${String(i).padStart(2, "0")}`;
        const x = i * dx;
        const first = node(`${prefix}_F`, "INTERSECTION", x, 0);
        const last = node(`${prefix}_B`, "INTERSECTION", x, length);
        front.push(first);
        back.push(last);
        let previous = first;
        for (let j = 1; j <= locationsPerAisle; j++) {
            const storage = node(`${prefix}_S${String(j).padStart(3, "0")}`, "STORAGE", x, j * dy);
            connect(previous, storage);
            previous = storage;
        }
        connect(previous, last);
        if (i > 1) {
            connect(front[i - 2], first);
            connect(back[i - 2], last);
        }
    }
    const exit = node("EXIT", "EXIT", (aisles + 1) * dx, exitSide === "back" ? length : 0);
    connect(entry, front[0]);
    connect(exitSide === "back" ? back[aisles - 1] : front[aisles - 1], exit);
    return {nodes, edges};
}
