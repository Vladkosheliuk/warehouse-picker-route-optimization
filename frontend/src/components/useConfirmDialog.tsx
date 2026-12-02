import { useEffect, useId, useRef, useState } from "react";

import "./ConfirmDialog.css";

interface ConfirmOptions {
    title: string;
    message: string;
    confirmLabel?: string;
    cancelLabel?: string;
    tone?: "normal" | "warning";
}

export function useConfirmDialog() {
    const [options, setOptions] = useState<ConfirmOptions | null>(null);
    const dialogRef = useRef<HTMLDialogElement>(null);
    const pending = useRef<((confirmed: boolean) => void) | null>(null);
    const titleId = useId();
    const descriptionId = useId();

    function confirm(nextOptions: ConfirmOptions): Promise<boolean> {
        if (pending.current) {
            return Promise.resolve(false);
        }

        return new Promise<boolean>((resolve) => {
            pending.current = resolve;
            setOptions(nextOptions);
        });
    }

    function finish(confirmed: boolean) {
        const resolve = pending.current;
        pending.current = null;

        if (dialogRef.current?.open) {
            dialogRef.current.close();
        }

        setOptions(null);
        resolve?.(confirmed);
    }

    useEffect(() => {
        const dialog = dialogRef.current;

        if (options && dialog && !dialog.open) {
            dialog.showModal();
            dialog.querySelector<HTMLButtonElement>(".pcd-cancel")?.focus();
        }
    }, [options]);

    useEffect(() => {
        return () => {
            pending.current?.(false);
            pending.current = null;
        };
    }, []);

    const confirmationDialog = (
        <dialog
            ref={dialogRef}
            className="pcd-dialog"
            aria-labelledby={titleId}
            aria-describedby={descriptionId}
            onCancel={(event) => {
                event.preventDefault();
                finish(false);
            }}
        >
            {options && (
                <div className="pcd-content">
                    <div
                        className={`pcd-icon ${
                            options.tone === "warning"
                                ? "pcd-icon-warning"
                                : ""
                        }`}
                        aria-hidden="true"
                    >
                        {options.tone === "warning" ? "!" : "✓"}
                    </div>

                    <h2 id={titleId}>{options.title}</h2>

                    <p id={descriptionId}>{options.message}</p>

                    <div className="pcd-actions">
                        <button
                            type="button"
                            className="pcd-cancel"
                            autoFocus
                            onClick={() => finish(false)}
                        >
                            {options.cancelLabel ?? "Cancel"}
                        </button>

                        <button
                            type="button"
                            className="pcd-confirm"
                            onClick={() => finish(true)}
                        >
                            {options.confirmLabel ?? "Confirm"}
                        </button>
                    </div>
                </div>
            )}
        </dialog>
    );

    return { confirm, confirmationDialog };
}
