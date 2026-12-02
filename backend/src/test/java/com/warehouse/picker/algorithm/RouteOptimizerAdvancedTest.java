
package com.warehouse.picker.algorithm;

import com.warehouse.picker.entity.WarehouseEdge;
import com.warehouse.picker.entity.WarehouseNode;
import org.junit.jupiter.api.Test;

import java.lang.reflect.Field;
import java.math.BigDecimal;
import java.util.*;

import static org.junit.jupiter.api.Assertions.*;

class RouteOptimizerAdvancedTest {

    private final ShortestPathFinder finder =
            new ShortestPathFinder();

    private final RouteOptimizer optimizer =
            new RouteOptimizer(finder);

    @Test
    void shouldReduceLoadByConsideringTheWholeRoute() {
        var start = node(1, 0, 0);
        var heavy = node(2, 1, 0);
        var light = node(3, 3, 0);
        var exit = node(4, 4, 0);

        var nodes = List.of(start, heavy, light, exit);

        var edges = List.of(
                edge(start, heavy, 1, true),
                edge(start, light, 3, true),
                edge(heavy, light, 3, true),
                edge(heavy, exit, 1, true),
                edge(light, exit, 3, true)
        );

        var picks = List.of(
                pick(2, 10, 20),
                pick(3, 11, 1)
        );

        var result = optimizer.optimize(
                1L, 4L, picks, nodes, edges
        );

        assertEquals(
                11L,
                result.stops().getFirst().productId()
        );

        decimalEquals("7", result.totalDistanceM());
        decimalEquals("24", result.loadDistanceKgM());

        assertValid(
                result, picks, 1L, 4L, nodes, edges
        );
    }

    @Test
    void shouldCollectProductsAtSameLocationWithoutExtraDistance() {
        var start = node(1, 0, 0);
        var storage = node(2, 0, 2);
        var exit = node(3, 0, 5);

        var nodes = List.of(start, storage, exit);

        var edges = List.of(
                edge(start, storage, 2, true),
                edge(storage, exit, 3, true)
        );

        var picks = List.of(
                pick(2, 10, 5),
                pick(2, 11, 7)
        );

        var result = optimizer.optimize(
                1L, 3L, picks, nodes, edges
        );

        decimalEquals("5", result.totalDistanceM());
        decimalEquals("36", result.loadDistanceKgM());

        decimalEquals(
                "0",
                result.stops().get(1)
                        .distanceFromPreviousM()
        );

        assertValid(
                result, picks, 1L, 3L, nodes, edges
        );
    }

    @Test
    void shouldRespectDirectedEdges() {
        var start = node(1, 0, 0);
        var first = node(2, 0, 2);
        var second = node(3, 0, 4);
        var exit = node(4, 0, 6);

        var nodes = List.of(start, first, second, exit);

        var edges = List.of(
                edge(start, first, 2, false),
                edge(first, second, 2, false),
                edge(second, exit, 2, false),
                edge(start, second, 1, false)
        );

        var picks = List.of(
                pick(3, 11, 1),
                pick(2, 10, 10)
        );

        var result = optimizer.optimize(
                1L, 4L, picks, nodes, edges
        );

        assertEquals(
                List.of(1L, 2L, 3L, 4L),
                result.fullPathNodeIds()
        );

        assertValid(
                result, picks, 1L, 4L, nodes, edges
        );
    }

    @Test
    void shouldMatchBruteForceMinimumForSmallOrder() {
        var layout = layout(4, 10);

        var picks = randomPicks(layout, 5, 42);

        var result = optimizer.optimize(
                layout.start(),
                layout.end(),
                picks,
                layout.nodes(),
                layout.edges()
        );

        double expected = bruteForce(
                new ArrayList<>(picks),
                0,
                layout,
                RouteOptimizer.LOAD_WEIGHT
        );

        assertEquals(
                expected,
                objective(result, picks),
                1e-8
        );

        assertValid(
                result,
                picks,
                layout.start(),
                layout.end(),
                layout.nodes(),
                layout.edges()
        );
    }

    @Test
    void shouldBuildDeterministicValidRouteForLargeOrder() {
        var layout = layout(8, 15);

        var picks = randomPicks(layout, 25, 42);

        var result = optimizer.optimize(
                layout.start(),
                layout.end(),
                picks,
                layout.nodes(),
                layout.edges()
        );

        var reversed = new ArrayList<>(picks);

        Collections.reverse(reversed);

        var second = optimizer.optimize(
                layout.start(),
                layout.end(),
                reversed,
                layout.nodes(),
                layout.edges()
        );

        assertEquals(result, second);

        assertValid(
                result,
                picks,
                layout.start(),
                layout.end(),
                layout.nodes(),
                layout.edges()
        );
    }

    @Test
    void shouldMatchDistanceMinimumWhenLoadWeightIsZero() {
        var layout = layout(4, 10);

        var picks = randomPicks(layout, 5, 43);

        var result = optimizer.optimizeWithWeight(
                layout.start(),
                layout.end(),
                picks,
                layout.nodes(),
                layout.edges(),
                0.0
        );

        double expected = bruteForce(
                new ArrayList<>(picks),
                0,
                layout,
                0.0
        );

        assertEquals(
                expected,
                result.totalDistanceM().doubleValue(),
                1e-8
        );

        assertValid(
                result,
                picks,
                layout.start(),
                layout.end(),
                layout.nodes(),
                layout.edges()
        );
    }

    @Test
    void shouldHandleLargeDirectedWarehouseWithoutAisleCoordinates() {

        List<WarehouseNode> nodes = new ArrayList<>();
        List<WarehouseEdge> edges = new ArrayList<>();

        List<RouteOptimizer.PickLocation> picks =
                new ArrayList<>();

        for (int i = 1; i <= 22; i++) {

            var node = node(i, 23 - i, i % 3);

            node.setXCoordinate(null);
            node.setYCoordinate(null);

            nodes.add(node);

            if (i > 1) {
                edges.add(
                        edge(
                                nodes.get(i - 2),
                                node,
                                2,
                                false
                        )
                );
            }

            if (i > 1 && i < 22) {
                picks.add(
                        pick(i, 1000 + i, i)
                );
            }
        }

        for (int i = 0; i < 19; i++) {
            edges.add(
                    edge(
                            nodes.get(i),
                            nodes.get(i + 3),
                            1,
                            false
                    )
            );
        }

        Collections.reverse(picks);

        var result = optimizer.optimize(
                1L, 22L, picks, nodes, edges
        );

        decimalEquals(
                "42",
                result.totalDistanceM()
        );

        assertValid(
                result, picks, 1L, 22L, nodes, edges
        );
    }

    @Test
    void shouldRejectIncomparableDirectedBranches() {

        var start = node(1, 0, 0);
        var left = node(2, 1, 1);
        var right = node(3, 1, -1);
        var exit = node(4, 2, 0);

        var nodes = List.of(
                start, left, right, exit
        );

        var edges = List.of(
                edge(start, left, 1, false),
                edge(start, right, 1, false),
                edge(left, exit, 1, false),
                edge(right, exit, 1, false)
        );

        var exception = assertThrows(
                IllegalArgumentException.class,
                () -> optimizer.optimize(
                        1L,
                        4L,
                        List.of(
                                pick(2, 10, 1),
                                pick(3, 11, 1)
                        ),
                        nodes,
                        edges
                )
        );

        assertTrue(
                exception.getMessage().contains("No feasible")
        );
    }

    private double bruteForce(
            List<RouteOptimizer.PickLocation> picks,
            int index,
            Layout layout,
            double lambda
    ) {
        if (index == picks.size()) {

            BigDecimal carried = BigDecimal.ZERO;

            double distance = 0;
            double load = 0;

            long current = layout.start();

            for (var pick : picks) {

                double d = finder.findShortestPath(
                                current,
                                pick.nodeId(),
                                layout.nodes(),
                                layout.edges()
                        )
                        .distanceM()
                        .doubleValue();

                distance += d;

                load += d * carried.doubleValue();

                carried = carried.add(
                        pick.totalWeightKg()
                );

                current = pick.nodeId();
            }

            double d = finder.findShortestPath(
                            current,
                            layout.end(),
                            layout.nodes(),
                            layout.edges()
                    )
                    .distanceM()
                    .doubleValue();

            return distance + d
                    + lambda
                    * (load + d * carried.doubleValue())
                    / carried.doubleValue();
        }

        double best = Double.POSITIVE_INFINITY;

        for (int i = index; i < picks.size(); i++) {

            Collections.swap(picks, index, i);

            best = Math.min(
                    best,
                    bruteForce(
                            picks,
                            index + 1,
                            layout,
                            lambda
                    )
            );

            Collections.swap(picks, index, i);
        }

        return best;
    }

    static double objective(
            RouteOptimizer.RouteResult result,
            List<RouteOptimizer.PickLocation> picks
    ) {
        double weight = picks.stream()
                .mapToDouble(
                        p -> p.totalWeightKg().doubleValue()
                )
                .sum();

        return result.totalDistanceM().doubleValue()
                + RouteOptimizer.LOAD_WEIGHT
                * result.loadDistanceKgM().doubleValue()
                / weight;
    }

    static void assertValid(
            RouteOptimizer.RouteResult result,
            List<RouteOptimizer.PickLocation> picks,
            long start,
            long end,
            List<WarehouseNode> nodes,
            List<WarehouseEdge> edges
    ) {
        assertEquals(
                start,
                result.fullPathNodeIds().getFirst()
        );

        assertEquals(
                end,
                result.fullPathNodeIds().getLast()
        );

        assertEquals(
                picks.size() + 1,
                result.stops().size()
        );

        var remaining = new ArrayList<>(picks);

        BigDecimal carried = BigDecimal.ZERO;
        BigDecimal distance = BigDecimal.ZERO;
        BigDecimal load = BigDecimal.ZERO;

        long current = start;

        var finder = new ShortestPathFinder();

        var expectedPath = new ArrayList<Long>();

        expectedPath.add(start);

        for (var stop : result.stops()) {

            var segment = finder.findShortestPath(
                    current,
                    stop.nodeId(),
                    nodes,
                    edges
            );

            assertEquals(
                    0,
                    segment.distanceM().compareTo(
                            stop.distanceFromPreviousM()
                    )
            );

            expectedPath.addAll(
                    segment.nodeIds().subList(
                            1,
                            segment.nodeIds().size()
                    )
            );

            distance = distance.add(
                    stop.distanceFromPreviousM()
            );

            load = load.add(
                    stop.distanceFromPreviousM()
                            .multiply(carried)
            );

            if (stop.productId() != null) {

                var pick = remaining.stream()
                        .filter(p ->
                                p.nodeId().equals(stop.nodeId())
                                        && p.productId().equals(
                                        stop.productId()
                                )
                                        && p.quantity()
                                        == stop.quantity()
                        )
                        .findFirst()
                        .orElseThrow();

                remaining.remove(pick);

                carried = carried.add(
                        pick.totalWeightKg()
                );

            } else {

                assertEquals(end, stop.nodeId());

                assertEquals(0, stop.quantity());
            }

            assertEquals(
                    0,
                    carried.compareTo(
                            stop.carriedWeightAfterKg()
                    )
            );

            current = stop.nodeId();
        }

        assertTrue(remaining.isEmpty());

        assertEquals(
                0,
                distance.compareTo(
                        result.totalDistanceM()
                )
        );

        assertEquals(
                0,
                load.compareTo(
                        result.loadDistanceKgM()
                )
        );

        assertEquals(
                expectedPath,
                result.fullPathNodeIds()
        );
    }

    static record Layout(
            long start,
            long end,
            List<WarehouseNode> nodes,
            List<WarehouseEdge> edges,
            List<Long> storageIds
    ) {
    }

    static Layout layout(int aisles, int locations) {

        List<WarehouseNode> nodes = new ArrayList<>();
        List<WarehouseEdge> edges = new ArrayList<>();
        List<Long> storageIds = new ArrayList<>();

        long id = 1;

        WarehouseNode start = node(id++, 0, 0);

        nodes.add(start);

        WarehouseNode previousFront = start;
        WarehouseNode previousRear = null;

        for (int a = 0; a < aisles; a++) {

            int x = (a + 1) * 4;

            WarehouseNode front = node(id++, x, 0);

            nodes.add(front);

            edges.add(
                    edge(previousFront, front, 4, true)
            );

            WarehouseNode previous = front;

            for (int s = 1; s <= locations; s++) {

                WarehouseNode storage =
                        node(id++, x, s * 2);

                nodes.add(storage);

                storageIds.add(storage.getId());

                edges.add(
                        edge(previous, storage, 2, true)
                );

                previous = storage;
            }

            WarehouseNode rear = node(
                    id++,
                    x,
                    (locations + 1) * 2
            );

            nodes.add(rear);

            edges.add(
                    edge(previous, rear, 2, true)
            );

            if (previousRear != null) {
                edges.add(
                        edge(previousRear, rear, 4, true)
                );
            }

            previousFront = front;
            previousRear = rear;
        }

        WarehouseNode exit = node(
                id,
                (aisles + 1) * 4,
                0
        );

        nodes.add(exit);

        edges.add(
                edge(previousFront, exit, 4, true)
        );

        return new Layout(
                start.getId(),
                exit.getId(),
                nodes,
                edges,
                storageIds
        );
    }

    static List<RouteOptimizer.PickLocation> randomPicks(
            Layout layout,
            int count,
            long seed
    ) {
        Random random = new Random(seed);

        var ids = new ArrayList<>(
                layout.storageIds()
        );

        Collections.shuffle(ids, random);

        var picks =
                new ArrayList<RouteOptimizer.PickLocation>();

        for (int i = 0; i < count; i++) {

            BigDecimal weight = BigDecimal.valueOf(
                    1 + random.nextInt(300),
                    1
            );

            picks.add(
                    new RouteOptimizer.PickLocation(
                            ids.get(i),
                            1000L + i,
                            1 + random.nextInt(3),
                            weight
                    )
            );
        }

        return picks;
    }

    static RouteOptimizer.PickLocation pick(
            long node,
            long product,
            int weight
    ) {
        return new RouteOptimizer.PickLocation(
                node,
                product,
                1,
                BigDecimal.valueOf(weight)
        );
    }

    static WarehouseNode node(
            long id,
            int x,
            int y
    ) {
        WarehouseNode node = new WarehouseNode();

        try {
            Field field = WarehouseNode.class
                    .getDeclaredField("id");

            field.setAccessible(true);

            field.set(node, id);

        } catch (ReflectiveOperationException ex) {
            throw new IllegalStateException(ex);
        }

        node.setXCoordinate(
                BigDecimal.valueOf(x)
        );

        node.setYCoordinate(
                BigDecimal.valueOf(y)
        );

        return node;
    }

    static WarehouseEdge edge(
            WarehouseNode from,
            WarehouseNode to,
            int distance,
            boolean bidirectional
    ) {
        WarehouseEdge edge = new WarehouseEdge();

        edge.setFromNode(from);
        edge.setToNode(to);

        edge.setDistanceM(
                BigDecimal.valueOf(distance)
        );

        edge.setBidirectional(bidirectional);

        return edge;
    }

    private static void decimalEquals(
            String expected,
            BigDecimal actual
    ) {
        assertEquals(
                0,
                new BigDecimal(expected).compareTo(actual)
        );
    }
}
