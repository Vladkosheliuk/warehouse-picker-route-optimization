package com.warehouse.picker.algorithm;

public final class RouteRecommendation {

    private RouteRecommendation() {
    }

    public enum Source {
        OPTIMIZED,
        S_SHAPE
    }

    public record Decision(
            RouteOptimizer.RouteResult route,
            Source source
    ) {
    }

    public static boolean noRegression(
            RouteOptimizer.RouteResult baseline,
            RouteOptimizer.RouteResult candidate
    ) {
        return candidate != null
                && (baseline == null
                || (candidate.totalDistanceM()
                .compareTo(baseline.totalDistanceM()) <= 0
                && candidate.loadDistanceKgM()
                .compareTo(baseline.loadDistanceKgM()) <= 0));
    }

    public static Decision decide(
            RouteOptimizer.RouteResult baseline,
            RouteOptimizer.RouteResult candidate
    ) {
        if (noRegression(baseline, candidate)
                && (baseline == null
                || candidate.totalDistanceM()
                .compareTo(baseline.totalDistanceM()) < 0
                || candidate.loadDistanceKgM()
                .compareTo(baseline.loadDistanceKgM()) < 0)) {

            return new Decision(
                    candidate,
                    Source.OPTIMIZED
            );
        }

        return new Decision(
                baseline,
                Source.S_SHAPE
        );
    }

    public static RouteOptimizer.RouteResult choose(
            RouteOptimizer.RouteResult baseline,
            RouteOptimizer.RouteResult candidate
    ) {
        return decide(baseline, candidate).route();
    }
}