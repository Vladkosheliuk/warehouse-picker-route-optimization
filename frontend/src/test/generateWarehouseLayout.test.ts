import {describe, expect, it} from "vitest";
import {DEFAULT_LAYOUT, generateWarehouseLayout} from "../utils/generateWarehouseLayout";

describe("generateWarehouseLayout", () => {
    it("generates the default layout with unique nodes and connections", () => {
        const map = generateWarehouseLayout(DEFAULT_LAYOUT);
        expect(map.nodes).toHaveLength(50);
        expect(map.edges).toHaveLength(52);
        expect(map.nodes.filter((n) => n.type === "STORAGE")).toHaveLength(40);
        expect(map.nodes.filter((n) => n.type === "ENTRANCE")).toHaveLength(1);
        expect(map.nodes.filter((n) => n.type === "EXIT")).toHaveLength(1);
        expect(new Set(map.nodes.map((n) => n.code)).size).toBe(map.nodes.length);
        expect(new Set(map.edges.map((e) => [e.from, e.to].sort().join(":"))).size).toBe(map.edges.length);
    });

    it("connects every node and calculates walking distances from coordinates", () => {
        const map = generateWarehouseLayout({...DEFAULT_LAYOUT, aisleSpacing: 3.25, locationSpacing: 1.15});
        const nodes = new Map(map.nodes.map((n) => [n.code, n]));
        const graph = new Map(map.nodes.map((n) => [n.code, new Set<string>()]));
        for (const edge of map.edges) {
            const a = nodes.get(edge.from)!;
            const b = nodes.get(edge.to)!;
            expect(edge.bidirectional).toBe(true);
            expect(edge.distanceM).toBeGreaterThan(0);
            expect(a.x === b.x || a.y === b.y).toBe(true);
            expect(edge.distanceM).toBeCloseTo(Math.hypot(a.x - b.x, a.y - b.y), 8);
            graph.get(a.code)!.add(b.code);
            graph.get(b.code)!.add(a.code);
        }
        const visited = new Set(["ENTRY"]);
        const queue = ["ENTRY"];
        for (let i = 0; i < queue.length; i++) {
            for (const next of graph.get(queue[i])!) {
                if (!visited.has(next)) {
                    visited.add(next);
                    queue.push(next);
                }
            }
        }
        expect(visited.size).toBe(map.nodes.length);
        expect(visited.has("EXIT")).toBe(true);
    });

    it("allows the exit on the same cross-aisle as the entrance", () => {
        const map = generateWarehouseLayout({...DEFAULT_LAYOUT, exitSide: "front"});
        expect(map.nodes.find((n) => n.code === "EXIT")).toMatchObject({x: 20, y: 0});
        expect(map.edges).toContainEqual({from: "A04_F", to: "EXIT", distanceM: 4, bidirectional: true});
    });

    it("supports the smallest layout", () => {
        const map = generateWarehouseLayout({...DEFAULT_LAYOUT, aisles: 1, locationsPerAisle: 1});
        expect(map.nodes).toHaveLength(5);
        expect(map.edges).toHaveLength(4);
    });

    it("supports layouts close to the node limit", () => {
        expect(generateWarehouseLayout({...DEFAULT_LAYOUT, aisles: 12, locationsPerAisle: 81}).nodes).toHaveLength(998);
    });

    it("rejects layouts above the backend node limit", () => {
        expect(() => generateWarehouseLayout({
            ...DEFAULT_LAYOUT,
            aisles: 50,
            locationsPerAisle: 100
        })).toThrow("1000 nodes");
    });

    it.each([
        {aisles: 0}, {aisles: 1.5}, {locationsPerAisle: 101},
        {aisleSpacing: 0}, {locationSpacing: 1.001}, {aisleSpacing: Infinity},
    ])("rejects invalid parameters %j", (override) => {
        expect(() => generateWarehouseLayout({...DEFAULT_LAYOUT, ...override})).toThrow();
    });
});
