import { apiRequest } from "./client";
import type { Credentials } from "./client";
import type { InventoryInput, InventoryItem } from "../types/inventory";

export function getInventory(warehouseId: number, credentials: Credentials) {
    return apiRequest<InventoryItem[]>(`/catalog/warehouses/${warehouseId}/inventory`, credentials);
}

export function addInventory(warehouseId: number, data: InventoryInput, credentials: Credentials) {
    return apiRequest<InventoryItem>(`/catalog/warehouses/${warehouseId}/inventory`, credentials, {
        method: "POST",
        body: JSON.stringify(data),
    });
}

export function importInventory(warehouseId: number, items: InventoryInput[], credentials: Credentials) {
    return apiRequest<InventoryItem[]>(`/catalog/warehouses/${warehouseId}/inventory/import`, credentials, {
        method: "POST",
        body: JSON.stringify({ items }),
        signal: AbortSignal.timeout(120000),
    });
}

export function updateInventory(
    warehouseId: number,
    locationId: number,
    data: InventoryInput,
    credentials: Credentials
) {
    return apiRequest<InventoryItem>(
        `/catalog/warehouses/${warehouseId}/inventory/${locationId}`,
        credentials,
        {
            method: "PUT",
            body: JSON.stringify(data),
        }
    );
}
