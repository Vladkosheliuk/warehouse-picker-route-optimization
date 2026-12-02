import { apiRequest } from "./client";
import type { Credentials } from "./client";
import type { PickingTask } from "./pickingTasks";
import type { PickingMap } from "./pickingMap";
import type { RouteComparison } from "../types/route";

export interface SavedPickingRoute {
    routeId: number;
    step: number;
    comparison: RouteComparison;
    map: PickingMap;
}

export interface PickingRouteState {
    task: PickingTask;
    route: SavedPickingRoute | null;
}

export interface PickingConfirmation {
    task: PickingTask;
    step: number;
}

export function restorePickingRoute(taskId: number, credentials: Credentials) {
    return apiRequest<PickingRouteState>(`/tasks/${taskId}/route`, credentials);
}

export function buildPickingRoute(
    taskId: number,
    restartAtEntrance: boolean,
    credentials: Credentials
) {
    return apiRequest<PickingRouteState>(`/tasks/${taskId}/route`, credentials, {
        method: "POST",
        body: JSON.stringify({ restartAtEntrance }),
    });
}

export function confirmPickingStop(
    taskId: number,
    routeId: number,
    stopOrder: number,
    credentials: Credentials
) {
    return apiRequest<PickingConfirmation>(`/tasks/${taskId}/route/confirm`, credentials, {
        method: "POST",
        body: JSON.stringify({ routeId, stopOrder }),
    });
}
