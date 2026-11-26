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

import WarehousesPage from "../pages/WarehousesPage";

import {
    getWarehouses,
    createWarehouse,
    updateWarehouse,
    deleteWarehouse,
} from "../api/warehouses";

import type { Warehouse } from "../types/warehouse";

if (typeof HTMLDialogElement.prototype.showModal !== "function") {
    Object.defineProperty(
        HTMLDialogElement.prototype,
        "showModal",
        {
            configurable: true,
            writable: true,
            value: function (this: HTMLDialogElement) {
                this.setAttribute("open", "");
            },
        }
    );
}

if (typeof HTMLDialogElement.prototype.close !== "function") {
    Object.defineProperty(
        HTMLDialogElement.prototype,
        "close",
        {
            configurable: true,
            writable: true,
            value: function (this: HTMLDialogElement) {
                this.removeAttribute("open");
            },
        }
    );
}

vi.mock("../api/warehouses", () => ({
    getWarehouses: vi.fn(),
    createWarehouse: vi.fn(),
    updateWarehouse: vi.fn(),
    deleteWarehouse: vi.fn(),
}));

const mockedGetWarehouses = vi.mocked(getWarehouses);
const mockedCreateWarehouse = vi.mocked(createWarehouse);
const mockedUpdateWarehouse = vi.mocked(updateWarehouse);
const mockedDeleteWarehouse = vi.mocked(deleteWarehouse);

const credentials = {
    username: "test_manager",
    password: "TestPassword123!",
};

const warehouses: Warehouse[] = [
    {
        id: 1,
        name: "Main Warehouse",
        description: "Primary distribution center",
    },
    {
        id: 2,
        name: "Central Warehouse",
        description: "Storage facility",
    },
];

async function renderPage() {
    render(
        <WarehousesPage credentials={credentials} />
    );

    await screen.findByText("Main Warehouse");
}

function fillForm(name: string, description = "") {
    fireEvent.change(
        screen.getByLabelText(/warehouse name/i),
        {
            target: { value: name },
        }
    );

    fireEvent.change(
        screen.getByLabelText("Description", {
            exact: true,
        }),
        {
            target: { value: description },
        }
    );
}

function getWarehouseRow(name: string) {
    const row = screen.getByText(name, {
        exact: true,
    }).closest("tr");

    if (!row) {
        throw new Error("Warehouse row not found");
    }

    return within(row);
}

describe("WarehousesPage", () => {

    beforeEach(() => {
        vi.resetAllMocks();
        vi.restoreAllMocks();

        mockedGetWarehouses.mockResolvedValue(warehouses);
        mockedDeleteWarehouse.mockResolvedValue(undefined);
    });

    it("displays existing warehouses", async () => {
        await renderPage();

        expect(
            screen.getByText("Central Warehouse")
        ).toBeInTheDocument();

        expect(
            screen.getByText("Showing 2 of 2 warehouses")
        ).toBeInTheDocument();

        expect(mockedGetWarehouses).toHaveBeenCalledWith(
            credentials
        );
    });

    it("requires authentication", () => {
        render(<WarehousesPage credentials={null} />);

        expect(
            screen.getByText("Authentication required")
        ).toBeInTheDocument();

        expect(mockedGetWarehouses).not.toHaveBeenCalled();
    });

    it("rejects an empty warehouse name", async () => {
        await renderPage();

        fireEvent.click(
            screen.getByRole("button", {
                name: "Create warehouse",
            })
        );

        expect(
            screen.getByText("Warehouse name is required.")
        ).toBeInTheDocument();

        expect(mockedCreateWarehouse).not.toHaveBeenCalled();
    });

    it("rejects a whitespace-only warehouse name", async () => {
        await renderPage();

        fillForm("   ");

        fireEvent.click(
            screen.getByRole("button", {
                name: "Create warehouse",
            })
        );

        expect(
            screen.getByText("Warehouse name is required.")
        ).toBeInTheDocument();

        expect(mockedCreateWarehouse).not.toHaveBeenCalled();
    });

    it("rejects a warehouse name exceeding 150 characters", async () => {
        await renderPage();

        fillForm("A".repeat(151));

        fireEvent.click(
            screen.getByRole("button", {
                name: "Create warehouse",
            })
        );

        expect(
            screen.getByText(
                "Warehouse name must not exceed 150 characters."
            )
        ).toBeInTheDocument();

        expect(mockedCreateWarehouse).not.toHaveBeenCalled();
    });

    it("rejects a description exceeding 1000 characters", async () => {
        await renderPage();

        fillForm("Test Warehouse", "A".repeat(1001));

        fireEvent.click(
            screen.getByRole("button", {
                name: "Create warehouse",
            })
        );

        expect(
            screen.getByText(
                "Description must not exceed 1000 characters."
            )
        ).toBeInTheDocument();

        expect(mockedCreateWarehouse).not.toHaveBeenCalled();
    });

    it("clears validation errors when the name changes", async () => {
        await renderPage();

        fireEvent.click(
            screen.getByRole("button", {
                name: "Create warehouse",
            })
        );

        fillForm("New Warehouse");

        expect(
            screen.queryByText("Warehouse name is required.")
        ).not.toBeInTheDocument();
    });

    it("creates a warehouse with normalized data", async () => {
        mockedCreateWarehouse.mockResolvedValueOnce({
            id: 3,
            name: "New Warehouse",
            description: "New storage facility",
        });

        await renderPage();

        fillForm(
            "  New Warehouse  ",
            "  New storage facility  "
        );

        fireEvent.click(
            screen.getByRole("button", {
                name: "Create warehouse",
            })
        );

        expect(
            await screen.findByText(
                "Warehouse created successfully."
            )
        ).toBeInTheDocument();

        expect(mockedCreateWarehouse).toHaveBeenCalledWith(
            {
                name: "New Warehouse",
                description: "New storage facility",
            },
            credentials
        );

        expect(
            screen.getByText("New Warehouse")
        ).toBeInTheDocument();

        expect(
            screen.getByText("Showing 3 of 3 warehouses")
        ).toBeInTheDocument();

        expect(
            screen.getByLabelText(/warehouse name/i)
        ).toHaveValue("");

        expect(mockedGetWarehouses).toHaveBeenCalledTimes(1);
    });

    it("updates an existing warehouse", async () => {
        mockedUpdateWarehouse.mockResolvedValueOnce({
            id: 1,
            name: "Updated Warehouse",
            description: "Updated description",
        });

        await renderPage();

        fireEvent.click(
            getWarehouseRow("Main Warehouse").getByRole(
                "button",
                { name: "Edit" }
            )
        );

        expect(
            screen.getByLabelText(/warehouse name/i)
        ).toHaveValue("Main Warehouse");

        fillForm(
            "Updated Warehouse",
            "Updated description"
        );

        fireEvent.click(
            screen.getByRole("button", {
                name: "Save changes",
            })
        );

        expect(
            await screen.findByText(
                "Warehouse updated successfully."
            )
        ).toBeInTheDocument();

        expect(mockedUpdateWarehouse).toHaveBeenCalledWith(
            1,
            {
                name: "Updated Warehouse",
                description: "Updated description",
            },
            credentials
        );

        expect(
            screen.getByText("Updated Warehouse")
        ).toBeInTheDocument();

        expect(
            screen.queryByText("Main Warehouse")
        ).not.toBeInTheDocument();

        expect(mockedGetWarehouses).toHaveBeenCalledTimes(1);
    });

    it("cancels warehouse editing", async () => {
        await renderPage();

        fireEvent.click(
            getWarehouseRow("Main Warehouse").getByRole(
                "button",
                { name: "Edit" }
            )
        );

        fireEvent.click(
            screen.getByRole("button", {
                name: "Cancel editing",
            })
        );

        expect(
            screen.getByLabelText(/warehouse name/i)
        ).toHaveValue("");

        expect(
            screen.getByRole("button", {
                name: "Create warehouse",
            })
        ).toBeInTheDocument();

        expect(mockedUpdateWarehouse).not.toHaveBeenCalled();
    });

    it("deletes a warehouse after confirmation", async () => {
        await renderPage();

        fireEvent.click(
            getWarehouseRow("Main Warehouse").getByRole(
                "button",
                { name: "Delete" }
            )
        );

        const dialog = screen.getByRole("dialog");

        expect(dialog).toBeInTheDocument();
        expect(dialog).toHaveTextContent("Main Warehouse");
        expect(dialog).toHaveTextContent("Warehouse #1");
        expect(mockedDeleteWarehouse).not.toHaveBeenCalled();

        fireEvent.click(
            within(dialog).getByRole("button", {
                name: "Delete warehouse",
            })
        );

        expect(
            await screen.findByText("Warehouse deleted successfully.")
        ).toBeInTheDocument();

        expect(mockedDeleteWarehouse).toHaveBeenCalledWith(1, credentials);
        expect(mockedDeleteWarehouse).toHaveBeenCalledTimes(1);
        expect(screen.queryByText("Main Warehouse")).not.toBeInTheDocument();
        expect(screen.getByText("Showing 1 of 1 warehouses")).toBeInTheDocument();
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
        expect(mockedGetWarehouses).toHaveBeenCalledTimes(1);
    });

    it("does not delete a warehouse when confirmation is cancelled", async () => {
        await renderPage();

        fireEvent.click(
            getWarehouseRow("Main Warehouse").getByRole(
                "button",
                { name: "Delete" }
            )
        );

        const dialog = screen.getByRole("dialog");

        fireEvent.click(
            within(dialog).getByRole("button", {
                name: "Cancel",
            })
        );

        expect(mockedDeleteWarehouse).not.toHaveBeenCalled();
        expect(screen.getByText("Main Warehouse")).toBeInTheDocument();
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });

    it("displays a deletion conflict without removing the warehouse", async () => {
        mockedDeleteWarehouse.mockRejectedValueOnce(
            new Error(
                "Warehouse cannot be deleted because related records exist."
            )
        );

        await renderPage();

        fireEvent.click(
            getWarehouseRow("Main Warehouse").getByRole(
                "button",
                { name: "Delete" }
            )
        );

        const dialog = screen.getByRole("dialog");

        fireEvent.click(
            within(dialog).getByRole("button", {
                name: "Delete warehouse",
            })
        );

        expect(
            await screen.findByText(
                "Warehouse cannot be deleted because related records exist."
            )
        ).toBeInTheDocument();

        expect(screen.getByText("Main Warehouse")).toBeInTheDocument();
        expect(mockedDeleteWarehouse).toHaveBeenCalledWith(1, credentials);
        expect(mockedDeleteWarehouse).toHaveBeenCalledTimes(1);
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });

    it("does not delete a warehouse before confirmation", async () => {
        await renderPage();

        fireEvent.click(
            getWarehouseRow("Main Warehouse").getByRole(
                "button",
                { name: "Delete" }
            )
        );

        const dialog = screen.getByRole("dialog");
        expect(dialog).toBeInTheDocument();
        expect(within(dialog).getByRole("button", { name: "Cancel" })).toHaveFocus();
        expect(mockedDeleteWarehouse).not.toHaveBeenCalled();
    });

    it("closes the deletion dialog on a cancel event", async () => {
        await renderPage();

        fireEvent.click(
            getWarehouseRow("Main Warehouse").getByRole(
                "button",
                { name: "Delete" }
            )
        );

        fireEvent(
            screen.getByRole("dialog"),
            new Event("cancel", {
                bubbles: false,
                cancelable: true,
            })
        );

        expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
        expect(mockedDeleteWarehouse).not.toHaveBeenCalled();
        expect(screen.getByText("Main Warehouse")).toBeInTheDocument();
    });

    it.each(["central", "STORAGE FACILITY", "2"])(
        "filters warehouses using the search term %s",
        async (search) => {
            await renderPage();

            fireEvent.change(
                screen.getByLabelText("Search warehouses"),
                {
                    target: { value: search },
                }
            );

            expect(
                screen.getByText("Central Warehouse")
            ).toBeInTheDocument();

            expect(
                screen.queryByText("Main Warehouse")
            ).not.toBeInTheDocument();

            expect(
                screen.getByText("Showing 1 of 2 warehouses")
            ).toBeInTheDocument();
        }
    );

    it("displays an empty search result", async () => {
        await renderPage();

        fireEvent.change(
            screen.getByLabelText("Search warehouses"),
            {
                target: { value: "Unknown Warehouse" },
            }
        );

        expect(
            screen.getByText("No warehouses match your search.")
        ).toBeInTheDocument();
    });

    it("sorts warehouses by name", async () => {
        await renderPage();

        fireEvent.change(
            screen.getByLabelText("Sort by"),
            {
                target: { value: "name-asc" },
            }
        );

        let rows = screen.getAllByRole("row");

        expect(rows[1]).toHaveTextContent("Central Warehouse");
        expect(rows[2]).toHaveTextContent("Main Warehouse");

        fireEvent.change(
            screen.getByLabelText("Sort by"),
            {
                target: { value: "name-desc" },
            }
        );

        rows = screen.getAllByRole("row");

        expect(rows[1]).toHaveTextContent("Main Warehouse");
        expect(rows[2]).toHaveTextContent("Central Warehouse");
    });

    it("displays an empty warehouse list", async () => {
        mockedGetWarehouses.mockResolvedValueOnce([]);

        render(
            <WarehousesPage credentials={credentials} />
        );

        expect(
            await screen.findByText(
                "No warehouses have been created yet."
            )
        ).toBeInTheDocument();
    });

    it("handles loading errors and retries", async () => {
        mockedGetWarehouses.mockRejectedValueOnce(
            new Error("Server unavailable")
        );

        render(
            <WarehousesPage credentials={credentials} />
        );

        expect(
            await screen.findByText("Server unavailable")
        ).toBeInTheDocument();

        expect(
            screen.getByRole("button", {
                name: "Create warehouse",
            })
        ).toBeDisabled();

        fireEvent.click(
            screen.getByRole("button", {
                name: "Try again",
            })
        );

        expect(
            await screen.findByText("Main Warehouse")
        ).toBeInTheDocument();

        expect(mockedGetWarehouses).toHaveBeenCalledTimes(2);
    });

    it("refreshes the warehouse list", async () => {
        await renderPage();

        mockedGetWarehouses.mockResolvedValueOnce([
            ...warehouses,
            {
                id: 3,
                name: "Additional Warehouse",
                description: null,
            },
        ]);

        fireEvent.click(
            screen.getByRole("button", {
                name: "Refresh",
            })
        );

        expect(
            await screen.findByText("Additional Warehouse")
        ).toBeInTheDocument();

        expect(mockedGetWarehouses).toHaveBeenCalledTimes(2);
    });

    it("disables form submission while saving", async () => {
        mockedCreateWarehouse.mockReturnValueOnce(
            new Promise(() => {})
        );

        await renderPage();

        fillForm("New Warehouse");

        fireEvent.click(
            screen.getByRole("button", {
                name: "Create warehouse",
            })
        );

        expect(
            screen.getByRole("button", {
                name: "Saving...",
            })
        ).toBeDisabled();

        expect(
            screen.getByLabelText(/warehouse name/i)
        ).toBeDisabled();

        expect(mockedCreateWarehouse).toHaveBeenCalledTimes(1);
    });

    it("preserves form data when saving fails", async () => {
        mockedCreateWarehouse.mockRejectedValueOnce(
            new Error("Unable to save warehouse")
        );

        await renderPage();

        fillForm("New Warehouse", "Test description");

        fireEvent.click(
            screen.getByRole("button", {
                name: "Create warehouse",
            })
        );

        await waitFor(() => {
            expect(
                screen.getByText("Unable to save warehouse")
            ).toBeInTheDocument();
        });

        expect(
            screen.getByLabelText(/warehouse name/i)
        ).toHaveValue("New Warehouse");

        expect(
            screen.getByLabelText("Description", {
                exact: true,
            })
        ).toHaveValue("Test description");

        expect(
            screen.getByRole("button", {
                name: "Create warehouse",
            })
        ).toBeEnabled();
    });

    it("rejects warehouse names containing only symbols", async () => {
        await renderPage();

        fillForm("@#$%^&");

        fireEvent.click(
            screen.getByRole("button", {
                name: "Create warehouse",
            })
        );

        expect(
            screen.getByText(
                "Warehouse name must contain at least one letter or digit."
            )
        ).toBeInTheDocument();

        expect(mockedCreateWarehouse).not.toHaveBeenCalled();
    });

    it("accepts international warehouse names", async () => {
        mockedCreateWarehouse.mockResolvedValueOnce({
            id: 3,
            name: "Vilniaus sandėlis №5",
            description: "",
        });

        await renderPage();

        fillForm("Vilniaus sandėlis №5");

        fireEvent.click(
            screen.getByRole("button", {
                name: "Create warehouse",
            })
        );

        expect(
            await screen.findByText("Vilniaus sandėlis №5")
        ).toBeInTheDocument();

        expect(mockedCreateWarehouse).toHaveBeenCalledTimes(1);
    });
});
