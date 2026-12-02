
package com.warehouse.picker.algorithm;

import org.junit.jupiter.api.Test;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Locale;
import java.util.ArrayList;

import static com.warehouse.picker.algorithm.RouteOptimizerAdvancedTest.*;

class RouteOptimizerExperiment {

    @Test
    void compareAlgorithmsOnReproducibleLayouts()
            throws Exception {

        var finder = new ShortestPathFinder();

        var optimizer = new RouteOptimizer(finder);

        var baseline = new SShapeRoutePlanner(finder);

        var lines = new ArrayList<String>();

        var pickLines = new ArrayList<String>();

        pickLines.add(
                "aisles,locations_per_aisle,"
                        + "order_size,seed,node_ids"
        );

        lines.add(
                "aisles,locations_per_aisle,"
                        + "storage_locations,order_size,seed,"
                        + "optimized_m,s_shape_m,"
                        + "optimized_kg_m,s_shape_kg_m,"
                        + "optimized_ms,s_shape_ms"
        );

        long firstSeed = Long.getLong(
                "route.experiment.firstSeed",
                201L
        );

        int orderCount = Integer.getInteger(
                "route.experiment.orderCount",
                10
        );

        if (firstSeed < 1
                || orderCount < 1
                || orderCount > 1000
                || firstSeed > Long.MAX_VALUE - orderCount) {

            throw new IllegalArgumentException(
                    "Invalid experiment seed or order count"
            );
        }

        int[][] configurations = {
                {4, 10, 5},
                {4, 10, 10},
                {8, 15, 10},
                {8, 15, 25},
                {12, 25, 25},
                {12, 25, 50}
        };

        var warmup = layout(4, 10);

        for (int i = 0; i < 3; i++) {

            var picks = randomPicks(
                    warmup,
                    10,
                    -100 - i
            );

            optimizer.optimize(
                    warmup.start(),
                    warmup.end(),
                    picks,
                    warmup.nodes(),
                    warmup.edges()
            );

            baseline.plan(
                    warmup.start(),
                    warmup.end(),
                    picks,
                    warmup.nodes(),
                    warmup.edges()
            );
        }

        for (int[] c : configurations) {

            var warehouse = layout(c[0], c[1]);

            for (long seed = firstSeed;
                 seed < firstSeed + orderCount;
                 seed++) {

                var picks = randomPicks(
                        warehouse,
                        c[2],
                        seed
                );

                pickLines.add(
                        c[0] + ","
                                + c[1] + ","
                                + c[2] + ","
                                + seed + ","
                                + picks.stream()
                                .map(p -> p.nodeId().toString())
                                .collect(
                                        java.util.stream.Collectors
                                                .joining(";")
                                )
                );

                RouteOptimizer.RouteResult optimized;

                RouteOptimizer.RouteResult sShape;

                long optimizedNs;

                long baselineNs;

                if (seed % 2 == 0) {

                    long t = System.nanoTime();

                    sShape = baseline.plan(
                            warehouse.start(),
                            warehouse.end(),
                            picks,
                            warehouse.nodes(),
                            warehouse.edges()
                    );

                    baselineNs = System.nanoTime() - t;

                    t = System.nanoTime();

                    optimized = optimizer.optimize(
                            warehouse.start(),
                            warehouse.end(),
                            picks,
                            warehouse.nodes(),
                            warehouse.edges()
                    );

                    optimizedNs = System.nanoTime() - t;

                } else {

                    long t = System.nanoTime();

                    optimized = optimizer.optimize(
                            warehouse.start(),
                            warehouse.end(),
                            picks,
                            warehouse.nodes(),
                            warehouse.edges()
                    );

                    optimizedNs = System.nanoTime() - t;

                    t = System.nanoTime();

                    sShape = baseline.plan(
                            warehouse.start(),
                            warehouse.end(),
                            picks,
                            warehouse.nodes(),
                            warehouse.edges()
                    );

                    baselineNs = System.nanoTime() - t;
                }

                assertValid(
                        optimized,
                        picks,
                        warehouse.start(),
                        warehouse.end(),
                        warehouse.nodes(),
                        warehouse.edges()
                );

                assertValid(
                        sShape,
                        picks,
                        warehouse.start(),
                        warehouse.end(),
                        warehouse.nodes(),
                        warehouse.edges()
                );

                lines.add(
                        String.format(
                                Locale.ROOT,
                                "%d,%d,%d,%d,%d,%s,%s,%s,%s,%.3f,%.3f",
                                c[0],
                                c[1],
                                c[0] * c[1],
                                c[2],
                                seed,
                                optimized.totalDistanceM()
                                        .toPlainString(),
                                sShape.totalDistanceM()
                                        .toPlainString(),
                                optimized.loadDistanceKgM()
                                        .toPlainString(),
                                sShape.loadDistanceKgM()
                                        .toPlainString(),
                                optimizedNs / 1_000_000.0,
                                baselineNs / 1_000_000.0
                        )
                );
            }
        }

        Path output = Path.of(
                "target",
                "route-experiment-"
                        + firstSeed
                        + "-"
                        + orderCount
                        + ".csv"
        );

        Files.createDirectories(output.getParent());

        Files.write(output, lines);

        Path pickOutput = Path.of(
                "target",
                "route-experiment-"
                        + firstSeed
                        + "-"
                        + orderCount
                        + "-picks.csv"
        );

        Files.write(pickOutput, pickLines);

        System.out.println(
                "Experiment results: "
                        + output.toAbsolutePath()
        );
    }
}
