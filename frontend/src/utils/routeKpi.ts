export function percentImprovement(
    optimized: number,
    baseline: number
): number | null {
    if (
        !Number.isFinite(optimized) ||
        !Number.isFinite(baseline) ||
        optimized < 0 ||
        baseline <= 0
    ) {
        return null;
    }

    return ((baseline - optimized) / baseline) * 100;
}

export function kpiStatus(
    improvement: number | null,
    target: number
): string {
    if (
        improvement === null ||
        !Number.isFinite(improvement)
    ) {
        return "Not available";
    }

    const tolerance =
        8 * Number.EPSILON * Math.max(100, Math.abs(target));

    return improvement + tolerance >= target
        ? "Target achieved"
        : "Target not achieved";
}
