
package com.warehouse.picker.algorithm;

import org.junit.jupiter.api.Test;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.*;

import static com.warehouse.picker.algorithm.RouteOptimizerAdvancedTest.*;
import static com.warehouse.picker.algorithm.InventoryRouteOptimizerTest.validateInventory;
import static org.junit.jupiter.api.Assertions.assertTrue;

class InventoryRouteExperiment {

    @Test
    void compareIdenticalOrdersAndStock()
            throws Exception {

        var finder = new ShortestPathFinder();

        var optimizer = new RouteOptimizer(finder);

        var baseline = new SShapeRoutePlanner(finder);

        long firstSeed = Long.getLong(
                "route.inventory.firstSeed",
                401L
        );

        int count = Integer.getInteger(
                "route.inventory.orderCount",
                10
        );

        if (count < 1
                || count > 100
                || firstSeed < 1
                || firstSeed > Long.MAX_VALUE - count) {

            throw new IllegalArgumentException(
                    "Invalid experiment range"
            );
        }

        var lines = new ArrayList<String>();

        lines.add(
                "aisles,locations_per_aisle,"
                        + "order_size,locations_per_sku,seed,"
                        + "optimized_m,s_shape_m,"
                        + "optimized_kg_m,s_shape_kg_m,"
                        + "optimized_ms,s_shape_ms"
        );

        int[][] configs = {
                {4, 10, 5},
                {4, 10, 10},
                {8, 15, 10},
                {8, 15, 25},
                {12, 25, 25},
                {12, 25, 50}
        };

        var warm = layout(4, 10);

        var wp = randomPicks(warm, 10, 100);

        optimizer.optimizeInventory(
                warm.start(),
                warm.end(),
                wp,
                wp,
                warm.nodes(),
                warm.edges()
        );

        baseline.plan(
                warm.start(),
                warm.end(),
                wp,
                warm.nodes(),
                warm.edges()
        );

        for (int[] c : configs) {

            var layout = layout(c[0], c[1]);

            for (int copies : new int[]{1, 2, 3}) {

                for (long seed = firstSeed;
                     seed < firstSeed + count;
                     seed++) {

                    var order = randomPicks(
                            layout,
                            c[2],
                            seed
                    );

                    var stock =
                            new ArrayList<RouteOptimizer.PickLocation>();

                    var fixed =
                            new ArrayList<RouteOptimizer.PickLocation>();

                    Random random = new Random(
                            seed ^ 0x523EB1L
                    );

                    for (var pick : order) {

                        var ids = new TreeSet<Long>();

                        ids.add(pick.nodeId());

                        while (ids.size() < copies) {

                            ids.add(
                                    layout.storageIds().get(
                                            random.nextInt(
                                                    layout.storageIds()
                                                            .size()
                                            )
                                    )
                            );
                        }

                        for (long id : ids) {

                            stock.add(
                                    new RouteOptimizer.PickLocation(
                                            id,
                                            pick.productId(),
                                            pick.quantity(),
                                            pick.unitWeightKg()
                                    )
                            );
                        }

                        fixed.add(
                                new RouteOptimizer.PickLocation(
                                        ids.first(),
                                        pick.productId(),
                                        pick.quantity(),
                                        pick.unitWeightKg()
                                )
                        );
                    }

                    long t = System.nanoTime();

                    var sShape = baseline.plan(
                            layout.start(),
                            layout.end(),
                            fixed,
                            layout.nodes(),
                            layout.edges()
                    );

                    long baselineNs =
                            System.nanoTime() - t;

                    t = System.nanoTime();

                    var result =
                            optimizer.optimizeInventory(
                                    layout.start(),
                                    layout.end(),
                                    fixed,
                                    stock,
                                    layout.nodes(),
                                    layout.edges()
                            );

                    long optimizedNs =
                            System.nanoTime() - t;

                    result = RouteRecommendation.choose(
                            sShape,
                            result
                    );

                    validateInventory(
                            result,
                            fixed,
                            stock,
                            layout
                    );

                    assertTrue(
                            RouteRecommendation.noRegression(
                                    sShape,
                                    result
                            )
                    );

                    assertValid(
                            sShape,
                            fixed,
                            layout.start(),
                            layout.end(),
                            layout.nodes(),
                            layout.edges()
                    );

                    lines.add(
                            String.format(
                                    Locale.ROOT,
                                    "%d,%d,%d,%d,%d,%s,%s,%s,%s,%.3f,%.3f",
                                    c[0],
                                    c[1],
                                    c[2],
                                    copies,
                                    seed,
                                    result.totalDistanceM()
                                            .toPlainString(),
                                    sShape.totalDistanceM()
                                            .toPlainString(),
                                    result.loadDistanceKgM()
                                            .toPlainString(),
                                    sShape.loadDistanceKgM()
                                            .toPlainString(),
                                    optimizedNs / 1e6,
                                    baselineNs / 1e6
                            )
                    );
                }
            }
        }

        Path output = Path.of(
                "target",
                "inventory-route-experiment-"
                        + firstSeed
                        + "-"
                        + count
                        + ".csv"
        );

        Files.createDirectories(
                output.getParent()
        );

        Files.write(output, lines);

        System.out.println(
                "Experiment results: "
                        + output.toAbsolutePath()
        );
    }
}
