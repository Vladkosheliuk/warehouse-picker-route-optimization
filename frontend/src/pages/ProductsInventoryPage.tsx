import {useEffect, useRef, useState} from "react";
import type {FormEvent} from "react";
import type {Credentials} from "../api/client";
import {getWarehouses} from "../api/warehouses";
import {getWarehouseMap} from "../api/warehouseMaps";
import {
    addInventory,
    getInventory,
    importInventory,
    updateInventory,
} from "../api/inventory";
import type {Warehouse} from "../types/warehouse";
import type {InventoryInput, InventoryItem} from "../types/inventory";
import InventoryCsvImport from "../components/InventoryCsvImport";
import "./ProductsInventoryPage.css";
import "./InventoryCsvImport.css";

const emptyForm = {
    sku: "",
    name: "",
    weightKg: "",
    locationCode: "",
    quantity: "",
};

type FormFields = typeof emptyForm;

function message(error: unknown): string {
    if (error instanceof Error) {
        return error.message;
    }

    return "Unexpected request error.";
}

interface ProductsInventoryPageProps {
    credentials: Credentials;
}

interface WarehouseInventoryProps {
    warehouseId: number;
    credentials: Credentials;
    onSaving: (saving: boolean) => void;
}

export default function ProductsInventoryPage({
                                                  credentials,
                                              }: ProductsInventoryPageProps) {
    const [warehouses, setWarehouses] = useState<Warehouse[]>([]);
    const [warehouseId, setWarehouseId] = useState<number | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [revision, setRevision] = useState(0);
    const [saving, setSaving] = useState(false);

    useEffect(() => {
        let active = true;

        getWarehouses(credentials)
            .then(rows => {
                if (!active) {
                    return;
                }

                setWarehouses(rows);

                setWarehouseId(previous => {
                    const exists = rows.some(row => row.id === previous);

                    if (exists) {
                        return previous;
                    }

                    return rows[0]?.id ?? null;
                });

                setError("");
            })
            .catch(error => {
                if (active) {
                    setError(message(error));
                }
            })
            .finally(() => {
                if (active) {
                    setLoading(false);
                }
            });

        return () => {
            active = false;
        };
    }, [credentials, revision]);

    function reloadWarehouses() {
        setLoading(true);
        setError("");
        setRevision(value => value + 1);
    }

    return (
        <div className="inventory-page">
            <div className="page-heading">
                <span className="eyebrow">
                    MANAGER WORKSPACE
                </span>

                <h1>Products &amp; Inventory</h1>

                <p>
                    Manage products and their storage locations
                    for each warehouse.
                </p>
            </div>

            <section className="panel inventory-panel inventory-warehouse">
                <label>
                    Warehouse

                    <select
                        value={warehouseId ?? ""}
                        disabled={
                            loading ||
                            !!error ||
                            saving ||
                            !warehouses.length
                        }
                        onChange={event =>
                            setWarehouseId(Number(event.target.value))
                        }
                    >
                        {warehouses.length === 0 && (
                            <option value="">
                                No warehouses
                            </option>
                        )}

                        {warehouses.map(warehouse => (
                            <option
                                key={warehouse.id}
                                value={warehouse.id}
                            >
                                #{warehouse.id} — {warehouse.name}
                            </option>
                        ))}
                    </select>
                </label>

                <button
                    type="button"
                    className="inventory-secondary"
                    disabled={loading || saving}
                    onClick={reloadWarehouses}
                >
                    Reload warehouses
                </button>
            </section>

            {loading ? (
                <p role="status">
                    Loading warehouses…
                </p>
            ) : error ? (
                <p className="error-message" role="alert">
                    {error}
                </p>
            ) : warehouseId === null ? (
                <p className="inventory-empty">
                    Create a warehouse and its map before adding products.
                </p>
            ) : (
                <WarehouseInventory
                    key={warehouseId}
                    warehouseId={warehouseId}
                    credentials={credentials}
                    onSaving={setSaving}
                />
            )}
        </div>
    );
}

function WarehouseInventory({
                                warehouseId,
                                credentials,
                                onSaving,
                            }: WarehouseInventoryProps) {
    const [items, setItems] = useState<InventoryItem[]>([]);
    const [locations, setLocations] = useState<string[]>([]);

    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState("");
    const [revision, setRevision] = useState(0);

    const [search, setSearch] = useState("");
    const [form, setForm] = useState<FormFields>(emptyForm);

    const [showForm, setShowForm] = useState(false);
    const [showImport, setShowImport] = useState(false);
    const [editing, setEditing] = useState<InventoryItem | null>(null);

    const [saving, setSaving] = useState(false);
    const [saveError, setSaveError] = useState("");
    const [notice, setNotice] = useState("");
    const [uncertain, setUncertain] = useState(false);

    const mounted = useRef(false);
    const pending = useRef(false);

    useEffect(() => {
        mounted.current = true;

        return () => {
            mounted.current = false;
        };
    }, []);

    useEffect(() => {
        let active = true;

        Promise.all([
            getInventory(warehouseId, credentials),
            getWarehouseMap(warehouseId, credentials),
        ])
            .then(([rows, map]) => {
                if (!active) {
                    return;
                }

                const storageLocations = map.nodes
                    .filter(node => node.type === "STORAGE")
                    .map(node => node.code)
                    .sort();

                setItems(rows);
                setLocations(storageLocations);
                setLoadError("");
                setUncertain(false);
            })
            .catch(error => {
                if (active) {
                    setLoadError(message(error));
                }
            })
            .finally(() => {
                if (active) {
                    setLoading(false);
                }
            });

        return () => {
            active = false;
        };
    }, [warehouseId, credentials, revision]);

    function refresh() {
        setLoading(true);
        setLoadError("");
        setRevision(value => value + 1);
    }

    function change(field: keyof FormFields, value: string) {
        setForm(previous => ({
            ...previous,
            [field]: value,
        }));

        setSaveError("");
    }

    function openAddForm() {
        setEditing(null);
        setForm(emptyForm);
        setShowForm(true);
        setNotice("");
        setSaveError("");
    }

    function edit(item: InventoryItem) {
        setEditing(item);

        setForm({
            sku: item.sku,
            name: item.name,
            weightKg: String(item.weightKg),
            quantity: String(item.quantity),
            locationCode: item.locationCode,
        });

        setShowForm(true);
        setSaveError("");
        setNotice("");
    }

    function closeForm() {
        setShowForm(false);
        setEditing(null);
        setForm(emptyForm);
        setSaveError("");
    }

    function openImportForm() {
        setShowImport(true);
        setNotice("");
        setSaveError("");
    }

    function closeImportForm() {
        setShowImport(false);
        setSaveError("");
    }

    async function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();

        if (pending.current || loading || loadError || uncertain) {
            return;
        }

        setSaveError("");
        setNotice("");

        const data: InventoryInput = {
            sku: form.sku.trim(),
            name: form.name.trim(),
            weightKg: Number(form.weightKg),
            quantity: Number(form.quantity),
            locationCode: form.locationCode,
        };

        if (!data.sku || data.sku.length > 50) {
            setSaveError("SKU must contain 1–50 characters.");
            return;
        }

        if (!data.name || data.name.length > 200) {
            setSaveError("Product name must contain 1–200 characters.");
            return;
        }

        if (
            !/^\d{1,7}(\.\d{1,3})?$/.test(form.weightKg) ||
            data.weightKg < 0.001 ||
            data.weightKg > 9999999.999
        ) {
            setSaveError(
                "Enter a positive weight with up to 7 integer and 3 decimal digits."
            );

            return;
        }

        if (
            !/^\d+$/.test(form.quantity) ||
            !Number.isSafeInteger(data.quantity) ||
            data.quantity > 2147483647
        ) {
            setSaveError(
                "Quantity must be a whole number between 0 and 2147483647."
            );

            return;
        }

        if (!locations.includes(data.locationCode)) {
            setSaveError(
                "Select a storage location from this warehouse."
            );

            return;
        }

        const duplicate = items.some(item => {
            if (item.locationId === editing?.locationId) {
                return false;
            }

            const sameProduct = editing
                ? item.productId === editing.productId
                : item.sku === data.sku;

            return (
                sameProduct &&
                item.locationCode === data.locationCode
            );
        });

        if (duplicate) {
            setSaveError(
                "Product already exists at this storage location."
            );

            return;
        }

        pending.current = true;
        setSaving(true);
        onSaving(true);

        try {
            const saved = editing
                ? await updateInventory(
                    warehouseId,
                    editing.locationId,
                    data,
                    credentials
                )
                : await addInventory(
                    warehouseId,
                    data,
                    credentials
                );

            if (!mounted.current) {
                return;
            }

            setItems(previous => [
                ...previous.filter(
                    item => item.locationId !== saved.locationId
                ),
                saved,
            ]);

            if (editing) {
                setNotice(`${saved.name} updated.`);
            } else {
                setNotice(
                    `${saved.name} added to ${saved.locationCode}.`
                );
            }

            closeForm();
            setSearch("");
            refresh();
        } catch (error) {
            if (mounted.current) {
                setSaveError(
                    `${message(error)} Refresh inventory before trying again.`
                );

                setUncertain(true);
            }
        } finally {
            pending.current = false;

            if (mounted.current) {
                setSaving(false);
                onSaving(false);
            }
        }
    }

    async function submitImport(rows: InventoryInput[]) {
        if (
            pending.current ||
            loading ||
            loadError ||
            uncertain ||
            !rows.length
        ) {
            return;
        }

        setSaveError("");
        setNotice("");

        pending.current = true;
        setSaving(true);
        onSaving(true);

        try {
            const created = await importInventory(
                warehouseId,
                rows,
                credentials
            );

            if (!mounted.current) {
                return;
            }

            setNotice(
                `${created.length} inventory positions imported.`
            );

            closeImportForm();
            setSearch("");
            refresh();
        } catch (error) {
            if (mounted.current) {
                setSaveError(
                    `${message(error)} Refresh inventory before trying again. The request may have completed.`
                );

                setUncertain(true);
            }
        } finally {
            pending.current = false;

            if (mounted.current) {
                setSaving(false);
                onSaving(false);
            }
        }
    }

    const searchValue = search.trim().toLowerCase();

    const filtered = items
        .filter(item => {
            const text = `${item.sku} ${item.name} ${item.locationCode}`;

            return text.toLowerCase().includes(searchValue);
        })
        .sort((a, b) => {
            return (
                a.sku.localeCompare(b.sku) ||
                a.locationCode.localeCompare(b.locationCode)
            );
        });

    const ready = !loading && !loadError;

    const totalProducts = new Set(
        items.map(item => item.productId)
    ).size;

    const totalStock = items.reduce(
        (sum, item) => sum + item.quantity,
        0
    );

    const metrics = [
        ["Total products", totalProducts],
        ["Total stock", totalStock],
        ["Storage locations", locations.length],
    ] as const;

    const actionsDisabled =
        !ready ||
        saving ||
        uncertain ||
        !locations.length ||
        showForm ||
        showImport;

    return (
        <>
            <div className="summary-grid">
                {metrics.map(([label, value]) => (
                    <article
                        className="summary-card"
                        key={label}
                    >
                        <span>{label}</span>

                        <strong>
                            {ready ? value.toLocaleString() : "—"}
                        </strong>
                    </article>
                ))}
            </div>

            {notice && (
                <p className="inventory-success" role="status">
                    {notice}
                </p>
            )}

            <section className="panel inventory-panel">
                <div className="inventory-toolbar">
                    <div>
                        <span className="eyebrow">
                            WAREHOUSE STOCK
                        </span>

                        <h2>Inventory</h2>
                    </div>

                    <div className="inventory-actions">
                        <button
                            type="button"
                            className="inventory-secondary"
                            disabled={loading || saving}
                            onClick={refresh}
                        >
                            Refresh inventory
                        </button>

                        <button
                            type="button"
                            className="primary-button"
                            disabled={actionsDisabled}
                            onClick={openAddForm}
                        >
                            + Add product
                        </button>

                        <button
                            type="button"
                            className="inventory-secondary"
                            disabled={actionsDisabled}
                            onClick={openImportForm}
                        >
                            Import products
                        </button>
                    </div>
                </div>

                {loading && (
                    <p role="status">
                        Loading inventory and storage locations…
                    </p>
                )}

                {loadError && (
                    <p className="error-message" role="alert">
                        {loadError}
                    </p>
                )}

                {ready && locations.length === 0 && (
                    <p className="inventory-empty">
                        This warehouse has no storage locations.
                        Create its map in Warehouse Maps first.
                    </p>
                )}

                {showImport && (
                    <InventoryCsvImport
                        items={items}
                        locations={locations}
                        disabled={!ready || uncertain}
                        saving={saving}
                        error={saveError}
                        onImport={submitImport}
                        onCancel={closeImportForm}
                    />
                )}

                {showForm && (
                    <form
                        className="inventory-form"
                        onSubmit={submit}
                        noValidate
                    >
                        <h3>
                            {editing ? "Edit product" : "Add product"}
                        </h3>

                        {editing ? (
                            <p>
                                SKU, name and weight change in all warehouses.
                                Location and quantity change only for this
                                inventory position.
                            </p>
                        ) : (
                            <p>
                                Use the same SKU, name and weight to place
                                an existing product at another location.
                            </p>
                        )}

                        <fieldset
                            disabled={!ready || saving || uncertain}
                        >
                            <label>
                                SKU

                                <input
                                    required
                                    maxLength={50}
                                    value={form.sku}
                                    onChange={event =>
                                        change("sku", event.target.value)
                                    }
                                />
                            </label>

                            <label>
                                Product name

                                <input
                                    required
                                    maxLength={200}
                                    value={form.name}
                                    onChange={event =>
                                        change("name", event.target.value)
                                    }
                                />
                            </label>

                            <label>
                                Weight per unit (kg)

                                <input
                                    type="number"
                                    required
                                    min="0.001"
                                    max="9999999.999"
                                    step="0.001"
                                    value={form.weightKg}
                                    onChange={event =>
                                        change("weightKg", event.target.value)
                                    }
                                />
                            </label>

                            <label>
                                Quantity

                                <input
                                    type="number"
                                    required
                                    min="0"
                                    max="2147483647"
                                    step="1"
                                    value={form.quantity}
                                    onChange={event =>
                                        change("quantity", event.target.value)
                                    }
                                />
                            </label>

                            <label>
                                Storage location

                                <select
                                    required
                                    value={form.locationCode}
                                    onChange={event =>
                                        change(
                                            "locationCode",
                                            event.target.value
                                        )
                                    }
                                >
                                    <option value="">
                                        Select storage location
                                    </option>

                                    {locations.map(code => (
                                        <option key={code} value={code}>
                                            {code}
                                        </option>
                                    ))}
                                </select>
                            </label>
                        </fieldset>

                        {saveError && (
                            <p className="error-message" role="alert">
                                {saveError}
                            </p>
                        )}

                        <div className="inventory-actions">
                            <button
                                type="button"
                                className="inventory-secondary"
                                disabled={saving}
                                onClick={closeForm}
                            >
                                Cancel
                            </button>

                            <button
                                type="submit"
                                className="primary-button"
                                disabled={
                                    !ready ||
                                    saving ||
                                    uncertain ||
                                    !locations.length
                                }
                            >
                                {saving ? "Saving…" : "Save product"}
                            </button>
                        </div>
                    </form>
                )}

                {ready && (
                    <>
                        <label className="inventory-search">
                            Search inventory

                            <input
                                type="search"
                                placeholder="Search by name, SKU or location"
                                value={search}
                                onChange={event =>
                                    setSearch(event.target.value)
                                }
                            />
                        </label>

                        <div className="inventory-table-wrap">
                            <table className="inventory-table">
                                <thead>
                                <tr>
                                    <th>SKU</th>
                                    <th>Product</th>
                                    <th>Weight / unit</th>
                                    <th>Quantity</th>
                                    <th>Location</th>
                                    <th>Actions</th>
                                </tr>
                                </thead>

                                <tbody>
                                {filtered.map(item => (
                                    <tr key={item.locationId}>
                                        <td>{item.sku}</td>
                                        <td>{item.name}</td>
                                        <td>{item.weightKg} kg</td>
                                        <td>{item.quantity}</td>

                                        <td>
                                                <span className="inventory-location">
                                                    {item.locationCode}
                                                </span>
                                        </td>

                                        <td>
                                            <button
                                                type="button"
                                                className="inventory-secondary"
                                                aria-label={`Edit ${item.sku} at ${item.locationCode}`}
                                                disabled={actionsDisabled}
                                                onClick={() => edit(item)}
                                            >
                                                Edit
                                            </button>
                                        </td>
                                    </tr>
                                ))}
                                </tbody>
                            </table>
                        </div>

                        {filtered.length === 0 && (
                            <p className="inventory-empty">
                                {items.length
                                    ? "No products match your search."
                                    : "No products have been added to this warehouse."}
                            </p>
                        )}

                        <p className="inventory-note">
                            {filtered.length} of {items.length} inventory
                            positions · Quantity is stored stock, not reserved stock.
                        </p>
                    </>
                )}
            </section>
        </>
    );
}
