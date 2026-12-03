package com.warehouse.picker.algorithm;

import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

class RouteRecommendationTest {

    @Test
    void shouldPreferSShapeWhenMetricsAreEqual() {
        var baseline = route("80", "625");
        var candidate = route("80.00", "625.00");

        var decision = RouteRecommendation.decide(
                baseline, candidate
        );

        assertSame(baseline, decision.route());
        assertEquals(
                RouteRecommendation.Source.S_SHAPE,
                decision.source()
        );
    }

    @Test
    void shouldPreferOptimizedWhenDistanceIsReduced() {
        var baseline = route("80", "625");
        var candidate = route("70", "625");

        var decision = RouteRecommendation.decide(
                baseline, candidate
        );

        assertSame(candidate, decision.route());
        assertEquals(
                RouteRecommendation.Source.OPTIMIZED,
                decision.source()
        );
    }

    @Test
    void shouldPreferOptimizedWhenLoadDistanceIsReduced() {
        var baseline = route("80", "625");
        var candidate = route("80", "500");

        var decision = RouteRecommendation.decide(
                baseline, candidate
        );

        assertSame(candidate, decision.route());
        assertEquals(
                RouteRecommendation.Source.OPTIMIZED,
                decision.source()
        );
    }

    @Test
    void shouldRejectIncreasedWalkingDistance() {
        var baseline = route("80", "625");
        var candidate = route("90", "500");

        assertSame(
                baseline,
                RouteRecommendation.choose(baseline, candidate)
        );
    }

    @Test
    void shouldRejectIncreasedLoadDistance() {
        var baseline = route("80", "625");
        var candidate = route("70", "700");

        assertSame(
                baseline,
                RouteRecommendation.choose(baseline, candidate)
        );
    }

    @Test
    void shouldPreferOptimizedWhenBaselineIsUnavailable() {
        var candidate = route("80", "625");

        var decision = RouteRecommendation.decide(
                null, candidate
        );

        assertSame(candidate, decision.route());
        assertEquals(
                RouteRecommendation.Source.OPTIMIZED,
                decision.source()
        );
    }

    @Test
    void shouldPreferSShapeWhenCandidateIsUnavailable() {
        var baseline = route("80", "625");

        var decision = RouteRecommendation.decide(
                baseline, null
        );

        assertSame(baseline, decision.route());
        assertEquals(
                RouteRecommendation.Source.S_SHAPE,
                decision.source()
        );
    }

    private RouteOptimizer.RouteResult route(
            String distance,
            String loadDistance
    ) {
        return new RouteOptimizer.RouteResult(
                List.of(),
                new BigDecimal(distance),
                new BigDecimal(loadDistance),
                List.of(1L, 2L)
        );
    }
}