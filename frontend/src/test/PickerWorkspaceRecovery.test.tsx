import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import PickerWorkspace from "../pages/PickerWorkspace";
import { listMyTasks } from "../api/pickingTasks";
import type { PickingTask } from "../api/pickingTasks";
import { restorePickingRoute, confirmPickingStop } from "../api/pickingRouteSession";
import type { SavedPickingRoute } from "../api/pickingRouteSession";

vi.mock("../api/pickingTasks", () => ({
    listMyTasks: vi.fn(),
    startPickingTask: vi.fn(),
    completePickingTask: vi.fn(),
}));

vi.mock("../api/pickingRouteSession", () => ({
    restorePickingRoute: vi.fn(),
    buildPickingRoute: vi.fn(),
    confirmPickingStop: vi.fn(),
}));

vi.mock("../components/PickingRouteMap", () => ({
    default: ({ step }: { step: number }) => <div>Map step {step}</div>,
    validatePickingMap: vi.fn(),
}));

const credentials = { username: "picker", password: "test" };

function task(collected: number): PickingTask {
    return {
        id: 11,
        warehouseId: 1,
        warehouseName: "Test Warehouse",
        assignedPickerId: 7,
        assignedPickerUsername: "picker",
        status: "IN_PROGRESS",
        createdAt: null,
        startedAt: null,
        completedAt: null,
        items: [{
            id: 3,
            productId: 2,
            sku: "SKU-2",
            productName: "Lamp",
            requiredQuantity: 5,
            collectedQuantity: collected,
        }],
    };
}

function saved(step: number): SavedPickingRoute {
    return {
        routeId: 9,
        step,
        comparison: {
            taskId: 11,
            warehouseId: 1,
            recommendedAlgorithm: "OPTIMIZED",
            sShape: null,
            optimized: {
                stops: [
                    { nodeId: 2, productId: 2, quantity: 2, distanceFromPreviousM: 8, carriedWeightAfterKg: 2 },
                    { nodeId: 2, productId: 2, quantity: 3, distanceFromPreviousM: 0, carriedWeightAfterKg: 5 },
                    { nodeId: 3, productId: null, quantity: 0, distanceFromPreviousM: 12, carriedWeightAfterKg: 5 },
                ],
                totalDistanceM: 20,
                loadDistanceKgM: 60,
                fullPathNodeIds: [1, 2, 3],
            },
        },
        map: {
            taskId: 11,
            warehouseId: 1,
            nodes: [
                { id: 1, code: "START", type: "ENTRANCE", x: 0, y: 0 },
                { id: 2, code: "A01", type: "STORAGE", x: 1, y: 0 },
                { id: 3, code: "EXIT", type: "EXIT", x: 2, y: 0 },
            ],
            edges: [
                { fromNodeId: 1, toNodeId: 2, distanceM: 8, bidirectional: true },
                { fromNodeId: 2, toNodeId: 3, distanceM: 12, bidirectional: true },
            ],
        },
    };
}

describe("PickerWorkspace recovery", () => {
    beforeEach(() => {
        vi.resetAllMocks();
    });

    it("restores the server's step even when the task list was stale", async () => {
        vi.mocked(listMyTasks).mockResolvedValue([task(0)]);
        vi.mocked(restorePickingRoute).mockResolvedValue({ task: task(2), route: saved(1) });

        render(<PickerWorkspace credentials={credentials} />);

        expect(await screen.findByText("Map step 1")).toBeTruthy();
        expect(screen.getByText("2 / 5 units")).toBeTruthy();
        expect(screen.getByRole("button", { name: "Confirm collection" })).toBeEnabled();
        expect(screen.queryByRole("button", { name: "Build picking route" })).toBeNull();
    });

    it("sends the saved route and expected stop instead of a client-supplied quantity", async () => {
        vi.mocked(listMyTasks).mockResolvedValue([task(2)]);
        vi.mocked(restorePickingRoute).mockResolvedValue({ task: task(2), route: saved(1) });
        vi.mocked(confirmPickingStop).mockResolvedValue({ task: task(5), step: 2 });

        render(<PickerWorkspace credentials={credentials} />);
        fireEvent.click(await screen.findByRole("button", { name: "Confirm collection" }));

        await waitFor(() => expect(confirmPickingStop).toHaveBeenCalledWith(11, 9, 2, credentials));
        expect(await screen.findByText("Map step 2")).toBeTruthy();
        expect(screen.getByRole("button", { name: "Complete task" })).toBeEnabled();
    });

    it("blocks collection after an ambiguous failure and restores from server on refresh", async () => {
        vi.mocked(listMyTasks).mockResolvedValue([task(2)]);
        vi.mocked(restorePickingRoute)
            .mockResolvedValueOnce({ task: task(2), route: saved(1) })
            .mockResolvedValueOnce({ task: task(5), route: saved(2) });
        vi.mocked(confirmPickingStop).mockRejectedValue(new Error("Connection lost"));

        render(<PickerWorkspace credentials={credentials} />);
        fireEvent.click(await screen.findByRole("button", { name: "Confirm collection" }));

        expect(await screen.findByRole("alert")).toHaveTextContent("Connection lost");
        expect(screen.queryByRole("button", { name: "Confirm collection" })).toBeNull();
        fireEvent.click(screen.getByRole("button", { name: "Refresh" }));
        expect(await screen.findByText("Map step 2")).toBeTruthy();
        expect(confirmPickingStop).toHaveBeenCalledTimes(1);
    });
});
