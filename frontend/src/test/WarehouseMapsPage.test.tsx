import {fireEvent, render, screen, waitFor, act} from "@testing-library/react";
import {beforeEach, describe, expect, it, vi} from "vitest";
import WarehouseMapsPage from "../pages/WarehouseMapsPage";
import {getWarehouses} from "../api/warehouses";
import {getWarehouseMap, importWarehouseMap} from "../api/warehouseMaps";
import type {Warehouse} from "../types/warehouse";
import type {WarehouseMap} from "../types/warehouseMap";

vi.mock("../api/warehouses", () => ({getWarehouses: vi.fn()}));
vi.mock("../api/warehouseMaps", () => ({
    getWarehouseMap: vi.fn(),
    importWarehouseMap: vi.fn(),
}));

// The interactive viewer has its own component tests.
vi.mock("../components/InteractiveWarehouseMap", () => ({
    default: ({map}: { map: WarehouseMap }) => (
        <div data-testid="map-viewer">{map.nodes.map((node) => node.code).join(", ")}</div>
    ),
}));

const mockedGetWarehouses = vi.mocked(getWarehouses);
const mockedGetMap = vi.mocked(getWarehouseMap);
const mockedImportMap = vi.mocked(importWarehouseMap);

const credentials = {username: "test_manager", password: "TestPassword123!"};
const warehouses: Warehouse[] = [
    {id: 1, name: "Main Warehouse", description: null},
    {id: 2, name: "Second Warehouse", description: null},
];
const emptyMap: WarehouseMap = {nodes: [], edges: []};
const validMap: WarehouseMap = {
    nodes: [
        {code: "ENTRY", type: "ENTRANCE", x: 0, y: 0},
        {code: "S01", type: "STORAGE", x: 10, y: 0},
        {code: "EXIT", type: "EXIT", x: 20, y: 0},
    ],
    edges: [
        {from: "ENTRY", to: "S01", distanceM: 10, bidirectional: false},
        {from: "S01", to: "EXIT", distanceM: 10, bidirectional: false},
    ],
};

function renderPage() {
    return render(<WarehouseMapsPage credentials={credentials}/>);
}

async function openPage() {
    renderPage();
    await screen.findByRole("option", {name: /Main Warehouse/});
    await waitFor(() => expect(screen.getByLabelText("Warehouse")).toBeEnabled());
}

function selectWarehouse(id = "1") {
    fireEvent.change(screen.getByLabelText("Warehouse"), {target: {value: id}});
}

async function openEmptyWarehouse() {
    await openPage();
    selectWarehouse();
    await screen.findByText(/This warehouse has no map yet/);
}

function chooseButton() {
    return screen.getByRole("button", {name: "Choose JSON Map"});
}

function exportButton() {
    return screen.getByRole("button", {name: "Export saved JSON"});
}

function uploadFile(content: string, name = "map.json", size?: number) {
    const file = new File([content], name, {type: "application/json"});
    // jsdom may not implement Blob.text(); provide the selected file contents.
    Object.defineProperty(file, "text", {value: vi.fn().mockResolvedValue(content)});
    if (size !== undefined) Object.defineProperty(file, "size", {value: size});
    fireEvent.change(screen.getByLabelText("Warehouse map JSON file"), {
        target: {files: [file]},
    });
}

async function previewMap() {
    uploadFile(JSON.stringify(validMap));
    await screen.findByRole("heading", {name: "Map preview"});
}

describe("WarehouseMapsPage", () => {
    beforeEach(() => {
        vi.resetAllMocks();
        mockedGetWarehouses.mockResolvedValue(warehouses);
        mockedGetMap.mockResolvedValue(emptyMap);
        mockedImportMap.mockResolvedValue(validMap);
    });

    it("loads warehouses without requesting a map before selection", async () => {
        await openPage();
        expect(mockedGetWarehouses).toHaveBeenCalledWith(credentials);
        expect(mockedGetMap).not.toHaveBeenCalled();
        expect(screen.queryByRole("button", {name: "Choose JSON Map"})).not.toBeInTheDocument();
    });

    it("handles an empty warehouse list", async () => {
        mockedGetWarehouses.mockResolvedValueOnce([]);
        renderPage();
        expect(await screen.findByText("Create a warehouse before importing a map.")).toBeInTheDocument();
    });

    it("retries loading warehouses after an error", async () => {
        mockedGetWarehouses.mockRejectedValueOnce(new Error("Cannot load warehouses"));
        renderPage();
        expect(await screen.findByRole("alert")).toHaveTextContent("Cannot load warehouses");
        expect(screen.getByLabelText("Warehouse")).toBeDisabled();
        fireEvent.click(screen.getByRole("button", {name: "Retry loading warehouses"}));
        await screen.findByRole("option", {name: /Main Warehouse/});
        await waitFor(() => expect(screen.getByLabelText("Warehouse")).toBeEnabled());
        expect(mockedGetWarehouses).toHaveBeenCalledTimes(2);
    });

    it("allows importing into an empty warehouse but disables export", async () => {
        await openEmptyWarehouse();
        expect(mockedGetMap).toHaveBeenCalledWith(1, credentials);
        expect(chooseButton()).toBeEnabled();
        expect(exportButton()).toBeDisabled();
    });

    it("displays a saved map and prevents overwriting it", async () => {
        mockedGetMap.mockResolvedValueOnce(validMap);
        await openPage();
        selectWarehouse();
        expect(await screen.findByText("Saved in database")).toBeInTheDocument();
        expect(screen.getByText("3 nodes")).toBeInTheDocument();
        expect(screen.getByText("2 edges")).toBeInTheDocument();
        expect(chooseButton()).toBeDisabled();
        expect(exportButton()).toBeEnabled();
    });

    it("previews a valid directed map without saving it", async () => {
        await openEmptyWarehouse();
        await previewMap();
        expect(screen.getByText("Preview only. This map has not been saved.")).toBeInTheDocument();
        expect(screen.getByTestId("map-viewer")).toHaveTextContent("ENTRY, S01, EXIT");
        expect(screen.getByRole("button", {name: "Confirm import"})).toBeEnabled();
        expect(exportButton()).toBeDisabled();
        expect(mockedImportMap).not.toHaveBeenCalled();
    });

    it("cancels a preview without sending an import request", async () => {
        await openEmptyWarehouse();
        await previewMap();
        fireEvent.click(screen.getByRole("button", {name: "Cancel preview"}));
        expect(screen.getByText(/This warehouse has no map yet/)).toBeInTheDocument();
        expect(screen.queryByRole("heading", {name: "Map preview"})).not.toBeInTheDocument();
        expect(chooseButton()).toBeEnabled();
        expect(mockedImportMap).not.toHaveBeenCalled();
    });

    it("imports only after confirmation and displays the saved map", async () => {
        await openEmptyWarehouse();
        await previewMap();
        fireEvent.click(screen.getByRole("button", {name: "Confirm import"}));
        expect(await screen.findByText('Map from "map.json" imported successfully.')).toBeInTheDocument();
        expect(mockedImportMap).toHaveBeenCalledTimes(1);
        expect(mockedImportMap).toHaveBeenCalledWith(1, validMap, credentials);
        expect(chooseButton()).toBeDisabled();
        expect(exportButton()).toBeEnabled();
    });

    it("prevents another action while an import is in progress", async () => {
        let resolveImport!: (map: WarehouseMap) => void;
        mockedImportMap.mockReturnValueOnce(new Promise((resolve) => {
            resolveImport = resolve;
        }));
        await openEmptyWarehouse();
        await previewMap();
        fireEvent.click(screen.getByRole("button", {name: "Confirm import"}));
        expect(screen.getByRole("button", {name: "Importing map..."})).toBeDisabled();
        expect(screen.getByRole("button", {name: "Cancel preview"})).toBeDisabled();
        expect(screen.getByLabelText("Warehouse")).toBeDisabled();
        expect(screen.getByRole("button", {name: "Refresh"})).toBeDisabled();
        expect(mockedImportMap).toHaveBeenCalledTimes(1);
        await act(async () => {
            resolveImport(validMap);
        });
        expect(screen.getByText("Saved in database")).toBeInTheDocument();
    });

    it("requires a refresh after an import failure", async () => {
        mockedImportMap.mockRejectedValueOnce(new Error("Connection interrupted"));
        await openEmptyWarehouse();
        await previewMap();
        fireEvent.click(screen.getByRole("button", {name: "Confirm import"}));
        expect(await screen.findByText("Connection interrupted")).toBeInTheDocument();
        expect(screen.getByText("Refresh the map before trying another import.")).toBeInTheDocument();
        expect(chooseButton()).toBeDisabled();
        fireEvent.click(screen.getByRole("button", {name: "Refresh"}));
        await screen.findByText(/This warehouse has no map yet/);
        expect(chooseButton()).toBeEnabled();
    });

    it("confirms a timed-out import when the saved map matches regardless of order", async () => {
        await openEmptyWarehouse();
        await previewMap();
        mockedImportMap.mockRejectedValueOnce(new DOMException("signal timed out", "TimeoutError"));
        mockedGetMap.mockResolvedValueOnce({
            nodes: [...validMap.nodes].reverse(),
            edges: [...validMap.edges].reverse(),
        });
        fireEvent.click(screen.getByRole("button", {name: "Confirm import"}));
        expect(await screen.findByText('Map from "map.json" imported successfully.')).toBeInTheDocument();
        expect(screen.queryByRole("alert")).not.toBeInTheDocument();
        expect(mockedGetMap).toHaveBeenCalledTimes(2);
        expect(mockedImportMap).toHaveBeenCalledTimes(1);
        expect(chooseButton()).toBeDisabled();
        expect(exportButton()).toBeEnabled();
    });

    it("keeps import blocked while checking an uncertain result", async () => {
        await openEmptyWarehouse();
        await previewMap();
        let resolveMap!: (map: WarehouseMap) => void;
        mockedImportMap.mockRejectedValueOnce(new TypeError("Failed to fetch"));
        mockedGetMap.mockReturnValueOnce(new Promise((resolve) => {
            resolveMap = resolve;
        }));
        fireEvent.click(screen.getByRole("button", {name: "Confirm import"}));
        expect(await screen.findByText("Checking whether the map was saved...")).toBeInTheDocument();
        expect(screen.getByRole("button", {name: "Checking saved map..."})).toBeDisabled();
        expect(screen.getByLabelText("Warehouse")).toBeDisabled();
        expect(mockedImportMap).toHaveBeenCalledTimes(1);
        await act(async () => {
            resolveMap(validMap);
        });
        expect(screen.getByText('Map from "map.json" imported successfully.')).toBeInTheDocument();
    });

    it("does not report success when a different map was saved", async () => {
        await openEmptyWarehouse();
        await previewMap();
        mockedImportMap.mockRejectedValueOnce(new DOMException("signal timed out", "TimeoutError"));
        mockedGetMap.mockResolvedValueOnce({
            ...validMap,
            edges: validMap.edges.map((edge) => ({...edge, distanceM: 15}))
        });
        fireEvent.click(screen.getByRole("button", {name: "Confirm import"}));
        expect(await screen.findByText("A different map is saved in this warehouse. Your import could not be confirmed.")).toBeInTheDocument();
        expect(screen.queryByText(/imported successfully/)).not.toBeInTheDocument();
        expect(screen.getByText("Saved in database")).toBeInTheDocument();
        expect(chooseButton()).toBeDisabled();
        expect(mockedImportMap).toHaveBeenCalledTimes(1);
    });

    it("does not retry a POST when the map is still absent after timeout", async () => {
        await openEmptyWarehouse();
        await previewMap();
        mockedImportMap.mockRejectedValueOnce(new DOMException("signal timed out", "TimeoutError"));
        fireEvent.click(screen.getByRole("button", {name: "Confirm import"}));
        expect(await screen.findByText("The import result is not confirmed yet. The server may still be processing the map.")).toBeInTheDocument();
        expect(screen.getByText("Refresh the map before trying another import.")).toBeInTheDocument();
        expect(chooseButton()).toBeDisabled();
        expect(mockedImportMap).toHaveBeenCalledTimes(1);
    });

    it("requires a manual refresh if checking the import result also fails", async () => {
        await openEmptyWarehouse();
        await previewMap();
        mockedImportMap.mockRejectedValueOnce(new DOMException("signal timed out", "TimeoutError"));
        mockedGetMap.mockRejectedValueOnce(new Error("Server unavailable"));
        fireEvent.click(screen.getByRole("button", {name: "Confirm import"}));
        expect(await screen.findByText("The import result could not be verified. Refresh the warehouse map to check whether it was saved.")).toBeInTheDocument();
        expect(chooseButton()).toBeDisabled();
        mockedGetMap.mockResolvedValueOnce(validMap);
        fireEvent.click(screen.getByRole("button", {name: "Refresh"}));
        expect(await screen.findByText("Saved in database")).toBeInTheDocument();
        expect(screen.queryByRole("alert")).not.toBeInTheDocument();
        expect(mockedImportMap).toHaveBeenCalledTimes(1);
    });

    it("blocks import while a map is loading or when loading fails", async () => {
        let rejectMap!: (error: Error) => void;
        mockedGetMap.mockReturnValueOnce(new Promise((_, reject) => {
            rejectMap = reject;
        }));
        await openPage();
        selectWarehouse();
        expect(screen.getByText("Loading map...")).toBeInTheDocument();
        expect(chooseButton()).toBeDisabled();
        await act(async () => {
            rejectMap(new Error("Cannot load map"));
        });
        expect(screen.getByText("Cannot load map")).toBeInTheDocument();
        expect(chooseButton()).toBeDisabled();
        expect(exportButton()).toBeDisabled();
        fireEvent.click(screen.getByRole("button", {name: "Refresh"}));
        await screen.findByText(/This warehouse has no map yet/);
        expect(chooseButton()).toBeEnabled();
    });

    it("refreshes a map from the server", async () => {
        await openEmptyWarehouse();
        mockedGetMap.mockResolvedValueOnce(validMap);
        fireEvent.click(screen.getByRole("button", {name: "Refresh"}));
        await screen.findByText("Saved in database");
        expect(mockedGetMap).toHaveBeenCalledTimes(2);
        expect(chooseButton()).toBeDisabled();
    });

    it("clears an unsaved preview when switching warehouses", async () => {
        await openEmptyWarehouse();
        await previewMap();
        selectWarehouse("2");
        await screen.findByText(/This warehouse has no map yet/);
        expect(mockedGetMap).toHaveBeenLastCalledWith(2, credentials);
        expect(screen.queryByRole("heading", {name: "Map preview"})).not.toBeInTheDocument();
        expect(mockedImportMap).not.toHaveBeenCalled();
    });

    it.each([
        {
            label: "wrong file extension",
            content: JSON.stringify(validMap),
            name: "map.txt",
            error: "Please select a .json file."
        },
        {
            label: "malformed JSON",
            content: "{broken",
            name: "map.json",
            error: "The selected file could not be read as valid JSON."
        },
        {label: "missing arrays", content: "{}", name: "map.json", error: "JSON must contain nodes and edges arrays."},
        {
            label: "duplicate node codes",
            content: JSON.stringify({
                ...validMap,
                nodes: [validMap.nodes[0], {...validMap.nodes[1], code: "ENTRY"}, validMap.nodes[2]]
            }),
            name: "map.json",
            error: "The map contains duplicate node codes."
        },
        {
            label: "unknown node",
            content: JSON.stringify({...validMap, edges: [{...validMap.edges[0], to: "UNKNOWN"}]}),
            name: "map.json",
            error: "Edge 1 references an unknown node."
        },
        {
            label: "zero distance",
            content: JSON.stringify({...validMap, edges: [{...validMap.edges[0], distanceM: 0}]}),
            name: "map.json",
            error: "Invalid distance for edge 1."
        },
        {
            label: "disconnected graph",
            content: JSON.stringify({...validMap, edges: [validMap.edges[0]]}),
            name: "map.json",
            error: "Every node must be reachable from the entrance and must have a path to the exit."
        },
        {
            label: "incorrect one-way direction",
            content: JSON.stringify({
                ...validMap,
                edges: [validMap.edges[0], {...validMap.edges[1], from: "EXIT", to: "S01"}]
            }),
            name: "map.json",
            error: "Every node must be reachable from the entrance and must have a path to the exit."
        },
    ])("rejects $label without importing", async ({content, name, error}) => {
        await openEmptyWarehouse();
        uploadFile(content, name);
        expect(await screen.findByText(error)).toBeInTheDocument();
        expect(screen.queryByRole("button", {name: "Confirm import"})).not.toBeInTheDocument();
        expect(mockedImportMap).not.toHaveBeenCalled();
        expect(chooseButton()).toBeEnabled();
    });

    it("rejects files exceeding 2 MB", async () => {
        await openEmptyWarehouse();
        uploadFile(JSON.stringify(validMap), "large.json", 2 * 1024 * 1024 + 1);
        expect(await screen.findByText("JSON file must not exceed 2 MB.")).toBeInTheDocument();
        expect(mockedImportMap).not.toHaveBeenCalled();
    });

    it("generates a default preview without saving", async () => {
        await openEmptyWarehouse();
        fireEvent.click(screen.getByRole("button", {name: "Generate warehouse layout"}));
        expect(screen.getByRole("heading", {name: "Warehouse Layout Generator"})).toBeInTheDocument();
        fireEvent.click(screen.getByRole("button", {name: "Generate preview"}));
        expect(screen.getByText("50 nodes")).toBeInTheDocument();
        expect(screen.getByText("52 edges")).toBeInTheDocument();
        expect(mockedImportMap).not.toHaveBeenCalled();
    });

    it("returns to generator with the selected parameters intact", async () => {
        await openEmptyWarehouse();
        fireEvent.click(screen.getByRole("button", {name: "Generate warehouse layout"}));
        fireEvent.change(screen.getByRole("spinbutton", {name: "Number of aisles"}), {target: {value: "3"}});
        fireEvent.click(screen.getByRole("button", {name: "Generate preview"}));
        fireEvent.click(screen.getByRole("button", {name: "Back to generator"}));
        expect(screen.getByRole("spinbutton", {name: "Number of aisles"})).toHaveValue(3);
        fireEvent.click(screen.getByRole("button", {name: "Cancel generator"}));
        expect(chooseButton()).toBeEnabled();
        expect(mockedImportMap).not.toHaveBeenCalled();
    });

    it("prevents generating an invalid layout", async () => {
        await openEmptyWarehouse();
        fireEvent.click(screen.getByRole("button", {name: "Generate warehouse layout"}));
        fireEvent.change(screen.getByRole("spinbutton", {name: "Number of aisles"}), {target: {value: "0"}});
        expect(screen.getByRole("button", {name: "Generate preview"})).toBeDisabled();
        expect(screen.getByRole("alert")).toHaveTextContent("Number of aisles");
        expect(mockedImportMap).not.toHaveBeenCalled();
    });

    it("saves generated layouts only after confirmation", async () => {
        mockedImportMap.mockImplementationOnce(async (_id, map) => map);
        await openEmptyWarehouse();
        fireEvent.click(screen.getByRole("button", {name: "Generate warehouse layout"}));
        fireEvent.click(screen.getByRole("button", {name: "Generate preview"}));
        fireEvent.click(screen.getByRole("button", {name: "Confirm import"}));
        expect(await screen.findByText("Generated map imported successfully.")).toBeInTheDocument();
        expect(mockedImportMap).toHaveBeenCalledTimes(1);
        expect(mockedImportMap).toHaveBeenCalledWith(1, expect.objectContaining({
            nodes: expect.any(Array),
            edges: expect.any(Array)
        }), credentials);
        expect(screen.getByRole("button", {name: "Generate warehouse layout"})).toBeDisabled();
        expect(exportButton()).toBeEnabled();
    });

    it("blocks the generator for warehouses that already contain a map", async () => {
        mockedGetMap.mockResolvedValueOnce(validMap);
        await openPage();
        selectWarehouse();
        await screen.findByText("Saved in database");
        expect(screen.getByRole("button", {name: "Generate warehouse layout"})).toBeDisabled();
    });
});
