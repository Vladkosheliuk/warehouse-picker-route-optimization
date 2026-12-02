import { apiRequest } from "./client";
import type { Credentials } from "./client";

export interface PickingMapNode {
    id: number;
    code: string;
    type: "ENTRANCE" | "EXIT" | "STORAGE" | "INTERSECTION";
    x: number;
    y: number;
}

export interface PickingMapEdge {
    fromNodeId: number;
    toNodeId: number;
    distanceM: number;
    bidirectional: boolean;
}

export interface PickingMap {
    taskId: number;
    warehouseId: number;
    nodes: PickingMapNode[];
    edges: PickingMapEdge[];
}

export function getPickingMap(
    taskId: number,
    credentials: Credentials
): Promise<PickingMap> {
    return apiRequest<PickingMap>(
        `/tasks/${taskId}/map`,
        credentials
    );
}