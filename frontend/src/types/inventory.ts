export interface InventoryItem {
    locationId: number;
    productId: number;
    sku: string;
    name: string;
    weightKg: number;
    nodeId: number;
    locationCode: string;
    quantity: number;
}

export interface InventoryInput {
    sku: string;
    name: string;
    weightKg: number;
    locationCode: string;
    quantity: number;
}
