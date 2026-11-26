import { useEffect, useState } from "react";
import type { SubmitEvent } from "react";
import WarehouseDeleteDialog from "../components/WarehouseDeleteDialog";

import type { Credentials } from "../api/client";
import {
    getWarehouses,
    createWarehouse,
    updateWarehouse,
    deleteWarehouse,
} from "../api/warehouses";

import type { Warehouse } from "../types/warehouse";

import "./WarehousesPage.css";

interface Props {
    credentials: Credentials | null;
}

interface FieldErrors {
    name?: string;
    description?: string;
}

const MAX_NAME_LENGTH = 150;
const MAX_DESCRIPTION_LENGTH = 1000;

export default function WarehousesPage({ credentials }: Props) {
    const [warehouses, setWarehouses] = useState<Warehouse[]>([]);

    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [deletingId, setDeletingId] = useState<number | null>(null);
    const [refreshKey, setRefreshKey] = useState(0);
    const [warehouseToDelete, setWarehouseToDelete] =
        useState<Warehouse | null>(null);

    const [editingId, setEditingId] = useState<number | null>(null);
    const [name, setName] = useState("");
    const [description, setDescription] = useState("");

    const [search, setSearch] = useState("");
    const [sortOrder, setSortOrder] = useState("id");

    const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
    const [loadError, setLoadError] = useState("");
    const [error, setError] = useState("");
    const [success, setSuccess] = useState("");

    const busy = loading || saving || deletingId !== null;
    const mutationsDisabled = busy || Boolean(loadError);

    useEffect(() => {
        if (!credentials) return;

        let active = true;

        async function loadWarehouses() {
            setLoading(true);
            setLoadError("");

            try {
                const data = await getWarehouses(credentials!);

                if (active) {
                    setWarehouses(data);
                }
            } catch (err) {
                if (active) {
                    setLoadError(
                        err instanceof Error
                            ? err.message
                            : "Failed to load warehouses."
                    );
                }
            } finally {
                if (active) {
                    setLoading(false);
                }
            }
        }

        void loadWarehouses();

        return () => {
            active = false;
        };
    }, [credentials, refreshKey]);

    function resetForm() {
        setEditingId(null);
        setName("");
        setDescription("");
        setFieldErrors({});
    }

    function startEditing(warehouse: Warehouse) {
        if (mutationsDisabled) return;

        setEditingId(warehouse.id);
        setName(warehouse.name);
        setDescription(warehouse.description ?? "");
        setFieldErrors({});
        setError("");
        setSuccess("");
    }

    async function handleSubmit(
        event: SubmitEvent<HTMLFormElement>
    ) {
        event.preventDefault();

        if (!credentials || mutationsDisabled) return;

        setError("");
        setSuccess("");

        const trimmedName = name.trim();
        const trimmedDescription = description.trim();

        const errors: FieldErrors = {};

        if (!trimmedName) {
            errors.name = "Warehouse name is required.";
        } else if (trimmedName.length > MAX_NAME_LENGTH) {
            errors.name =
                "Warehouse name must not exceed 150 characters.";
        }

        if (trimmedDescription.length > MAX_DESCRIPTION_LENGTH) {
            errors.description =
                "Description must not exceed 1000 characters.";
        }

        if (!errors.name && !/[\p{L}\p{Nd}]/u.test(name.trim())) {
            errors.name = "Warehouse name must contain at least one letter or digit.";
        }

        setFieldErrors(errors);

        if (Object.keys(errors).length > 0) {
            return;
        }

        setSaving(true);

        try {
            const payload = {
                name: trimmedName,
                description: trimmedDescription,
            };

            if (editingId !== null) {
                const updated = await updateWarehouse(
                    editingId,
                    payload,
                    credentials
                );

                setWarehouses((previous) =>
                    previous.map((warehouse) =>
                        warehouse.id === updated.id
                            ? updated
                            : warehouse
                    )
                );

                setSuccess("Warehouse updated successfully.");
            } else {
                const created = await createWarehouse(
                    payload,
                    credentials
                );

                setWarehouses((previous) => [
                    ...previous,
                    created,
                ]);

                setSuccess("Warehouse created successfully.");
            }

            resetForm();
        } catch (err) {
            setError(
                err instanceof Error
                    ? err.message
                    : "Failed to save warehouse."
            );
        } finally {
            setSaving(false);
        }
    }

    async function handleDelete(warehouse: Warehouse) {
        if (!credentials || mutationsDisabled) return;

        setDeletingId(warehouse.id);
        setError("");
        setSuccess("");

        try {
            await deleteWarehouse(warehouse.id, credentials);

            setWarehouses((previous) =>
                previous.filter(
                    (item) => item.id !== warehouse.id
                )
            );

            if (editingId === warehouse.id) {
                resetForm();
            }

            setSuccess("Warehouse deleted successfully.");
        } catch (err) {
            setError(
                err instanceof Error
                    ? err.message
                    : "Failed to delete warehouse."
            );
        } finally {
            setDeletingId(null);
        }
    }

    const normalizedSearch = search.trim().toLowerCase();

    const filteredWarehouses = warehouses
        .filter((warehouse) => {
            return (
                warehouse.name
                    .toLowerCase()
                    .includes(normalizedSearch) ||

                (warehouse.description ?? "")
                    .toLowerCase()
                    .includes(normalizedSearch) ||

                String(warehouse.id)
                    .includes(normalizedSearch)
            );
        })
        .sort((first, second) => {
            if (sortOrder === "name-asc") {
                return first.name.localeCompare(second.name);
            }

            if (sortOrder === "name-desc") {
                return second.name.localeCompare(first.name);
            }

            return first.id - second.id;
        });

    if (!credentials) {
        return (
            <section className="warehouse-panel">
                <h2>Authentication required</h2>

                <p>
                    Sign in with a manager account to manage warehouses.
                </p>
            </section>
        );
    }

    return (
        <div className="warehouse-page">
            <div className="page-heading">
                <span className="eyebrow">
                    WAREHOUSE MANAGEMENT
                </span>

                <h1>Warehouses</h1>

                <p>
                    Create and manage warehouse facilities
                    used for picking operations.
                </p>
            </div>

            <div className="warehouse-summary">
                <div className="warehouse-stat">
                    <span>Total warehouses</span>

                    <strong>
                        {loading || loadError
                            ? "—"
                            : warehouses.length}
                    </strong>
                </div>

                <div className="warehouse-stat">
                    <span>Data source</span>

                    <strong className="warehouse-stat-text">
                        PostgreSQL
                    </strong>
                </div>

                <div className="warehouse-stat">
                    <span>Access level</span>

                    <strong className="warehouse-stat-text">
                        Manager
                    </strong>
                </div>
            </div>

            {error && (
                <div
                    className="warehouse-alert error"
                    role="alert"
                >
                    {error}
                </div>
            )}

            {success && (
                <div
                    className="warehouse-alert success"
                    role="status"
                >
                    {success}
                </div>
            )}

            <div className="warehouse-layout">
                <section
                    className="warehouse-panel"
                    aria-busy={loading}
                >
                    <div className="warehouse-panel-header">
                        <div>
                            <span className="eyebrow">
                                INVENTORY STRUCTURE
                            </span>

                            <h2>Warehouse list</h2>
                        </div>

                        <button
                            type="button"
                            className="warehouse-secondary-btn"
                            disabled={busy}
                            onClick={() => {
                                setError("");
                                setSuccess("");
                                setRefreshKey(
                                    (previous) => previous + 1
                                );
                            }}
                        >
                            {loading ? "Refreshing..." : "Refresh"}
                        </button>
                    </div>

                    <div className="warehouse-filters">
                        <div className="warehouse-filter-field">
                            <label htmlFor="warehouse-search">
                                Search warehouses
                            </label>

                            <input
                                id="warehouse-search"
                                type="search"
                                value={search}
                                placeholder="Search by name or ID..."
                                onChange={(event) =>
                                    setSearch(event.target.value)
                                }
                            />
                        </div>

                        <div className="warehouse-filter-field">
                            <label htmlFor="warehouse-sort">
                                Sort by
                            </label>

                            <select
                                id="warehouse-sort"
                                value={sortOrder}
                                onChange={(event) =>
                                    setSortOrder(event.target.value)
                                }
                            >
                                <option value="id">ID</option>
                                <option value="name-asc">
                                    Name A–Z
                                </option>
                                <option value="name-desc">
                                    Name Z–A
                                </option>
                            </select>
                        </div>
                    </div>

                    {loading ? (
                        <div
                            className="warehouse-empty"
                            role="status"
                        >
                            Loading warehouses...
                        </div>
                    ) : loadError ? (
                        <div
                            className="warehouse-alert error"
                            role="alert"
                        >
                            <strong>Unable to load warehouses.</strong>

                            <p>{loadError}</p>

                            <button
                                type="button"
                                className="warehouse-secondary-btn"
                                onClick={() =>
                                    setRefreshKey(
                                        (previous) => previous + 1
                                    )
                                }
                            >
                                Try again
                            </button>
                        </div>
                    ) : warehouses.length === 0 ? (
                        <div className="warehouse-empty">
                            No warehouses have been created yet.
                        </div>
                    ) : filteredWarehouses.length === 0 ? (
                        <div className="warehouse-empty">
                            No warehouses match your search.
                        </div>
                    ) : (
                        <>
                            <p className="warehouse-result-count">
                                Showing {filteredWarehouses.length}
                                {" of "}
                                {warehouses.length} warehouses
                            </p>

                            <div className="warehouse-table-wrapper">
                                <table className="warehouse-table">
                                    <thead>
                                    <tr>
                                        <th>ID</th>
                                        <th>Warehouse</th>
                                        <th>Description</th>
                                        <th>Actions</th>
                                    </tr>
                                    </thead>

                                    <tbody>
                                    {filteredWarehouses.map((warehouse) => (
                                        <tr key={warehouse.id}>
                                            <td>
                                                <span className="warehouse-id">
                                                    #{warehouse.id}
                                                </span>
                                            </td>

                                            <td>
                                                <strong>
                                                    {warehouse.name}
                                                </strong>
                                            </td>

                                            <td>
                                                {warehouse.description ||
                                                    "No description"}
                                            </td>

                                            <td>
                                                <div className="warehouse-actions">
                                                    <button
                                                        type="button"
                                                        disabled={mutationsDisabled}
                                                        onClick={() =>
                                                            startEditing(warehouse)
                                                        }
                                                    >
                                                        Edit
                                                    </button>

                                                    <button
                                                        type="button"
                                                        className="warehouse-delete"
                                                        disabled={mutationsDisabled}
                                                        onClick={() => setWarehouseToDelete(warehouse)}
                                                    >
                                                        {deletingId === warehouse.id
                                                            ? "Deleting..."
                                                            : "Delete"}
                                                    </button>
                                                </div>
                                            </td>
                                        </tr>
                                    ))}
                                    </tbody>
                                </table>
                                {warehouseToDelete && (
                                    <WarehouseDeleteDialog
                                        warehouse={warehouseToDelete}
                                        onCancel={() => setWarehouseToDelete(null)}
                                        onConfirm={() => {
                                            const warehouse = warehouseToDelete;

                                            setWarehouseToDelete(null);

                                            void handleDelete(warehouse);
                                        }}
                                    />
                                )}
                            </div>
                        </>
                    )}
                </section>

                <section className="warehouse-panel">
                    <div className="warehouse-panel-header">
                        <div>
                            <span className="eyebrow">
                                {editingId !== null
                                    ? "EDIT RECORD"
                                    : "NEW RECORD"}
                            </span>

                            <h2>
                                {editingId !== null
                                    ? `Edit warehouse #${editingId}`
                                    : "Add warehouse"}
                            </h2>
                        </div>
                    </div>

                    <form
                        className="warehouse-form"
                        onSubmit={handleSubmit}
                        noValidate
                        aria-busy={saving}
                    >
                        <label htmlFor="warehouse-name">
                            Warehouse name *
                        </label>

                        <input
                            id="warehouse-name"
                            value={name}
                            maxLength={MAX_NAME_LENGTH}
                            disabled={mutationsDisabled}
                            required
                            aria-invalid={Boolean(fieldErrors.name)}
                            aria-describedby={
                                fieldErrors.name
                                    ? "warehouse-name-error warehouse-name-count"
                                    : "warehouse-name-count"
                            }
                            placeholder="e.g. Main Distribution Center"
                            onChange={(event) => {
                                setName(event.target.value);
                                setFieldErrors((previous) => ({
                                    ...previous,
                                    name: undefined,
                                }));
                                setError("");
                                setSuccess("");
                            }}
                        />

                        {fieldErrors.name && (
                            <span
                                id="warehouse-name-error"
                                className="warehouse-field-error"
                                role="alert"
                            >
                                {fieldErrors.name}
                            </span>
                        )}

                        <small
                            id="warehouse-name-count"
                            className="warehouse-character-count"
                        >
                            {name.length}/{MAX_NAME_LENGTH}
                        </small>

                        <label htmlFor="warehouse-description">
                            Description
                        </label>

                        <textarea
                            id="warehouse-description"
                            value={description}
                            maxLength={MAX_DESCRIPTION_LENGTH}
                            disabled={mutationsDisabled}
                            aria-invalid={Boolean(
                                fieldErrors.description
                            )}
                            aria-describedby={
                                fieldErrors.description
                                    ? "warehouse-description-error warehouse-description-count"
                                    : "warehouse-description-count"
                            }
                            rows={5}
                            placeholder="Describe the warehouse..."
                            onChange={(event) => {
                                setDescription(event.target.value);
                                setFieldErrors((previous) => ({
                                    ...previous,
                                    description: undefined,
                                }));
                                setError("");
                                setSuccess("");
                            }}
                        />

                        {fieldErrors.description && (
                            <span
                                id="warehouse-description-error"
                                className="warehouse-field-error"
                                role="alert"
                            >
                                {fieldErrors.description}
                            </span>
                        )}

                        <small
                            id="warehouse-description-count"
                            className="warehouse-character-count"
                        >
                            {description.length}/{MAX_DESCRIPTION_LENGTH}
                        </small>

                        <button
                            className="primary-button"
                            type="submit"
                            disabled={mutationsDisabled}
                        >
                            {saving
                                ? "Saving..."
                                : editingId !== null
                                    ? "Save changes"
                                    : "Create warehouse"}
                        </button>

                        {editingId !== null && (
                            <button
                                type="button"
                                className="warehouse-secondary-btn"
                                disabled={busy}
                                onClick={() => {
                                    resetForm();
                                    setError("");
                                    setSuccess("");
                                }}
                            >
                                Cancel editing
                            </button>
                        )}
                    </form>

                    <p className="warehouse-help">
                        The warehouse name is required.
                        Warehouses with related records
                        cannot be deleted.
                    </p>
                </section>
            </div>
        </div>
    );
}