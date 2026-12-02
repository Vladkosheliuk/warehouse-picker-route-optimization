import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import PickerDashboard from "../pages/PickerDashboard";
import { listMyTasks } from "../api/pickingTasks";
import type { PickingTask } from "../api/pickingTasks";
import type { Credentials } from "../api/client";

vi.mock("../api/pickingTasks", () => ({
    listMyTasks: vi.fn(),
}));

const credentials: Credentials = {
    username: "picker_test",
    password: "test-password",
};

const mockListMyTasks = vi.mocked(listMyTasks);

function createTask(overrides: Partial<PickingTask> = {}): PickingTask {
    return {
        id: 1,
        warehouseId: 1,
        warehouseName: "Test Warehouse",
        assignedPickerId: 1,
        assignedPickerUsername: "picker_test",
        status: "ASSIGNED",
        createdAt: "2026-11-30T08:00:00Z",
        startedAt: null,
        completedAt: null,
        items: [
            {
                id: 1,
                productId: 1,
                sku: "TEST-001",
                productName: "Test Product",
                requiredQuantity: 10,
                collectedQuantity: 0,
            },
        ],
        ...overrides,
    };
}

function taskWithQuantity(
    id: number,
    status: PickingTask["status"],
    requiredQuantity: number,
    collectedQuantity: number,
    startedAt: string | null = null,
    completedAt: string | null = null
): PickingTask {
    const task = createTask({ id, status, startedAt, completedAt });

    return {
        ...task,
        items: task.items.map((item) => ({
            ...item,
            id,
            requiredQuantity,
            collectedQuantity,
        })),
    };
}

function renderDashboard() {
    const props = {
        username: credentials.username,
        credentials,
        onRoutes: vi.fn(),
        onCompleted: vi.fn(),
        onUnauthorized: vi.fn(),
    };

    return {
        ...render(<PickerDashboard {...props} />),
        props,
    };
}

function expectMetric(label: string, value: string) {
    const statistics = screen.getByRole("region", {
        name: "Picking statistics",
    });
    const card = within(statistics).getByText(label, { exact: true }).closest("article");

    expect(card).not.toBeNull();
    expect(within(card!).getByText(value, { exact: true })).toBeInTheDocument();
}

describe("PickerDashboard", () => {
    beforeEach(() => {
        mockListMyTasks.mockReset();
        mockListMyTasks.mockResolvedValue([]);
    });

    it("displays the workspace and loads tasks using the provided credentials", async () => {
        const { props } = renderDashboard();

        expect(screen.getByRole("heading", { name: "Picker Dashboard" })).toBeInTheDocument();
        expect(screen.getByText(/Welcome back, picker_test/)).toBeInTheDocument();

        await screen.findByText("No active orders assigned to you.");
        expect(mockListMyTasks).toHaveBeenCalledWith(props.credentials);
        expectMetric("Assigned", "0");
        expectMetric("Completed", "0");
    });

    it("updates the displayed username", async () => {
        const { rerender, props } = renderDashboard();
        await screen.findByText("No active orders assigned to you.");

        rerender(<PickerDashboard {...props} username="another_picker" />);

        expect(screen.getByText(/Welcome back, another_picker/)).toBeInTheDocument();
    });

    it("calculates statistics, active progress and recent orders from API data", async () => {
        mockListMyTasks.mockResolvedValue([
            taskWithQuantity(1, "ASSIGNED", 5, 0),
            taskWithQuantity(2, "IN_PROGRESS", 15, 3, "2026-11-30T08:10:00Z"),
            taskWithQuantity(3, "COMPLETED", 12, 12, "2026-11-30T08:00:00Z", "2026-11-30T08:01:00Z"),
            taskWithQuantity(4, "COMPLETED", 8, 8, "2026-11-30T08:02:00Z", "2026-11-30T08:05:00Z"),
            taskWithQuantity(5, "CANCELLED", 99, 0),
        ]);

        renderDashboard();

        const progress = await screen.findByRole("progressbar", {
            name: "Active order collection progress",
        });

        expectMetric("Assigned", "1");
        expectMetric("In progress", "1");
        expectMetric("Completed", "2");
        expectMetric("Remaining units", "17");
        expectMetric("Collected units", "20");
        expectMetric("Average task duration", "2m 0s");

        expect(progress).toHaveAttribute("aria-valuenow", "15");
        expect(screen.getByText("3 / 20 units")).toBeInTheDocument();

        const table = screen.getByRole("table");
        const rows = within(table).getAllByRole("row");

        expect(rows).toHaveLength(5);
        expect(within(rows[1]!).getByText("#2")).toBeInTheDocument();
        expect(within(table).queryByText("#5")).not.toBeInTheDocument();
    });

    it("opens the picking workspace and completed order history", async () => {
        const { props } = renderDashboard();
        await screen.findByText("No active orders assigned to you.");

        fireEvent.click(screen.getByRole("button", { name: /view my orders/i }));
        fireEvent.click(screen.getByRole("button", { name: /view order history/i }));

        expect(props.onRoutes).toHaveBeenCalledTimes(1);
        expect(props.onCompleted).toHaveBeenCalledTimes(1);
    });

    it("refreshes statistics when requested", async () => {
        mockListMyTasks.mockResolvedValueOnce([]).mockResolvedValueOnce([
            taskWithQuantity(1, "ASSIGNED", 5, 0),
        ]);

        renderDashboard();
        await screen.findByText("No active orders assigned to you.");

        fireEvent.click(screen.getByRole("button", { name: "Refresh" }));

        await screen.findByRole("progressbar");
        expect(mockListMyTasks).toHaveBeenCalledTimes(2);
        expectMetric("Assigned", "1");
        expectMetric("Remaining units", "5");
    });

    it("displays an API error instead of misleading zero statistics", async () => {
        mockListMyTasks.mockRejectedValueOnce(new Error("Network error"));
        renderDashboard();

        expect(await screen.findByRole("alert")).toHaveTextContent("Network error");
        expectMetric("Assigned", "—");
        expectMetric("Completed", "—");
    });

    it("calls the unauthorized callback on an authentication error", async () => {
        mockListMyTasks.mockRejectedValueOnce(new Error("Invalid username or password"));
        const { props } = renderDashboard();

        await waitFor(() => {
            expect(props.onUnauthorized).toHaveBeenCalledTimes(1);
        });
    });
});
