import {
    fireEvent,
    render,
    screen,
    waitFor,
    within,
} from "@testing-library/react";

import {
    beforeEach,
    describe,
    expect,
    it,
    vi,
} from "vitest";

import ManagerDashboard from "../pages/ManagerDashboard";

import { getWarehouses } from "../api/warehouses";
import { getUsers } from "../api/users";
import { listTasks } from "../api/pickingTasks";

import type {
    PickingTask,
    PickingTaskStatus,
} from "../api/pickingTasks";

vi.mock("../api/warehouses", () => ({
    getWarehouses: vi.fn(),
}));

vi.mock("../api/users", () => ({
    getUsers: vi.fn(),
}));

vi.mock("../api/pickingTasks", () => ({
    listTasks: vi.fn(),
}));

const mockedGetWarehouses = vi.mocked(getWarehouses);
const mockedGetUsers = vi.mocked(getUsers);
const mockedListTasks = vi.mocked(listTasks);

const credentials = {
    username: "test_manager",
    password: "TestPassword123!",
};

function createTask(
    id: number,
    status: PickingTaskStatus
): PickingTask {
    return {
        id,
        warehouseId: 1,
        warehouseName: "Test Warehouse",
        assignedPickerId: null,
        assignedPickerUsername: null,
        status,
        createdAt: null,
        startedAt: null,
        completedAt: null,
        items: [],
    };
}

function renderDashboard() {
    const props = {
        username: "test_manager",
        credentials,
        onWarehouses: vi.fn(),
        onUsers: vi.fn(),
        onRoutes: vi.fn(),
        onMaps: vi.fn(),
        onTasks: vi.fn(),
    };

    render(<ManagerDashboard {...props} />);

    return props;
}

function expectStat(label: string, value: number) {
    const card = screen.getByText(label).closest("article");

    expect(card).not.toBeNull();

    expect(
        within(card as HTMLElement).getByText(String(value), {
            exact: true,
        })
    ).toBeInTheDocument();
}

function expectStatus(label: string, value: number) {
    const item = screen.getByText(label, {
        exact: true,
    }).parentElement;

    expect(item).not.toBeNull();

    expect(
        within(item as HTMLElement).getByText(String(value), {
            exact: true,
        })
    ).toBeInTheDocument();
}

describe("ManagerDashboard", () => {

    beforeEach(() => {
        vi.resetAllMocks();

        mockedGetWarehouses.mockResolvedValue([]);
        mockedGetUsers.mockResolvedValue([]);
        mockedListTasks.mockResolvedValue([]);
    });

    it("displays the manager workspace", async () => {
        renderDashboard();

        expect(
            screen.getByRole("heading", {
                name: "Manager Dashboard",
            })
        ).toBeInTheDocument();

        expect(
            screen.getByText("Warehouse Management")
        ).toBeInTheDocument();

        expect(
            screen.getByText("User Management")
        ).toBeInTheDocument();

        expect(
            await screen.findByText("Total warehouses")
        ).toBeInTheDocument();
    });

    it.each([
        ["Manage warehouses", "onWarehouses"],
        ["Manage employees", "onUsers"],
        ["Open route planner", "onRoutes"],
        ["Open warehouse maps", "onMaps"],
        ["Manage picking tasks", "onTasks"],
        ["View all tasks", "onTasks"],
    ] as const)(
        "opens the correct module using %s",
        async (buttonName, callback) => {

            const props = renderDashboard();

            await screen.findByText("Total warehouses");

            fireEvent.click(
                screen.getByRole("button", {
                    name: new RegExp(buttonName, "i"),
                })
            );

            expect(props[callback]).toHaveBeenCalledOnce();
        }
    );

    it("calculates statistics from backend data", async () => {
        mockedGetWarehouses.mockResolvedValueOnce([
            {
                id: 1,
                name: "Main Warehouse",
                description: null,
            },
            {
                id: 2,
                name: "Second Warehouse",
                description: null,
            },
        ]);

        mockedGetUsers.mockResolvedValueOnce([
            {
                id: 1,
                username: "manager",
                fullName: "Test Manager",
                role: "MANAGER",
                active: true,
            },
            {
                id: 2,
                username: "picker_one",
                fullName: "First Picker",
                role: "PICKER",
                active: true,
            },
            {
                id: 3,
                username: "picker_two",
                fullName: "Second Picker",
                role: "PICKER",
                active: false,
            },
            {
                id: 4,
                username: "picker_three",
                fullName: "Third Picker",
                role: "PICKER",
                active: true,
            },
        ]);

        mockedListTasks.mockResolvedValueOnce([
            createTask(1, "NEW"),
            createTask(2, "NEW"),
            createTask(3, "ASSIGNED"),
            createTask(4, "IN_PROGRESS"),
            createTask(5, "COMPLETED"),
            createTask(6, "CANCELLED"),
        ]);

        renderDashboard();

        await screen.findByText("Total warehouses");

        expectStat("Total warehouses", 2);
        expectStat("Active pickers", 2);
        expectStat("Active tasks", 4);
        expectStat("Completed tasks", 1);

        expectStatus("New", 2);
        expectStatus("Assigned", 1);
        expectStatus("In progress", 1);
        expectStatus("Completed", 1);
        expectStatus("Cancelled", 1);

        expect(
            screen.getByText("Total picking tasks: 6")
        ).toBeInTheDocument();

        expect(mockedGetWarehouses).toHaveBeenCalledWith(
            credentials
        );

        expect(mockedGetUsers).toHaveBeenCalledWith(
            credentials
        );

        expect(mockedListTasks).toHaveBeenCalledWith(
            credentials
        );
    });

    it("displays zero statistics when no data exists", async () => {
        renderDashboard();

        await screen.findByText("Total warehouses");

        expectStat("Total warehouses", 0);
        expectStat("Active pickers", 0);
        expectStat("Active tasks", 0);
        expectStat("Completed tasks", 0);

        expect(
            screen.getByText(
                "No picking tasks have been created yet."
            )
        ).toBeInTheDocument();
    });

    it("displays a loading state while requests are pending", () => {
        mockedGetWarehouses.mockReturnValueOnce(
            new Promise(() => {})
        );

        renderDashboard();

        expect(
            screen.getByText("Loading dashboard statistics...")
        ).toBeInTheDocument();

        expect(
            screen.getByRole("button", {
                name: "Refreshing...",
            })
        ).toBeDisabled();

        expect(
            screen.queryByText("Total warehouses")
        ).not.toBeInTheDocument();
    });

    it("handles backend errors and allows retrying", async () => {
        mockedGetWarehouses.mockRejectedValueOnce(
            new Error("Server unavailable")
        );

        renderDashboard();

        expect(
            await screen.findByRole("alert")
        ).toHaveTextContent("Server unavailable");

        expect(
            screen.getByText("Unable to load statistics")
        ).toBeInTheDocument();

        expect(
            screen.queryByText("Total warehouses")
        ).not.toBeInTheDocument();

        fireEvent.click(
            screen.getByRole("button", {
                name: "Try again",
            })
        );

        await screen.findByText("Total warehouses");

        expect(
            screen.queryByRole("alert")
        ).not.toBeInTheDocument();

        expect(mockedGetWarehouses).toHaveBeenCalledTimes(2);
        expect(mockedGetUsers).toHaveBeenCalledTimes(2);
        expect(mockedListTasks).toHaveBeenCalledTimes(2);
    });

    it("refreshes dashboard statistics", async () => {
        renderDashboard();

        await screen.findByText("Total warehouses");

        expectStat("Total warehouses", 0);

        mockedGetWarehouses.mockResolvedValueOnce([
            {
                id: 1,
                name: "New Warehouse",
                description: null,
            },
        ]);

        mockedListTasks.mockResolvedValueOnce([
            createTask(1, "COMPLETED"),
        ]);

        fireEvent.click(
            screen.getByRole("button", {
                name: "Refresh data",
            })
        );

        await waitFor(() => {
            expectStat("Total warehouses", 1);
            expectStat("Completed tasks", 1);
        });

        expect(mockedGetWarehouses).toHaveBeenCalledTimes(2);
        expect(mockedGetUsers).toHaveBeenCalledTimes(2);
        expect(mockedListTasks).toHaveBeenCalledTimes(2);
    });
});