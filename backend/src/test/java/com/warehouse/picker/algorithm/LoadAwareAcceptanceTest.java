package com.warehouse.picker.algorithm;

import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.util.List;

import static com.warehouse.picker.algorithm.RouteOptimizerAdvancedTest.*;
import static org.junit.jupiter.api.Assertions.*;

class LoadAwareAcceptanceTest {

    @Test
    void collectsLightProductBeforeHeavyProductUnderEqualConditions() {

        var entrance = node(1, 0, 0);
        var heavy = node(2, 1, 1);
        var light = node(3, -1, 1);
        var exit = node(4, 0, 2);

        var nodes = List.of(
                entrance,
                heavy,
                light,
                exit
        );

        var edges = List.of(
                edge(entrance, heavy, 1, true),
                edge(entrance, light, 1, true),
                edge(heavy, light, 2, true),
                edge(heavy, exit, 1, true),
                edge(light, exit, 1, true)
        );

        var picks = List.of(
                pick(2, 12, 12),
                pick(3, 1, 1)
        );

        var optimizer = new RouteOptimizer(
                new ShortestPathFinder()
        );

        var result = optimizer.optimize(
                1L,
                4L,
                picks,
                nodes,
                edges
        );

        assertEquals(
                1L,
                result.stops().getFirst().productId()
        );

        assertEquals(
                12L,
                result.stops().get(1).productId()
        );

        assertEquals(
                0,
                result.totalDistanceM()
                        .compareTo(new BigDecimal("4"))
        );

        assertEquals(
                0,
                result.loadDistanceKgM()
                        .compareTo(new BigDecimal("15"))
        );

        assertTrue(
                result.loadDistanceKgM()
                        .compareTo(new BigDecimal("37")) < 0
        );

        assertValid(
                result,
                picks,
                1L,
                4L,
                nodes,
                edges
        );
    }
}
