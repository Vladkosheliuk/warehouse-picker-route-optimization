import {useState} from "react";
import type {FormEvent} from "react";
import type {WarehouseMap} from "../types/warehouseMap";
import {DEFAULT_LAYOUT, generateWarehouseLayout} from "../utils/generateWarehouseLayout";
import "./WarehouseLayoutGenerator.css";

interface Props {
    validateMap: (value: unknown) => WarehouseMap;
    onPreview: (map: WarehouseMap) => void;
    onCancel: () => void;
}

export default function WarehouseLayoutGenerator({validateMap, onPreview, onCancel}: Props) {
    const [aisles, setAisles] = useState(String(DEFAULT_LAYOUT.aisles));
    const [locations, setLocations] = useState(String(DEFAULT_LAYOUT.locationsPerAisle));
    const [aisleSpacing, setAisleSpacing] = useState(String(DEFAULT_LAYOUT.aisleSpacing));
    const [locationSpacing, setLocationSpacing] = useState(String(DEFAULT_LAYOUT.locationSpacing));
    const [exitSide, setExitSide] = useState<"front" | "back">(DEFAULT_LAYOUT.exitSide);
    const [error, setError] = useState("");
    const options = {
        aisles: Number(aisles), locationsPerAisle: Number(locations),
        aisleSpacing: Number(aisleSpacing), locationSpacing: Number(locationSpacing), exitSide
    };
    let map: WarehouseMap | null = null;
    let validationError = "";
    try {
        map = generateWarehouseLayout(options);
    } catch (cause) {
        validationError = cause instanceof Error ? cause.message : "Invalid layout parameters.";
    }

    function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        setError("");
        try {
            onPreview(validateMap(generateWarehouseLayout(options)));
        } catch (cause) {
            setError(cause instanceof Error ? cause.message : "Cannot generate map.");
        }
    }

    return (
        <section className="warehouse-map-panel layout-generator">
            <div className="warehouse-map-header">
                <div><span className="eyebrow">AUTOMATIC LAYOUT</span><h2>Warehouse Layout Generator</h2></div>
                <button type="button" className="warehouse-map-secondary warehouse-map-refresh"
                        onClick={onCancel}>Cancel generator
                </button>
            </div>
            <p className="warehouse-map-help">Generate parallel picking aisles linked by front and rear cross-aisles.
                Distances represent walking paths in metres.</p>
            <form onSubmit={submit} noValidate onChange={() => setError("")}>
                <div className="layout-generator-fields">
                    <label>Number of aisles<input type="number" min="1" max="50" step="1" value={aisles}
                                                  onChange={(e) => setAisles(e.target.value)}/></label>
                    <label>Locations per aisle<input type="number" min="1" max="100" step="1" value={locations}
                                                     onChange={(e) => setLocations(e.target.value)}/></label>
                    <label>Aisle spacing (m)<input type="number" min="0.1" max="100" step="0.01" value={aisleSpacing}
                                                   onChange={(e) => setAisleSpacing(e.target.value)}/><small>Centre-to-centre
                        distance between aisles, not clear walkway width.</small></label>
                    <label>Location spacing (m)<input type="number" min="0.1" max="100" step="0.01"
                                                      value={locationSpacing}
                                                      onChange={(e) => setLocationSpacing(e.target.value)}/></label>
                    <label>Exit position<select value={exitSide}
                                                onChange={(e) => setExitSide(e.target.value === "front" ? "front" : "back")}>
                        <option value="back">Opposite cross-aisle</option>
                        <option value="front">Same cross-aisle as entrance</option>
                    </select></label>
                </div>
                {map && <div className="layout-generator-summary" aria-live="polite">
                    <div><small>Storage locations</small><strong>{options.aisles * options.locationsPerAisle}</strong>
                    </div>
                    <div><small>Total nodes</small><strong>{map.nodes.length}</strong></div>
                    <div><small>Connections</small><strong>{map.edges.length}</strong></div>
                    <div><small>Model width ×
                        length</small><strong>{Number(((options.aisles + 1) * options.aisleSpacing).toFixed(2))} × {Number(((options.locationsPerAisle + 1) * options.locationSpacing).toFixed(2))} m</strong>
                    </div>
                </div>}
                {(validationError || error) &&
                    <p className="warehouse-map-alert error" role="alert">{validationError || error}</p>}
                <p className="warehouse-map-help">This creates a standard graph model, not a measured floor plan. Verify
                    the dimensions and connectivity before importing. All paths are bidirectional.</p>
                <button type="submit" className="primary-button warehouse-map-button" disabled={!map}>Generate preview
                </button>
            </form>
        </section>
    );
}
