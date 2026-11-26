import { useEffect, useRef } from "react";
import type { Warehouse } from "../types/warehouse";

interface Props {
    warehouse: Warehouse;
    onCancel: () => void;
    onConfirm: () => void;
}

export default function WarehouseDeleteDialog({
                                                  warehouse,
                                                  onCancel,
                                                  onConfirm,
                                              }: Props) {
    const dialogRef = useRef<HTMLDialogElement>(null);
    const cancelButtonRef = useRef<HTMLButtonElement>(null);

    useEffect(() => {
        const dialog = dialogRef.current;

        if (!dialog) {
            return;
        }

        dialog.showModal();
        cancelButtonRef.current?.focus();

        return () => {
            if (dialog.open) {
                dialog.close();
            }
        };
    }, []);

    function handleCancel() {
        dialogRef.current?.close();
        onCancel();
    }

    function handleConfirm() {
        dialogRef.current?.close();
        onConfirm();
    }

    return (
        <dialog
            ref={dialogRef}
            className="warehouse-delete-dialog"
            aria-labelledby="warehouse-delete-title"
            aria-describedby="warehouse-delete-description"
            onCancel={(event) => {
                event.preventDefault();
                handleCancel();
            }}
        >
            <div className="warehouse-dialog-icon">
                !
            </div>

            <h2 id="warehouse-delete-title">
                Delete warehouse?
            </h2>

            <p id="warehouse-delete-description">
                Are you sure you want to delete this warehouse?
            </p>

            <div className="warehouse-dialog-details">
                <span>Warehouse #{warehouse.id}</span>
                <strong>{warehouse.name}</strong>
            </div>

            <p className="warehouse-dialog-warning">
                This action cannot be undone. Warehouses
                with related records cannot be deleted.
            </p>

            <div className="warehouse-dialog-actions">
                <button
                    ref={cancelButtonRef}
                    type="button"
                    className="warehouse-dialog-cancel"
                    onClick={handleCancel}
                >
                    Cancel
                </button>

                <button
                    type="button"
                    className="warehouse-dialog-confirm"
                    onClick={handleConfirm}
                >
                    Delete warehouse
                </button>
            </div>
        </dialog>
    );
}