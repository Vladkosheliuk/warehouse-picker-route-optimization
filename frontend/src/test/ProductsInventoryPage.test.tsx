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

import ProductsInventoryPage from "../pages/ProductsInventoryPage";
import {getWarehouses} from "../api/warehouses";
import {getWarehouseMap} from "../api/warehouseMaps";

import {
    addInventory,
    getInventory,
    importInventory,
    updateInventory,
} from "../api/inventory";

import type {InventoryItem} from "../types/inventory";

vi.mock("../api/warehouses", () => ({
    getWarehouses: vi.fn(),
}));

vi.mock("../api/warehouseMaps", () => ({
    getWarehouseMap: vi.fn(),
}));

vi.mock("../api/inventory", () => ({
    getInventory: vi.fn(),
    addInventory: vi.fn(),
    importInventory: vi.fn(),
    updateInventory: vi.fn(),
}));

const credentials = {
    username: "test",
};

const chair: InventoryItem = {
    locationId: 8,
    productId: 11,
    sku: "TEST-CHAIR-001",
    name: "Office Chair",
    weightKg: 12.5,
    nodeId: 7,
    locationCode: "S1",
    quantity: 50,
};

const lamp: InventoryItem = {
    locationId: 9,
    productId: 12,
    sku: "TEST-LAMP",
    name: "Desk Lamp",
    weightKg: 1.2,
    nodeId: 8,
    locationCode: "S2",
    quantity: 20,
};

async function openPage() {
    render(
        <ProductsInventoryPage credentials={credentials}/>
    );

    await screen.findByRole("button", {
        name: /add product/i,
    });

    await waitFor(() => {
        expect(
            screen.getByRole("button", {
                name: /refresh inventory/i,
            })
        ).toBeEnabled();
    });
}

function fillForm() {
    fireEvent.click(
        screen.getByRole("button", {
            name: /add product/i,
        })
    );

    fireEvent.change(screen.getByLabelText("SKU"), {
        target: {value: lamp.sku},
    });

    fireEvent.change(screen.getByLabelText("Product name"), {
        target: {value: lamp.name},
    });

    fireEvent.change(
        screen.getByLabelText("Weight per unit (kg)"),
        {
            target: {value: "1.2"},
        }
    );

    fireEvent.change(screen.getByLabelText("Quantity"), {
        target: {value: "20"},
    });

    fireEvent.change(screen.getByLabelText("Storage location"), {
        target: {value: "S2"},
    });
}

function openEditForm(item: InventoryItem) {
    fireEvent.click(
        screen.getByRole("button", {
            name: `Edit ${item.sku} at ${item.locationCode}`,
        })
    );
}

beforeEach(() => {
    vi.resetAllMocks();

    vi.mocked(getWarehouses).mockResolvedValue([
        {
            id: 1,
            name: "Demo Warehouse",
            description: null,
        },
        {
            id: 2,
            name: "Second Warehouse",
            description: null,
        },
    ]);

    vi.mocked(getWarehouseMap).mockResolvedValue({
        nodes: [
            {
                code: "S1",
                type: "STORAGE",
                x: 0,
                y: 30,
            },
            {
                code: "S2",
                type: "STORAGE",
                x: 20,
                y: 30,
            },
            {
                code: "EXIT",
                type: "EXIT",
                x: 20,
                y: 0,
            },
        ],
        edges: [],
    });

    vi.mocked(getInventory).mockResolvedValue([chair]);
});

describe("ProductsInventoryPage", () => {
    it("displays the stored inventory", async () => {
        await openPage();

        expect(
            await screen.findByText("Office Chair")
        ).toBeInTheDocument();

        expect(getInventory).toHaveBeenCalledWith(
            1,
            credentials
        );

        expect(
            screen.getByText("12.5 kg")
        ).toBeInTheDocument();
    });

    it("filters products by SKU", async () => {
        vi.mocked(getInventory).mockResolvedValue([
            chair,
            lamp,
        ]);

        await openPage();

        fireEvent.change(
            screen.getByLabelText("Search inventory"),
            {
                target: {value: "test-lamp"},
            }
        );

        expect(
            screen.getByText("Desk Lamp")
        ).toBeInTheDocument();

        expect(
            screen.queryByText("Office Chair")
        ).not.toBeInTheDocument();
    });

    it("offers only storage nodes and creates an inventory position", async () => {
        vi.mocked(addInventory).mockResolvedValue(lamp);

        await openPage();
        fillForm();

        const locationSelect =
            screen.getByLabelText("Storage location");

        expect(
            within(locationSelect).queryByRole("option", {
                name: "EXIT",
            })
        ).not.toBeInTheDocument();

        vi.mocked(getInventory).mockResolvedValue([
            chair,
            lamp,
        ]);

        fireEvent.click(
            screen.getByRole("button", {
                name: "Save product",
            })
        );

        await waitFor(() => {
            expect(addInventory).toHaveBeenCalledWith(
                1,
                {
                    sku: lamp.sku,
                    name: lamp.name,
                    weightKg: 1.2,
                    locationCode: "S2",
                    quantity: 20,
                },
                credentials
            );
        });

        expect(
            await screen.findByText("Desk Lamp added to S2.")
        ).toBeInTheDocument();

        expect(
            await screen.findByText("Desk Lamp")
        ).toBeInTheDocument();
    });

    it("shows custom validation for empty and invalid product inputs", async () => {
        await openPage();
        fireEvent.click(screen.getByRole("button", { name: /add product/i }));
        const save = screen.getByRole("button", { name: "Save product" });
        await waitFor(() => expect(save).toBeEnabled());

        fireEvent.click(save);
        expect(screen.getByText("SKU must contain 1–50 characters.")).toBeInTheDocument();

        fireEvent.change(screen.getByLabelText("SKU"), { target: { value: "TEST-SKU" } });
        fireEvent.click(save);
        expect(screen.getByText("Product name must contain 1–200 characters.")).toBeInTheDocument();

        fireEvent.change(screen.getByLabelText("Product name"), { target: { value: "Test product" } });
        fireEvent.change(screen.getByLabelText("Weight per unit (kg)"), { target: { value: "0" } });
        fireEvent.click(save);
        expect(screen.getByText("Enter a positive weight with up to 7 integer and 3 decimal digits.")).toBeInTheDocument();

        fireEvent.change(screen.getByLabelText("Weight per unit (kg)"), { target: { value: "1.5" } });
        fireEvent.click(save);
        expect(screen.getByText("Quantity must be a whole number between 0 and 2147483647.")).toBeInTheDocument();

        expect(addInventory).not.toHaveBeenCalled();
    });

    it("blocks adding products without storage locations", async () => {
        vi.mocked(getWarehouseMap).mockResolvedValue({
            nodes: [],
            edges: [],
        });

        await openPage();

        expect(
            screen.getByRole("button", {
                name: /add product/i,
            })
        ).toBeDisabled();

        expect(
            screen.getByText(/no storage locations/i)
        ).toBeInTheDocument();
    });

    it("loads inventory for the selected warehouse", async () => {
        await openPage();

        vi.mocked(getInventory).mockResolvedValue([lamp]);

        fireEvent.change(screen.getByLabelText("Warehouse"), {
            target: {value: "2"},
        });

        expect(
            await screen.findByText("Desk Lamp")
        ).toBeInTheDocument();

        expect(
            screen.queryByText("Office Chair")
        ).not.toBeInTheDocument();

        expect(getInventory).toHaveBeenCalledWith(
            2,
            credentials
        );
    });

    it("requires a refresh after a failed submission", async () => {
        vi.mocked(addInventory).mockRejectedValue(
            new Error("SKU conflict")
        );

        await openPage();
        fillForm();

        fireEvent.click(
            screen.getByRole("button", {
                name: "Save product",
            })
        );

        expect(
            await screen.findByRole("alert")
        ).toHaveTextContent("SKU conflict");

        expect(
            screen.getByRole("button", {
                name: "Save product",
            })
        ).toBeDisabled();

        fireEvent.click(
            screen.getByRole("button", {
                name: "Refresh inventory",
            })
        );

        await waitFor(() => {
            expect(
                screen.getByRole("button", {
                    name: "Save product",
                })
            ).toBeEnabled();
        });
    });

    it("blocks saving when inventory cannot load", async () => {
        vi.mocked(getInventory).mockRejectedValue(
            new Error("Network error")
        );

        await openPage();

        expect(
            screen.getByRole("alert")
        ).toHaveTextContent("Network error");

        expect(
            screen.getByRole("button", {
                name: /add product/i,
            })
        ).toBeDisabled();
    });

    it("previews a CSV before importing and refreshes inventory after confirmation", async () => {
        await openPage();

        fireEvent.click(
            screen.getByRole("button", {
                name: "Import products",
            })
        );

        const csv = [
            "sku,name,weight_kg,quantity,location_code",
            "TEST-LAMP,Desk Lamp,1.2,20,S2",
        ].join("\n");

        const file = new File(
            [csv],
            "products.csv",
            {type: "text/csv"}
        );

        fireEvent.change(screen.getByLabelText("CSV file"), {
            target: {files: [file]},
        });

        expect(
            await screen.findByText("Import preview")
        ).toBeInTheDocument();

        expect(importInventory).not.toHaveBeenCalled();

        vi.mocked(importInventory).mockResolvedValue([lamp]);

        vi.mocked(getInventory).mockResolvedValue([
            chair,
            lamp,
        ]);

        fireEvent.click(
            screen.getByRole("button", {
                name: "Confirm import",
            })
        );

        await waitFor(() => {
            expect(importInventory).toHaveBeenCalledWith(
                1,
                [
                    {
                        sku: lamp.sku,
                        name: lamp.name,
                        weightKg: 1.2,
                        locationCode: "S2",
                        quantity: 20,
                    },
                ],
                credentials
            );
        });

        expect(
            await screen.findByText(
                "1 inventory positions imported."
            )
        ).toBeInTheDocument();

        expect(
            await screen.findByText("Desk Lamp")
        ).toBeInTheDocument();
    });

    it("blocks importing CSV with an invalid location", async () => {
        await openPage();

        fireEvent.click(
            screen.getByRole("button", {
                name: "Import products",
            })
        );

        const csv = [
            "sku,name,weight_kg,quantity,location_code",
            "TEST-LAMP,Desk Lamp,1.2,20,EXIT",
        ].join("\n");

        const file = new File(
            [csv],
            "products.csv",
            {type: "text/csv"}
        );

        fireEvent.change(screen.getByLabelText("CSV file"), {
            target: {files: [file]},
        });

        expect(
            await screen.findByText(
                /Storage location is not in this warehouse/
            )
        ).toBeInTheDocument();

        expect(
            screen.getByRole("button", {
                name: "Confirm import",
            })
        ).toBeDisabled();

        expect(importInventory).not.toHaveBeenCalled();
    });

    it("updates an existing inventory position", async () => {
        const updated: InventoryItem = {
            ...chair,
            sku: "TEST-CHAIR-002",
            name: "Updated Chair",
            weightKg: 13,
            quantity: 42,
            locationCode: "S2",
            nodeId: 8,
        };

        vi.mocked(updateInventory).mockResolvedValue(updated);

        await openPage();
        openEditForm(chair);

        expect(
            screen.getByRole("heading", {
                name: "Edit product",
            })
        ).toBeInTheDocument();

        expect(
            screen.getByLabelText("SKU")
        ).toHaveValue(chair.sku);

        expect(
            screen.getByLabelText("Product name")
        ).toHaveValue(chair.name);

        expect(
            screen.getByLabelText("Weight per unit (kg)")
        ).toHaveValue(chair.weightKg);

        expect(
            screen.getByLabelText("Quantity")
        ).toHaveValue(chair.quantity);

        expect(
            screen.getByLabelText("Storage location")
        ).toHaveValue(chair.locationCode);

        fireEvent.change(screen.getByLabelText("SKU"), {
            target: {value: updated.sku},
        });

        fireEvent.change(
            screen.getByLabelText("Product name"),
            {
                target: {value: updated.name},
            }
        );

        fireEvent.change(
            screen.getByLabelText("Weight per unit (kg)"),
            {
                target: {value: "13"},
            }
        );

        fireEvent.change(screen.getByLabelText("Quantity"), {
            target: {value: "42"},
        });

        fireEvent.change(
            screen.getByLabelText("Storage location"),
            {
                target: {value: "S2"},
            }
        );

        vi.mocked(getInventory).mockResolvedValue([updated]);

        fireEvent.click(
            screen.getByRole("button", {
                name: "Save product",
            })
        );

        await waitFor(() => {
            expect(updateInventory).toHaveBeenCalledWith(
                1,
                chair.locationId,
                {
                    sku: updated.sku,
                    name: updated.name,
                    weightKg: 13,
                    quantity: 42,
                    locationCode: "S2",
                },
                credentials
            );
        });

        expect(updateInventory).toHaveBeenCalledTimes(1);
        expect(addInventory).not.toHaveBeenCalled();

        expect(
            await screen.findByText("Updated Chair updated.")
        ).toBeInTheDocument();

        expect(
            await screen.findByText("Updated Chair")
        ).toBeInTheDocument();

        expect(
            screen.getByText(updated.sku)
        ).toBeInTheDocument();

        expect(
            screen.getByText("13 kg")
        ).toBeInTheDocument();

        expect(
            screen.queryByText("Office Chair")
        ).not.toBeInTheDocument();

        expect(
            screen.queryByRole("heading", {
                name: "Edit product",
            })
        ).not.toBeInTheDocument();
    });

    it("cancels editing without changing inventory", async () => {
        await openPage();
        openEditForm(chair);

        fireEvent.change(
            screen.getByLabelText("Product name"),
            {
                target: {value: "Changed Chair"},
            }
        );

        fireEvent.click(
            screen.getByRole("button", {
                name: "Cancel",
            })
        );

        expect(
            screen.queryByRole("heading", {
                name: "Edit product",
            })
        ).not.toBeInTheDocument();

        expect(
            screen.getByText("Office Chair")
        ).toBeInTheDocument();

        expect(updateInventory).not.toHaveBeenCalled();
        expect(addInventory).not.toHaveBeenCalled();

        expect(
            screen.getByRole("button", {
                name: /add product/i,
            })
        ).toBeEnabled();
    });

    it("prevents moving a product to an existing storage position", async () => {
        const secondPosition: InventoryItem = {
            ...chair,
            locationId: 10,
            nodeId: 8,
            locationCode: "S2",
            quantity: 15,
        };

        vi.mocked(getInventory).mockResolvedValue([
            chair,
            secondPosition,
        ]);

        await openPage();
        openEditForm(chair);

        fireEvent.change(
            screen.getByLabelText("Storage location"),
            {
                target: {value: "S2"},
            }
        );

        fireEvent.click(
            screen.getByRole("button", {
                name: "Save product",
            })
        );

        expect(
            await screen.findByRole("alert")
        ).toHaveTextContent(
            "Product already exists at this storage location."
        );

        expect(updateInventory).not.toHaveBeenCalled();
        expect(addInventory).not.toHaveBeenCalled();
    });

    it("displays an error when a product belongs to an active task", async () => {
        vi.mocked(updateInventory).mockRejectedValue(
            new Error("Product is used by an open picking task.")
        );

        await openPage();
        openEditForm(chair);

        fireEvent.change(
            screen.getByLabelText("Product name"),
            {
                target: {value: "Updated Chair"},
            }
        );

        fireEvent.click(
            screen.getByRole("button", {
                name: "Save product",
            })
        );

        expect(
            await screen.findByRole("alert")
        ).toHaveTextContent(
            "Product is used by an open picking task."
        );

        expect(
            screen.getByRole("button", {
                name: "Save product",
            })
        ).toBeDisabled();

        expect(
            screen.getByText("Office Chair")
        ).toBeInTheDocument();

        expect(updateInventory).toHaveBeenCalledTimes(1);
        expect(addInventory).not.toHaveBeenCalled();

        fireEvent.click(
            screen.getByRole("button", {
                name: "Refresh inventory",
            })
        );

        await waitFor(() => {
            expect(
                screen.getByRole("button", {
                    name: "Save product",
                })
            ).toBeEnabled();
        });
    });
});
