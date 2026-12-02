package com.warehouse.picker.algorithm;

import com.warehouse.picker.entity.WarehouseEdge;
import com.warehouse.picker.entity.WarehouseNode;

import java.math.BigDecimal;
import java.util.*;

final class InventoryRouteOptimizer {

    private final RouteOptimizer router;

    InventoryRouteOptimizer(RouteOptimizer router) {
        this.router = router;
    }

    RouteRecommendation.Decision optimize(
            Long start,
            Long end,
            List<RouteOptimizer.PickLocation> fixed,
            List<RouteOptimizer.PickLocation> stock,
            List<WarehouseNode> nodes,
            List<WarehouseEdge> edges
    ) {
        Map<Long, Integer> demand = new TreeMap<>();
        Map<Long, BigDecimal> weights = new HashMap<>();

        for (var pick : fixed) {
            demand.merge(
                    pick.productId(),
                    pick.quantity(),
                    Math::addExact
            );

            var old = weights.putIfAbsent(
                    pick.productId(),
                    pick.unitWeightKg()
            );

            if (old != null
                    && old.compareTo(pick.unitWeightKg()) != 0) {
                throw new IllegalArgumentException(
                        "Inconsistent product weight"
                );
            }
        }

        Map<Long, Map<Long, Integer>> available =
                new TreeMap<>();

        Map<Long, Long> totals = new HashMap<>();

        for (var item : stock) {
            if (!demand.containsKey(item.productId())) {
                continue;
            }

            if (weights.get(item.productId())
                    .compareTo(item.unitWeightKg()) != 0) {
                throw new IllegalArgumentException(
                        "Inconsistent stock weight"
                );
            }

            var atNode = available.computeIfAbsent(
                    item.nodeId(),
                    ignored -> new TreeMap<>()
            );

            if (atNode.putIfAbsent(
                    item.productId(),
                    item.quantity()
            ) != null) {
                throw new IllegalArgumentException(
                        "Duplicate stock position"
                );
            }

            totals.merge(
                    item.productId(),
                    (long) item.quantity(),
                    Long::sum
            );
        }

        for (var entry : demand.entrySet()) {
            if (totals.getOrDefault(entry.getKey(), 0L)
                    < entry.getValue()) {
                throw new IllegalArgumentException(
                        "Insufficient stock for product "
                                + entry.getKey()
                );
            }
        }

        Map<Long, Map<Long, Integer>> fixedUsed =
                new HashMap<>();

        for (var item : fixed) {
            int used = fixedUsed.computeIfAbsent(
                            item.nodeId(),
                            ignored -> new HashMap<>()
                    )
                    .merge(
                            item.productId(),
                            item.quantity(),
                            Math::addExact
                    );

            if (used > available
                    .getOrDefault(item.nodeId(), Map.of())
                    .getOrDefault(item.productId(), 0)) {
                throw new IllegalArgumentException(
                        "Fixed allocation exceeds stock"
                );
            }
        }

        double totalWeight = fixed.stream()
                .mapToDouble(p -> p.totalWeightKg().doubleValue())
                .sum();

        RouteOptimizer.RouteResult baseline =
                router.baseline(
                        start, end, fixed, nodes, edges
                );

        RouteOptimizer.RouteResult best =
                RouteRecommendation.choose(
                        baseline,
                        tryRoute(start, end, fixed, nodes, edges)
                );

        boolean flexible = demand.entrySet().stream()
                .anyMatch(e ->
                        totals.get(e.getKey()) > e.getValue()
                );

        if (!flexible || demand.isEmpty()) {
            if (best == null) {
                throw new IllegalArgumentException(
                        "No feasible picking order was found"
                );
            }

            return new RouteRecommendation.Decision(
                    best,
                    best == baseline
                            ? RouteRecommendation.Source.S_SHAPE
                            : RouteRecommendation.Source.OPTIMIZED
            );
        }

        Distances distances = new Distances(nodes, edges);

        Set<List<RouteOptimizer.PickLocation>> tried =
                new HashSet<>();

        tried.add(canonical(fixed));

        for (double coverage : new double[]{1.0, 0.5, 0.0}) {
            var alternative = allocate(
                    start,
                    end,
                    demand,
                    weights,
                    available,
                    distances,
                    coverage
            );

            if (alternative == null
                    || !tried.add(canonical(alternative))) {
                continue;
            }

            var candidate = tryRoute(
                    start,
                    end,
                    alternative,
                    nodes,
                    edges
            );

            if (candidate != null
                    && RouteRecommendation.noRegression(
                    baseline, candidate
            )
                    && (best == null
                    || score(candidate, totalWeight)
                    < score(best, totalWeight) - 1e-9)) {
                best = candidate;
            }
        }

        if (best == null) {
            throw new IllegalArgumentException(
                    "No feasible picking order was found"
            );
        }

        return new RouteRecommendation.Decision(
                best,
                best == baseline
                        ? RouteRecommendation.Source.S_SHAPE
                        : RouteRecommendation.Source.OPTIMIZED
        );
    }

    private RouteOptimizer.RouteResult tryRoute(
            Long start,
            Long end,
            List<RouteOptimizer.PickLocation> picks,
            List<WarehouseNode> nodes,
            List<WarehouseEdge> edges
    ) {
        try {
            return router.optimize(
                    start, end, picks, nodes, edges
            );
        } catch (IllegalArgumentException ex) {
            if ("No feasible picking order was found"
                    .equals(ex.getMessage())) {
                return null;
            }

            throw ex;
        }
    }

    private static double score(
            RouteOptimizer.RouteResult route,
            double weight
    ) {
        return route.totalDistanceM().doubleValue()
                + RouteOptimizer.LOAD_WEIGHT
                * route.loadDistanceKgM().doubleValue()
                / Math.max(weight, Double.MIN_NORMAL);
    }

    private static List<RouteOptimizer.PickLocation> canonical(
            List<RouteOptimizer.PickLocation> picks
    ) {
        return picks.stream()
                .sorted(
                        Comparator.comparing(
                                RouteOptimizer.PickLocation::nodeId
                        ).thenComparing(
                                RouteOptimizer.PickLocation::productId
                        )
                )
                .toList();
    }

    private List<RouteOptimizer.PickLocation> allocate(
            Long start,
            Long end,
            Map<Long, Integer> demand,
            Map<Long, BigDecimal> weights,
            Map<Long, Map<Long, Integer>> available,
            Distances d,
            double coveragePower
    ) {
        Map<Long, Integer> remaining =
                new TreeMap<>(demand);

        List<Long> route =
                new ArrayList<>(List.of(start, end));

        Set<Long> selected = new HashSet<>();

        List<RouteOptimizer.PickLocation> result =
                new ArrayList<>();

        if (!Double.isFinite(d.get(start, end))) {
            return null;
        }

        while (!remaining.isEmpty()) {

            Long bestNode = null;
            int bestPosition = -1;
            double bestScore = Double.POSITIVE_INFINITY;

            for (var location : available.entrySet()) {

                long node = location.getKey();

                if (selected.contains(node)) {
                    continue;
                }

                double coverage = 0;

                for (var item : location.getValue().entrySet()) {

                    int needed = remaining.getOrDefault(
                            item.getKey(), 0
                    );

                    if (needed > 0) {
                        coverage +=
                                (double) Math.min(
                                        needed,
                                        item.getValue()
                                ) / demand.get(item.getKey());
                    }
                }

                if (coverage == 0) {
                    continue;
                }

                for (int i = 1; i < route.size(); i++) {

                    double a = d.get(
                            route.get(i - 1), node
                    );

                    double b = d.get(
                            node, route.get(i)
                    );

                    if (!Double.isFinite(a)
                            || !Double.isFinite(b)) {
                        continue;
                    }

                    double delta = Math.max(
                            0,
                            a + b - d.get(
                                    route.get(i - 1),
                                    route.get(i)
                            )
                    );

                    double value = (delta + 0.001)
                            / Math.pow(
                            coverage,
                            coveragePower
                    );

                    if (value < bestScore - 1e-9) {
                        bestScore = value;
                        bestNode = node;
                        bestPosition = i;
                    }
                }
            }

            if (bestNode == null) {
                return null;
            }

            route.add(bestPosition, bestNode);
            selected.add(bestNode);

            for (var item : available
                    .get(bestNode).entrySet()) {

                int quantity = Math.min(
                        remaining.getOrDefault(
                                item.getKey(), 0
                        ),
                        item.getValue()
                );

                if (quantity == 0) {
                    continue;
                }

                result.add(
                        new RouteOptimizer.PickLocation(
                                bestNode,
                                item.getKey(),
                                quantity,
                                weights.get(item.getKey())
                        )
                );

                remaining.compute(
                        item.getKey(),
                        (id, old) ->
                                old == quantity
                                        ? null
                                        : old - quantity
                );
            }
        }

        return result;
    }

    private static final class Distances {

        private record Arc(long to, double length) {
        }

        private record State(long id, double length) {
        }

        private final Map<Long, List<Arc>> graph =
                new HashMap<>();

        private final Map<Long, Map<Long, Double>> cache =
                new HashMap<>();

        Distances(
                List<WarehouseNode> nodes,
                List<WarehouseEdge> edges
        ) {
            for (var node : nodes) {
                if (node.getId() == null
                        || graph.putIfAbsent(
                        node.getId(),
                        new ArrayList<>()
                ) != null) {
                    throw new IllegalArgumentException(
                            "Invalid warehouse node ID"
                    );
                }
            }

            for (var edge : edges) {

                long from = edge.getFromNode().getId();
                long to = edge.getToNode().getId();

                double length =
                        edge.getDistanceM().doubleValue();

                if (!graph.containsKey(from)
                        || !graph.containsKey(to)
                        || !Double.isFinite(length)
                        || length <= 0) {
                    throw new IllegalArgumentException(
                            "Invalid warehouse edge"
                    );
                }

                graph.get(from).add(new Arc(to, length));

                if (edge.isBidirectional()) {
                    graph.get(to).add(new Arc(from, length));
                }
            }
        }

        double get(long from, long to) {

            if (!graph.containsKey(from)
                    || !graph.containsKey(to)) {
                throw new IllegalArgumentException(
                        "Unknown warehouse node"
                );
            }

            return cache.computeIfAbsent(
                            from, this::calculate
                    )
                    .getOrDefault(
                            to,
                            Double.POSITIVE_INFINITY
                    );
        }

        private Map<Long, Double> calculate(long start) {

            Map<Long, Double> distances = new HashMap<>();

            PriorityQueue<State> queue =
                    new PriorityQueue<>(
                            Comparator.comparingDouble(
                                    State::length
                            )
                    );

            distances.put(start, 0.0);
            queue.add(new State(start, 0));

            while (!queue.isEmpty()) {

                State current = queue.poll();

                if (current.length()
                        > distances.get(current.id())) {
                    continue;
                }

                for (Arc arc : graph.get(current.id())) {

                    double next =
                            current.length() + arc.length();

                    if (next < distances.getOrDefault(
                            arc.to(),
                            Double.POSITIVE_INFINITY
                    )) {
                        distances.put(arc.to(), next);

                        queue.add(
                                new State(arc.to(), next)
                        );
                    }
                }
            }

            return distances;
        }
    }
}
