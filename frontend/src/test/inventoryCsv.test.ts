import {describe, expect, it} from "vitest";
import {CSV_HEADER, inventoryCsvTemplate, previewInventoryCsv} from "../utils/inventoryCsv";
import type {InventoryItem} from "../types/inventory";

const chair: InventoryItem = {
    locationId: 1,
    productId: 1,
    sku: "CHAIR",
    name: "Chair",
    weightKg: 2.5,
    nodeId: 1,
    locationCode: "S1",
    quantity: 10
};
const parse = (text: string) => previewInventoryCsv(text, [chair], ["S1", "S2"]);
const csv = (...rows: string[]) => [CSV_HEADER, ...rows].join("\r\n");

describe("inventory CSV", () => {
    it("supports BOM, quoted commas, escaped quotes and CRLF", () => {
        const result = parse("\uFEFF" + csv('LAMP,"Lamp, size ""L""",1.5,20,S2'));
        expect(result.errors).toEqual([]);
        expect(result.rows[0]).toEqual({
            sku: "LAMP",
            name: 'Lamp, size "L"',
            weightKg: 1.5,
            quantity: 20,
            locationCode: "S2"
        });
    });
    it("allows the same SKU at another location", () => {
        expect(parse(csv("CHAIR,Chair,2.5,5,S2")).errors).toEqual([]);
    });
    it("rejects existing and duplicate positions", () => {
        expect(parse(csv("CHAIR,Chair,2.5,5,S1")).errors).toHaveLength(1);
        expect(parse(csv("LAMP,Lamp,1,1,S1", "LAMP,Lamp,1,1,S1")).errors).toHaveLength(1);
    });
    it("rejects mismatched product metadata", () => {
        expect(parse(csv("CHAIR,Chair,3,5,S2")).errors).toHaveLength(1);
        expect(parse(csv("LAMP,Lamp,1,1,S1", "LAMP,Other,1,1,S2")).errors).toHaveLength(1);
    });
    it("rejects invalid location, weight, quantity and field count", () => {
        const result = parse(csv("A,A,1,2,EXIT", "B,B,0,1,S1", "C,C,1,-1,S1", "D,D,1,S1"));
        expect(result.errors).toHaveLength(4);
        expect(result.rows).toHaveLength(0);
    });
    it("checks total product quantity", () => {
        expect(parse(csv("CHAIR,Chair,2.5,2147483647,S2")).errors).toHaveLength(1);
    });
    it("rejects wrong headers, malformed quotes and oversized files", () => {
        expect(parse("sku;name;weight_kg;quantity;location_code").errors).toHaveLength(1);
        expect(parse(csv('A,"invalid,1,1,S1')).errors).toHaveLength(1);
        expect(parse(csv(...Array.from({length: 201}, (_, i) => `A${i},A,1,1,S1`))).errors).toHaveLength(1);
    });
    it("generates a template for a real storage location", () => {
        expect(parse(inventoryCsvTemplate("S2")).errors).toEqual([]);
    });
});
