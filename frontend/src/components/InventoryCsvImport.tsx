import { useRef, useState } from "react";
import type { ChangeEvent } from "react";
import type { InventoryInput, InventoryItem } from "../types/inventory";
import {
    inventoryCsvTemplate,
    MAX_IMPORT_ROWS,
    previewInventoryCsv
} from "../utils/inventoryCsv";

interface Props {
    items: InventoryItem[];
    locations: string[];
    disabled: boolean;
    saving: boolean;
    error: string;
    onImport: (rows: InventoryInput[]) => void;
    onCancel: () => void;
}

export default function InventoryCsvImport({
                                               items,
                                               locations,
                                               disabled,
                                               saving,
                                               error,
                                               onImport,
                                               onCancel
                                           }: Props) {
    const [source, setSource] = useState<string | null>(null);
    const [fileError, setFileError] = useState("");
    const [reading, setReading] = useState(false);

    const sequence = useRef(0);

    const preview = source === null
        ? null
        : previewInventoryCsv(source, items, locations);

    const canImport =
        !disabled &&
        !saving &&
        !reading &&
        !!preview &&
        !preview.errors.length &&
        preview.rows.length > 0;

    function downloadTemplate() {
        const blob = new Blob(
            [inventoryCsvTemplate(locations[0] ?? "S1")],
            { type: "text/csv;charset=utf-8" }
        );

        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");

        link.href = url;
        link.download = "inventory-template.csv";

        document.body.appendChild(link);
        link.click();
        link.remove();

        setTimeout(() => URL.revokeObjectURL(url), 1000);
    }

    function selectFile(event: ChangeEvent<HTMLInputElement>) {
        const file = event.target.files?.[0];
        const version = ++sequence.current;

        setSource(null);
        setFileError("");
        setReading(false);

        if (!file) return;

        if (
            !file.name.toLowerCase().endsWith(".csv") ||
            file.size > 1024 * 1024
        ) {
            setFileError("Select a CSV file up to 1 MB.");
            return;
        }

        setReading(true);

        const reader = new FileReader();

        reader.onload = () => {
            if (sequence.current !== version) return;

            setSource(String(reader.result));
            setReading(false);
        };

        reader.onerror = () => {
            if (sequence.current !== version) return;

            setFileError("Could not read the selected file.");
            setReading(false);
        };

        reader.readAsText(file, "UTF-8");
    }

    return (
        <section
            className="inventory-form inventory-import"
            aria-label="Import products"
        >
            <div className="inventory-toolbar">
                <div>
                    <h3>Import products</h3>

                    <p>
                        Upload a UTF-8, comma-separated CSV with
                        1–{MAX_IMPORT_ROWS} inventory positions.
                        Existing stock will not be overwritten.
                    </p>
                </div>

                <button
                    type="button"
                    className="inventory-secondary"
                    onClick={downloadTemplate}
                    disabled={saving}
                >
                    Download CSV template
                </button>
            </div>

            <label>
                CSV file

                <input
                    type="file"
                    accept=".csv,text/csv"
                    onChange={selectFile}
                    disabled={disabled || saving}
                />
            </label>

            <p className="inventory-note">
                Storage codes: {locations.join(", ") || "None"}
            </p>

            {reading && (
                <p role="status">Reading CSV…</p>
            )}

            {fileError && (
                <p className="error-message" role="alert">
                    {fileError}
                </p>
            )}

            {preview && (
                <>
                    <h3>Import preview</h3>

                    <p>
                        {preview.rows.length} valid positions.{" "}
                        {preview.errors.length} errors. The server will
                        also check SKU conflicts across warehouses.
                    </p>

                    {preview.errors.length > 0 && (
                        <div
                            role="alert"
                            className="error-message inventory-import-errors"
                        >
                            <strong>
                                Correct these errors before importing:
                            </strong>

                            <ul>
                                {preview.errors.map((detail, index) => (
                                    <li key={index}>{detail}</li>
                                ))}
                            </ul>
                        </div>
                    )}

                    {preview.rows.length > 0 && (
                        <div className="inventory-table-wrap inventory-import-preview">
                            <table className="inventory-table">
                                <thead>
                                <tr>
                                    <th>SKU</th>
                                    <th>Product</th>
                                    <th>Weight / unit</th>
                                    <th>Quantity</th>
                                    <th>Location</th>
                                </tr>
                                </thead>

                                <tbody>
                                {preview.rows.map(row => (
                                    <tr
                                        key={JSON.stringify([
                                            row.sku,
                                            row.locationCode
                                        ])}
                                    >
                                        <td>{row.sku}</td>
                                        <td>{row.name}</td>
                                        <td>{row.weightKg} kg</td>
                                        <td>{row.quantity}</td>
                                        <td>{row.locationCode}</td>
                                    </tr>
                                ))}
                                </tbody>
                            </table>
                        </div>
                    )}
                </>
            )}

            {error && (
                <p className="error-message" role="alert">
                    {error}
                </p>
            )}

            <div className="inventory-actions">
                <button
                    type="button"
                    className="inventory-secondary"
                    disabled={saving}
                    onClick={() => {
                        sequence.current++;
                        onCancel();
                    }}
                >
                    Cancel import
                </button>

                <button
                    type="button"
                    className="primary-button"
                    disabled={!canImport}
                    onClick={() => {
                        if (canImport && preview) onImport(preview.rows);
                    }}
                >
                    {saving ? "Importing…" : "Confirm import"}
                </button>
            </div>
        </section>
    );
}