
package com.warehouse.picker.algorithm;

import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.util.*;

import static com.warehouse.picker.algorithm.RouteOptimizerAdvancedTest.*;
import static org.junit.jupiter.api.Assertions.*;

class InventoryRouteOptimizerTest {

    private final RouteOptimizer optimizer =
            new RouteOptimizer(new ShortestPathFinder());

    @Test
    void selectsCloserStock() {

        var start = node(1, 0, 0);
        var far = node(2, 0, 10);
        var near = node(3, 4, 0);
        var exit = node(4, 5, 0);

        var nodes = List.of(
                start, far, near, exit
        );

        var edges = List.of(
                edge(start, far, 10, true),
                edge(start, near, 4, true),
                edge(near, exit, 1, true)
        );

        var fixed = List.of(
                pick(2, 100, 10)
        );

        var stock = List.of(
                pick(2, 100, 10),
                pick(3, 100, 10)
        );

        var result = optimizer.optimizeInventory(
                1L,
                4L,
                fixed,
                stock,
                nodes,
                edges
        );

        assertEquals(
                5.0,
                result.totalDistanceM().doubleValue(),
                1e-9
        );

        assertEquals(
                10.0,
                result.loadDistanceKgM().doubleValue(),
                1e-9
        );

        assertValid(
                result,
                List.of(pick(3, 100, 10)),
                1L,
                4L,
                nodes,
                edges
        );
    }

    @Test
    void splitsQuantity() {

        var layout = layout(4, 10);

        var a = layout.storageIds().get(0);
        var b = layout.storageIds().get(1);
        var c = layout.storageIds().get(20);

        var fixed = List.of(
                new RouteOptimizer.PickLocation(
                        a, 100L, 2, BigDecimal.ONE
                ),
                new RouteOptimizer.PickLocation(
                        c, 100L, 3, BigDecimal.ONE
                )
        );

        var stock = List.of(
                fixed.get(0),
                fixed.get(1),
                new RouteOptimizer.PickLocation(
                        b, 100L, 3, BigDecimal.ONE
                )
        );

        var result = optimizer.optimizeInventory(
                layout.start(),
                layout.end(),
                fixed,
                stock,
                layout.nodes(),
                layout.edges()
        );

        validateInventory(
                result, fixed, stock, layout
        );
    }

    @Test
    void preservesFixedRoute() {

        var layout = layout(4, 10);

        var fixed = randomPicks(layout, 5, 9);

        assertEquals(
                optimizer.optimize(
                        layout.start(),
                        layout.end(),
                        fixed,
                        layout.nodes(),
                        layout.edges()
                ),
                optimizer.optimizeInventory(
                        layout.start(),
                        layout.end(),
                        fixed,
                        fixed,
                        layout.nodes(),
                        layout.edges()
                )
        );
    }

    @Test
    void avoidsUnreachableAlternative() {

        var start = node(1, 0, 0);
        var a = node(2, 2, 0);
        var b = node(3, 4, 0);
        var exit = node(4, 6, 0);

        var nodes = List.of(
                start, a, b, exit
        );

        var edges = List.of(
                edge(start, a, 2, false),
                edge(a, exit, 4, false),
                edge(start, b, 1, false)
        );

        var fixed = List.of(
                pick(2, 100, 10)
        );

        var result = optimizer.optimizeInventory(
                1L,
                4L,
                fixed,
                List.of(
                        fixed.getFirst(),
                        pick(3, 100, 10)
                ),
                nodes,
                edges
        );

        assertValid(
                result,
                fixed,
                1L,
                4L,
                nodes,
                edges
        );
    }

    @Test
    void neverRecommendsRegressionAgainstFeasibleBaseline() {

        var base = new RouteOptimizer.RouteResult(
                List.of(),
                BigDecimal.TEN,
                BigDecimal.TEN,
                List.of()
        );

        var longer = new RouteOptimizer.RouteResult(
                List.of(),
                BigDecimal.valueOf(11),
                BigDecimal.ONE,
                List.of()
        );

        var heavier = new RouteOptimizer.RouteResult(
                List.of(),
                BigDecimal.ONE,
                BigDecimal.valueOf(11),
                List.of()
        );

        var better = new RouteOptimizer.RouteResult(
                List.of(),
                BigDecimal.ONE,
                BigDecimal.ONE,
                List.of()
        );

        assertEquals(
                base,
                RouteRecommendation.choose(base, longer)
        );

        assertEquals(
                base,
                RouteRecommendation.choose(base, heavier)
        );

        assertEquals(
                better,
                RouteRecommendation.choose(base, better)
        );

        assertEquals(
                better,
                RouteRecommendation.choose(null, better)
        );
    }

    static void validateInventory(
            RouteOptimizer.RouteResult result,
            List<RouteOptimizer.PickLocation> fixed,
            List<RouteOptimizer.PickLocation> stock,
            Layout layout
    ) {
        Map<Long, Integer> required = new HashMap<>();
        Map<Long, Integer> collected = new HashMap<>();
        Map<String, Integer> available = new HashMap<>();
        Map<Long, BigDecimal> weights = new HashMap<>();

        for (var p : fixed) {

            required.merge(
                    p.productId(),
                    p.quantity(),
                    Integer::sum
            );
        }

        for (var p : stock) {

            available.put(
                    p.nodeId() + ":" + p.productId(),
                    p.quantity()
            );

            weights.put(
                    p.productId(),
                    p.unitWeightKg()
            );
        }

        var actual =
                new ArrayList<RouteOptimizer.PickLocation>();

        for (var s : result.stops()) {

            if (s.productId() == null) {
                continue;
            }

            collected.merge(
                    s.productId(),
                    s.quantity(),
                    Integer::sum
            );

            String key =
                    s.nodeId() + ":" + s.productId();

            int left = available.getOrDefault(key, 0)
                    - s.quantity();

            assertTrue(left >= 0);

            available.put(key, left);

            actual.add(
                    new RouteOptimizer.PickLocation(
                            s.nodeId(),
                            s.productId(),
                            s.quantity(),
                            weights.get(s.productId())
                    )
            );
        }

        assertEquals(required, collected);

        assertValid(
                result,
                actual,
                layout.start(),
                layout.end(),
                layout.nodes(),
                layout.edges()
        );
    }
}
