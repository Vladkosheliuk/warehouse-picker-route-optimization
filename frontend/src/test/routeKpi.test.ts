import { describe, expect, it } from "vitest";
import {
    kpiStatus,
    percentImprovement,
} from "../utils/routeKpi";

describe("Route KPI evaluation", () => {
    it("passes the exact distance threshold", () => {
        expect(
            kpiStatus(percentImprovement(90, 100), 10)
        ).toBe("Target achieved");

        expect(
            kpiStatus(percentImprovement(0.9, 1), 10)
        ).toBe("Target achieved");
    });

    it("passes the exact load-distance threshold", () => {
        expect(
            kpiStatus(percentImprovement(95, 100), 5)
        ).toBe("Target achieved");
    });

    it("rejects improvements below the target", () => {
        expect(
            kpiStatus(percentImprovement(90.001, 100), 10)
        ).toBe("Target not achieved");
    });

    it("fails equal and worse routes", () => {
        expect(
            kpiStatus(percentImprovement(100, 100), 10)
        ).toBe("Target not achieved");

        expect(
            kpiStatus(percentImprovement(120, 100), 5)
        ).toBe("Target not achieved");
    });

    it("handles unavailable measurements", () => {
        expect(
            kpiStatus(null, 10)
        ).toBe("Not available");

        expect(
            kpiStatus(percentImprovement(0, 0), 5)
        ).toBe("Not available");

        expect(
            percentImprovement(Number.NaN, 100)
        ).toBeNull();
    });
});
