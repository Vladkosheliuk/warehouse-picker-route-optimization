import type { InventoryInput, InventoryItem } from "../types/inventory";

export const CSV_HEADER = "sku,name,weight_kg,quantity,location_code";
export const MAX_IMPORT_ROWS = 200;

// Supports quoted fields, escaped quotes, UTF-8 BOM and CRLF.
function records(text: string): string[][] {
    const source = text.replace(/^\uFEFF/, "");
    const result: string[][] = [];
    let row: string[] = [];
    let field = "";
    let quoted = false;
    let closedQuote = false;
    function pushField() {
        row.push(field.trim());
        field = "";
        closedQuote = false;
    }
    function pushRow() {
        pushField();
        if (row.some(value => value !== "") || row.length > 1) result.push(row);
        row = [];
    }
    for (let i = 0; i < source.length; i++) {
        const char = source[i];
        if (quoted) {
            if (char === '"') {
                if (source[i + 1] === '"') {
                    field += '"';
                    i++;
                } else {
                    quoted = false;
                    closedQuote = true;
                }
            } else field += char;
        } else if (char === ',') {
            pushField();
        } else if (char === '\r' || char === '\n') {
            if (char === '\r' && source[i + 1] === '\n') i++;
            pushRow();
        } else if (char === '"' && field === "" && !closedQuote) {
            quoted = true;
        } else if (char === '"' || closedQuote) {
            throw new Error("Invalid CSV quoting. Use the downloaded template.");
        } else field += char;
    }
    if (quoted) throw new Error("CSV contains an unclosed quoted field.");
    if (row.length || field || closedQuote) pushRow();
    return result;
}

export function previewInventoryCsv(text: string, items: InventoryItem[], locations: string[]) {
    const rows: InventoryInput[] = [];
    const errors: string[] = [];
    let parsed: string[][];
    try {
        parsed = records(text);
    } catch (error) {
        return { rows, errors: [error instanceof Error ? error.message : "Invalid CSV."] };
    }
    if (parsed[0]?.join(",") !== CSV_HEADER) {
        return { rows, errors: ["Expected header: " + CSV_HEADER] };
    }
    if (parsed.length < 2 || parsed.length - 1 > MAX_IMPORT_ROWS) {
        return { rows, errors: [`Import between 1 and ${MAX_IMPORT_ROWS} data rows.`] };
    }
    const positions = new Set(items.map(item => JSON.stringify([item.sku, item.locationCode])));
    const metadata = new Map(items.map(item => [item.sku, { name: item.name, weightKg: item.weightKg }]));
    const totals = new Map<string, number>();
    for (const item of items) totals.set(item.sku, (totals.get(item.sku) ?? 0) + item.quantity);
    const storageCodes = new Set(locations);
    parsed.slice(1).forEach((fields, index) => {
        const prefix = `Item ${index + 1}: `;
        const [sku, name, weight, quantityText, locationCode] = fields;
        if (fields.length !== 5 || !sku || sku.length > 50 || !name || name.length > 200) {
            errors.push(prefix + "Expected five fields, a SKU (max 50) and a name (max 200).");
            return;
        }
        const weightKg = Number(weight);
        const quantity = Number(quantityText);
        if (!/^\d{1,7}(\.\d{1,3})?$/.test(weight) || weightKg < 0.001 || weightKg > 9999999.999) {
            errors.push(prefix + "Weight must be positive, with up to three decimal places.");
            return;
        }
        if (!/^\d+$/.test(quantityText) || !Number.isSafeInteger(quantity) || quantity > 2147483647) {
            errors.push(prefix + "Quantity must be a whole number from 0 to 2147483647.");
            return;
        }
        if (!storageCodes.has(locationCode)) {
            errors.push(prefix + "Storage location is not in this warehouse: " + locationCode);
            return;
        }
        const key = JSON.stringify([sku, locationCode]);
        if (positions.has(key)) {
            errors.push(prefix + "Product already exists at this location or is duplicated in the file.");
            return;
        }
        const previous = metadata.get(sku);
        if (previous && (previous.name !== name || previous.weightKg !== weightKg)) {
            errors.push(prefix + "SKU has a different product name or weight.");
            return;
        }
        const total = (totals.get(sku) ?? 0) + quantity;
        if (total > 2147483647) {
            errors.push(prefix + "Total product quantity exceeds the supported limit.");
            return;
        }
        positions.add(key);
        metadata.set(sku, { name, weightKg });
        totals.set(sku, total);
        rows.push({ sku, name, weightKg, quantity, locationCode });
    });
    return { rows, errors };
}

export function inventoryCsvTemplate(location: string) {
    return CSV_HEADER + "\r\n" + 'IMP-001,Example product,1.5,10,"' + location.replace(/"/g, '""') + '"\r\n';
}
