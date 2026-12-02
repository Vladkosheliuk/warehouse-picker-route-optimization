package com.warehouse.picker.algorithm;

import com.warehouse.picker.entity.WarehouseEdge;
import com.warehouse.picker.entity.WarehouseNode;
import org.springframework.stereotype.Component;

import java.math.BigDecimal;
import java.util.*;

@Component
public class RouteOptimizer {

    private static final int EXACT_LIMIT = 16;
    static final double LOAD_WEIGHT = 0.10;

    private static final int LOCAL_SEARCH_PASSES = 24;
    private static final int RANDOM_STARTS = 8;
    private static final int LOCAL_SEARCH_LIMIT = 100;
    private static final int REPAIR_ROUNDS = 24;
    private static final double EPSILON = 1e-9;

    private final ShortestPathFinder pathFinder;

    public RouteOptimizer(ShortestPathFinder pathFinder) {
        this.pathFinder = pathFinder;
    }

    public record PickLocation(
            Long nodeId,
            Long productId,
            int quantity,
            BigDecimal unitWeightKg
    ) {
        public PickLocation {
            Objects.requireNonNull(nodeId);
            Objects.requireNonNull(productId);
            Objects.requireNonNull(unitWeightKg);

            if (quantity <= 0 || unitWeightKg.signum() <= 0) {
                throw new IllegalArgumentException(
                        "Quantity and product weight must be positive"
                );
            }
        }

        public BigDecimal totalWeightKg() {
            return unitWeightKg.multiply(
                    BigDecimal.valueOf(quantity)
            );
        }
    }

    public record RouteStop(
            Long nodeId,
            Long productId,
            int quantity,
            BigDecimal distanceFromPreviousM,
            BigDecimal carriedWeightAfterKg
    ) {
    }

    public record RouteResult(
            List<RouteStop> stops,
            BigDecimal totalDistanceM,
            BigDecimal loadDistanceKgM,
            List<Long> fullPathNodeIds
    ) {
    }

    private record Visit(
            Long nodeId,
            List<PickLocation> picks,
            BigDecimal weight
    ) {
    }

    public RouteResult optimize(
            Long startNodeId,
            Long endNodeId,
            List<PickLocation> pickLocations,
            List<WarehouseNode> nodes,
            List<WarehouseEdge> edges
    ) {
        return optimizeWithWeight(
                startNodeId,
                endNodeId,
                pickLocations,
                nodes,
                edges,
                LOAD_WEIGHT
        );
    }

    public RouteResult optimizeInventory(
            Long startNodeId,
            Long endNodeId,
            List<PickLocation> baselineAllocation,
            List<PickLocation> availableStock,
            List<WarehouseNode> nodes,
            List<WarehouseEdge> edges
    ) {
        return optimizeInventoryWithDecision(
                startNodeId,
                endNodeId,
                baselineAllocation,
                availableStock,
                nodes,
                edges
        ).route();
    }

    public RouteRecommendation.Decision optimizeInventoryWithDecision(
            Long startNodeId,
            Long endNodeId,
            List<PickLocation> baselineAllocation,
            List<PickLocation> availableStock,
            List<WarehouseNode> nodes,
            List<WarehouseEdge> edges
    ) {
        return new InventoryRouteOptimizer(this).optimize(
                startNodeId,
                endNodeId,
                baselineAllocation,
                availableStock,
                nodes,
                edges
        );
    }

    RouteResult baseline(
            Long start,
            Long end,
            List<PickLocation> picks,
            List<WarehouseNode> nodes,
            List<WarehouseEdge> edges
    ) {
        try {
            return new SShapeRoutePlanner(pathFinder).plan(
                    start, end, picks, nodes, edges
            );

        } catch (IllegalArgumentException ex) {

            if ("No path exists between the selected nodes"
                    .equals(ex.getMessage())
                    || "Picking location coordinates are missing"
                    .equals(ex.getMessage())
                    || "Start node coordinates are missing"
                    .equals(ex.getMessage())) {
                return null;
            }

            throw ex;
        }
    }

    RouteResult optimizeWithWeight(
            Long startNodeId,
            Long endNodeId,
            List<PickLocation> pickLocations,
            List<WarehouseNode> nodes,
            List<WarehouseEdge> edges,
            double lambda
    ) {
        if (!Double.isFinite(lambda) || lambda < 0) {
            throw new IllegalArgumentException(
                    "Load weight must be finite and nonnegative"
            );
        }

        Objects.requireNonNull(startNodeId);
        Objects.requireNonNull(endNodeId);
        Objects.requireNonNull(pickLocations);
        Objects.requireNonNull(nodes);
        Objects.requireNonNull(edges);

        Map<Long, List<PickLocation>> groups =
                new TreeMap<>();

        for (PickLocation pick : pickLocations) {
            groups.computeIfAbsent(
                    pick.nodeId(),
                    key -> new ArrayList<>()
            ).add(pick);
        }

        List<Visit> visits = new ArrayList<>();

        for (var entry : groups.entrySet()) {

            List<PickLocation> picks = entry.getValue();

            picks.sort(
                    Comparator.comparing(
                            PickLocation::productId
                    )
            );

            BigDecimal weight = picks.stream()
                    .map(PickLocation::totalWeightKg)
                    .reduce(BigDecimal.ZERO, BigDecimal::add);

            visits.add(
                    new Visit(entry.getKey(), picks, weight)
            );
        }

        if (visits.isEmpty()) {
            return buildResult(
                    startNodeId,
                    endNodeId,
                    visits,
                    new int[0],
                    nodes,
                    edges
            );
        }

        Search search = new Search(
                startNodeId,
                endNodeId,
                visits,
                nodes,
                edges,
                lambda
        );

        int[] order = visits.size() <= EXACT_LIMIT
                ? exactOrder(search)
                : heuristicOrder(search);

        if (order == null) {
            throw new IllegalArgumentException(
                    "No feasible picking order was found"
            );
        }

        return buildResult(
                startNodeId,
                endNodeId,
                visits,
                order,
                nodes,
                edges
        );
    }

    private int[] exactOrder(Search search) {

        int n = search.n;
        int states = 1 << n;

        double[] carried = new double[states];
        double[][] cost = new double[states][n];
        int[][] parent = new int[states][n];

        for (int mask = 0; mask < states; mask++) {

            Arrays.fill(
                    cost[mask],
                    Double.POSITIVE_INFINITY
            );

            Arrays.fill(parent[mask], -1);

            if (mask != 0) {
                int bit =
                        Integer.numberOfTrailingZeros(mask);

                carried[mask] =
                        carried[mask & (mask - 1)]
                                + search.weight[bit];
            }
        }

        for (int i = 0; i < n; i++) {
            cost[1 << i][i] =
                    search.distance(search.start, i);
        }

        for (int mask = 1; mask < states; mask++) {

            for (int last = 0; last < n; last++) {

                if (!Double.isFinite(cost[mask][last])) {
                    continue;
                }

                for (int next = 0; next < n; next++) {

                    if ((mask & (1 << next)) != 0) {
                        continue;
                    }

                    int newMask = mask | (1 << next);

                    double candidate =
                            cost[mask][last]
                                    + search.distance(last, next)
                                    * (1 + search.lambda
                                    * carried[mask]);

                    if (candidate < cost[newMask][next]) {
                        cost[newMask][next] = candidate;
                        parent[newMask][next] = last;
                    }
                }
            }
        }

        int mask = states - 1;
        int last = -1;

        double best = Double.POSITIVE_INFINITY;

        for (int i = 0; i < n; i++) {

            double candidate = cost[mask][i]
                    + (1 + search.lambda * carried[mask])
                    * search.distance(i, search.end);

            if (candidate < best) {
                best = candidate;
                last = i;
            }
        }

        if (last < 0) {
            return null;
        }

        int[] order = new int[n];

        for (int i = n - 1; i >= 0; i--) {

            order[i] = last;

            int previous = parent[mask][last];

            mask ^= 1 << last;
            last = previous;
        }

        return order;
    }

    private int[] heuristicOrder(Search search) {

        List<int[]> starts = new ArrayList<>();

        addStart(starts, reachableOrder(search));
        addStart(starts, baselineOrder(search));

        for (int mode = 0; mode < 3; mode++) {
            addStart(
                    starts,
                    greedyOrder(search, mode, null)
            );
        }

        addStart(starts, backwardOrder(search));

        Random random = new Random(42);

        if (search.n <= LOCAL_SEARCH_LIMIT) {

            addStart(starts, insertionOrder(search));

            for (int i = 0; i < RANDOM_STARTS; i++) {
                addStart(
                        starts,
                        greedyOrder(search, 0, random)
                );
            }
        }

        int[] best = null;

        double bestCost = Double.POSITIVE_INFINITY;

        for (int[] start : starts) {

            if (!Double.isFinite(search.cost(start))) {
                continue;
            }

            int[] order = search.n <= LOCAL_SEARCH_LIMIT
                    ? improve(search, start)
                    : start;

            double cost = search.cost(order);

            if (cost + EPSILON < bestCost) {
                best = order;
                bestCost = cost;
            }
        }

        if (best == null || search.n > LOCAL_SEARCH_LIMIT) {
            return best;
        }

        int[] current = best;

        for (int round = 0; round < REPAIR_ROUNDS; round++) {

            if (round % 6 == 0) {
                current = best;
            }

            int[] repaired = destroyAndRepair(
                    search,
                    current,
                    random,
                    round
            );

            if (repaired == null) {
                continue;
            }

            int[] candidate = improve(search, repaired);

            double cost = search.cost(candidate);

            if (cost + EPSILON < bestCost) {
                best = candidate;
                bestCost = cost;
            }

            if (cost <= search.cost(current) * 1.025) {
                current = candidate;
            }
        }

        return best;
    }

    private int[] reachableOrder(Search search) {

        int[] predecessors = new int[search.n];

        for (int i = 0; i < search.n; i++) {

            if (!Double.isFinite(
                    search.distance(search.start, i)
            ) || !Double.isFinite(
                    search.distance(i, search.end)
            )) {
                return null;
            }

            for (int j = i + 1; j < search.n; j++) {

                boolean forward = Double.isFinite(
                        search.distance(i, j)
                );

                boolean backward = Double.isFinite(
                        search.distance(j, i)
                );

                if (!forward && !backward) {
                    return null;
                }

                if (!backward) {
                    predecessors[j]++;
                }

                if (!forward) {
                    predecessors[i]++;
                }
            }
        }

        int[] order = new int[search.n];
        boolean[] used = new boolean[search.n];

        int previous = search.start;

        for (int k = 0; k < search.n; k++) {

            int selected = -1;

            for (int i = 0; i < search.n; i++) {

                if (used[i]) {
                    continue;
                }

                if (selected < 0
                        || predecessors[i] < predecessors[selected]
                        || (predecessors[i] == predecessors[selected]
                        && search.distance(previous, i)
                        < search.distance(previous, selected))) {
                    selected = i;
                }
            }

            order[k] = selected;
            used[selected] = true;
            previous = selected;
        }

        return order;
    }

    private int[] baselineOrder(Search search) {

        if (search.nodes.stream().anyMatch(
                node -> node.getXCoordinate() == null
                        || node.getYCoordinate() == null
        )) {
            return null;
        }

        try {
            List<PickLocation> picks = new ArrayList<>();

            Map<Long, Integer> indices = new HashMap<>();

            for (int i = 0; i < search.n; i++) {
                indices.put(search.ids[i], i);
                picks.addAll(search.visits.get(i).picks());
            }

            var baseline = new SShapeRoutePlanner(pathFinder)
                    .plan(
                            search.ids[search.start],
                            search.ids[search.end],
                            picks,
                            search.nodes,
                            search.edges
                    );

            LinkedHashSet<Integer> order =
                    new LinkedHashSet<>();

            for (RouteStop stop : baseline.stops()) {

                if (stop.productId() != null) {
                    order.add(indices.get(stop.nodeId()));
                }
            }

            return order.size() == search.n
                    ? order.stream()
                      .mapToInt(Integer::intValue)
                      .toArray()
                    : null;

        } catch (IllegalArgumentException ex) {
            return null;
        }
    }

    private int[] destroyAndRepair(
            Search search,
            int[] order,
            Random random,
            int round
    ) {
        int count = Math.min(
                order.length - 1,
                3 + random.nextInt(
                        Math.max(1, order.length / 4)
                )
        );

        List<Integer> removed = new ArrayList<>();
        List<Integer> remaining = new ArrayList<>();

        for (int value : order) {
            remaining.add(value);
        }

        int anchor = remaining.remove(
                random.nextInt(remaining.size())
        );

        removed.add(anchor);

        while (removed.size() < count) {

            int index = random.nextInt(remaining.size());

            if (round % 3 == 0) {

                double best = Double.POSITIVE_INFINITY;

                for (int j = 0; j < remaining.size(); j++) {

                    int v = remaining.get(j);

                    double d = Math.min(
                            search.distance(anchor, v),
                            search.distance(v, anchor)
                    );

                    if (d < best) {
                        best = d;
                        index = j;
                    }
                }
            }

            removed.add(remaining.remove(index));
        }

        int[] partial = remaining.stream()
                .mapToInt(Integer::intValue)
                .toArray();

        while (!removed.isEmpty()) {

            int chosen = -1;

            double largestRegret =
                    Double.NEGATIVE_INFINITY;

            int[] chosenOrder = null;

            for (int r = 0; r < removed.size(); r++) {

                int v = removed.get(r);

                double best = Double.POSITIVE_INFINITY;
                double second = Double.POSITIVE_INFINITY;

                int[] bestOrder = null;

                for (int pos = 0; pos <= partial.length; pos++) {

                    int[] candidate = insert(
                            partial,
                            v,
                            pos
                    );

                    double cost = search.cost(candidate);

                    if (cost < best) {
                        second = best;
                        best = cost;
                        bestOrder = candidate;

                    } else if (cost < second) {
                        second = cost;
                    }
                }

                if (bestOrder == null) {
                    continue;
                }

                double regret = second - best;

                if (regret > largestRegret) {
                    largestRegret = regret;
                    chosen = r;
                    chosenOrder = bestOrder;
                }
            }

            if (chosen < 0) {
                return null;
            }

            removed.remove(chosen);
            partial = chosenOrder;
        }

        return partial;
    }

    private static int[] insert(
            int[] order,
            int value,
            int pos
    ) {
        int[] result = new int[order.length + 1];

        System.arraycopy(
                order, 0, result, 0, pos
        );

        result[pos] = value;

        System.arraycopy(
                order,
                pos,
                result,
                pos + 1,
                order.length - pos
        );

        return result;
    }

    private static void addStart(
            List<int[]> starts,
            int[] order
    ) {
        if (order != null
                && starts.stream().noneMatch(
                s -> Arrays.equals(s, order)
        )) {
            starts.add(order);
        }
    }

    private int[] improve(Search search, int[] order) {

        double currentCost = search.cost(order);

        for (int pass = 0;
             pass < LOCAL_SEARCH_PASSES;
             pass++) {

            int[] improved = order;
            double bestCost = currentCost;

            for (int i = 0; i < order.length; i++) {

                for (int j = i + 1; j < order.length; j++) {

                    int[] candidate = order.clone();

                    reverse(candidate, i, j);

                    double cost = search.cost(candidate);

                    if (cost + EPSILON < bestCost) {
                        improved = candidate;
                        bestCost = cost;
                    }

                    candidate = order.clone();

                    int temp = candidate[i];
                    candidate[i] = candidate[j];
                    candidate[j] = temp;

                    cost = search.cost(candidate);

                    if (cost + EPSILON < bestCost) {
                        improved = candidate;
                        bestCost = cost;
                    }
                }

                for (int j = 0; j < order.length; j++) {

                    if (i == j) {
                        continue;
                    }

                    int[] candidate = relocate(
                            order, i, j
                    );

                    double cost = search.cost(candidate);

                    if (cost + EPSILON < bestCost) {
                        improved = candidate;
                        bestCost = cost;
                    }
                }
            }

            if (improved == order) {
                break;
            }

            order = improved;
            currentCost = bestCost;
        }

        return order;
    }

    private record Candidate(
            int index,
            double score
    ) {
    }

    private int[] greedyOrder(
            Search search,
            int mode,
            Random random
    ) {
        int[] order = new int[search.n];
        boolean[] used = new boolean[search.n];

        int current = search.start;

        double carried = 0;

        for (int k = 0; k < search.n; k++) {

            List<Candidate> candidates =
                    new ArrayList<>();

            for (int i = 0; i < search.n; i++) {

                if (used[i]) {
                    continue;
                }

                double distance =
                        search.distance(current, i);

                double toExit =
                        search.distance(i, search.end);

                if (!Double.isFinite(distance)
                        || !Double.isFinite(toExit)) {
                    continue;
                }

                double score = switch (mode) {
                    case 0 -> distance;
                    case 1 -> distance
                            * (1 + search.lambda * carried)
                            + search.lambda
                            * search.weight[i] * toExit;
                    default -> distance
                            * (1 + 3 * search.lambda
                            * search.weight[i]);
                };

                candidates.add(new Candidate(i, score));
            }

            if (candidates.isEmpty()) {
                return null;
            }

            candidates.sort(
                    Comparator.comparingDouble(
                            Candidate::score
                    ).thenComparingInt(Candidate::index)
            );

            int rank = random == null
                    ? 0
                    : random.nextInt(
                    Math.min(3, candidates.size())
            );

            int best = candidates.get(rank).index();

            order[k] = best;
            used[best] = true;

            carried += search.weight[best];
            current = best;
        }

        return order;
    }

    private int[] backwardOrder(Search search) {

        int[] order = new int[search.n];
        boolean[] used = new boolean[search.n];

        int current = search.end;

        for (int k = search.n - 1; k >= 0; k--) {

            int best = -1;

            double score = Double.POSITIVE_INFINITY;

            for (int i = 0; i < search.n; i++) {

                if (used[i]
                        || !Double.isFinite(
                        search.distance(search.start, i)
                )) {
                    continue;
                }

                double d = search.distance(i, current);

                if (d < score) {
                    best = i;
                    score = d;
                }
            }

            if (best < 0) {
                return null;
            }

            order[k] = best;
            used[best] = true;
            current = best;
        }

        return order;
    }

    private int[] insertionOrder(Search search) {

        int[] order = new int[0];

        boolean[] used = new boolean[search.n];

        while (order.length < search.n) {

            int[] best = null;
            int bestIndex = -1;

            double bestCost = Double.POSITIVE_INFINITY;

            for (int i = 0; i < search.n; i++) {

                if (used[i]) {
                    continue;
                }

                for (int pos = 0; pos <= order.length; pos++) {

                    int[] candidate =
                            new int[order.length + 1];

                    System.arraycopy(
                            order,
                            0,
                            candidate,
                            0,
                            pos
                    );

                    candidate[pos] = i;

                    System.arraycopy(
                            order,
                            pos,
                            candidate,
                            pos + 1,
                            order.length - pos
                    );

                    double cost = search.cost(candidate);

                    if (cost + EPSILON < bestCost) {
                        best = candidate;
                        bestIndex = i;
                        bestCost = cost;
                    }
                }
            }

            if (best == null) {
                return null;
            }

            order = best;
            used[bestIndex] = true;
        }

        return order;
    }

    private static void reverse(
            int[] order,
            int left,
            int right
    ) {
        while (left < right) {
            int temp = order[left];
            order[left++] = order[right];
            order[right--] = temp;
        }
    }

    private static int[] relocate(
            int[] order,
            int from,
            int to
    ) {
        int[] result = order.clone();

        int value = result[from];

        if (from < to) {

            System.arraycopy(
                    result,
                    from + 1,
                    result,
                    from,
                    to - from
            );

        } else {

            System.arraycopy(
                    result,
                    to,
                    result,
                    to + 1,
                    from - to
            );
        }

        result[to] = value;

        return result;
    }

    private final class Search {

        private final int n;
        private final int start;
        private final int end;

        private final Long[] ids;
        private final double[] weight;
        private final double lambda;
        private final double[][] distances;

        private final List<WarehouseNode> nodes;
        private final List<WarehouseEdge> edges;
        private final List<Visit> visits;

        private final Map<Long, List<Arc>> graph =
                new HashMap<>();

        private Search(
                Long startId,
                Long endId,
                List<Visit> visits,
                List<WarehouseNode> nodes,
                List<WarehouseEdge> edges,
                double lambda
        ) {
            this.lambda = lambda;

            n = visits.size();

            start = n;
            end = n + 1;

            ids = new Long[n + 2];

            ids[start] = startId;
            ids[end] = endId;

            weight = new double[n];

            distances = new double[n + 2][n + 2];

            this.nodes = nodes;
            this.edges = edges;
            this.visits = visits;

            for (WarehouseNode node : nodes) {

                if (node.getId() == null
                        || graph.putIfAbsent(
                        node.getId(),
                        new ArrayList<>()
                ) != null) {
                    throw new IllegalArgumentException(
                            "Warehouse node IDs must be unique and non-null"
                    );
                }
            }

            for (WarehouseEdge edge : edges) {

                Long from = edge.getFromNode().getId();
                Long to = edge.getToNode().getId();

                if (!graph.containsKey(from)
                        || !graph.containsKey(to)) {
                    throw new IllegalArgumentException(
                            "Edge references an unknown node"
                    );
                }

                BigDecimal length = edge.getDistanceM();

                if (length == null || length.signum() <= 0) {
                    throw new IllegalArgumentException(
                            "Edge distance must be positive"
                    );
                }

                graph.get(from).add(
                        new Arc(to, length)
                );

                if (edge.isBidirectional()) {
                    graph.get(to).add(
                            new Arc(from, length)
                    );
                }
            }

            double totalWeight = visits.stream()
                    .map(Visit::weight)
                    .reduce(
                            BigDecimal.ZERO,
                            BigDecimal::add
                    )
                    .doubleValue();

            for (int i = 0; i < n; i++) {

                ids[i] = visits.get(i).nodeId();

                weight[i] = visits.get(i)
                        .weight().doubleValue()
                        / totalWeight;
            }

            for (Long id : ids) {

                if (!graph.containsKey(id)) {
                    throw new IllegalArgumentException(
                            "Unknown route node: " + id
                    );
                }
            }

            for (double[] row : distances) {
                Arrays.fill(row, Double.NaN);
            }
        }

        private record Arc(
                Long to,
                BigDecimal distance
        ) {
        }

        private record State(
                Long node,
                BigDecimal distance
        ) {
        }

        private double distance(int from, int to) {

            if (Double.isNaN(distances[from][to])) {

                Map<Long, BigDecimal> lengths =
                        new HashMap<>();

                PriorityQueue<State> queue =
                        new PriorityQueue<>(
                                Comparator.comparing(
                                        State::distance
                                )
                        );

                lengths.put(ids[from], BigDecimal.ZERO);

                queue.add(
                        new State(
                                ids[from],
                                BigDecimal.ZERO
                        )
                );

                while (!queue.isEmpty()) {

                    State state = queue.poll();

                    if (state.distance().compareTo(
                            lengths.get(state.node())
                    ) > 0) {
                        continue;
                    }

                    for (Arc arc : graph.get(state.node())) {

                        BigDecimal candidate =
                                state.distance()
                                        .add(arc.distance());

                        BigDecimal known =
                                lengths.get(arc.to());

                        if (known == null
                                || candidate.compareTo(known) < 0) {

                            lengths.put(
                                    arc.to(),
                                    candidate
                            );

                            queue.add(
                                    new State(
                                            arc.to(),
                                            candidate
                                    )
                            );
                        }
                    }
                }

                for (int i = 0; i < ids.length; i++) {

                    BigDecimal length =
                            lengths.get(ids[i]);

                    distances[from][i] = length == null
                            ? Double.POSITIVE_INFINITY
                            : length.doubleValue();
                }
            }

            return distances[from][to];
        }

        private double cost(int[] order) {

            double result = 0;
            double carried = 0;

            int current = start;

            for (int next : order) {

                result += distance(current, next)
                        * (1 + lambda * carried);

                carried += weight[next];

                current = next;
            }

            return result
                    + (1 + lambda * carried)
                    * distance(current, end);
        }
    }

    private RouteResult buildResult(
            Long start,
            Long end,
            List<Visit> visits,
            int[] order,
            List<WarehouseNode> nodes,
            List<WarehouseEdge> edges
    ) {
        List<RouteStop> stops = new ArrayList<>();
        List<Long> path = new ArrayList<>();

        path.add(start);

        Long current = start;

        BigDecimal distance = BigDecimal.ZERO;
        BigDecimal load = BigDecimal.ZERO;
        BigDecimal carried = BigDecimal.ZERO;

        for (int index : order) {

            Visit visit = visits.get(index);

            var segment = pathFinder.findShortestPath(
                    current,
                    visit.nodeId(),
                    nodes,
                    edges
            );

            BigDecimal length = segment.distanceM();

            distance = distance.add(length);

            load = load.add(
                    length.multiply(carried)
            );

            appendPath(path, segment.nodeIds());

            for (PickLocation pick : visit.picks()) {

                carried = carried.add(
                        pick.totalWeightKg()
                );

                stops.add(
                        new RouteStop(
                                visit.nodeId(),
                                pick.productId(),
                                pick.quantity(),
                                length,
                                carried
                        )
                );

                length = BigDecimal.ZERO;
            }

            current = visit.nodeId();
        }

        var exit = pathFinder.findShortestPath(
                current,
                end,
                nodes,
                edges
        );

        distance = distance.add(exit.distanceM());

        load = load.add(
                exit.distanceM().multiply(carried)
        );

        appendPath(path, exit.nodeIds());

        stops.add(
                new RouteStop(
                        end,
                        null,
                        0,
                        exit.distanceM(),
                        carried
                )
        );

        return new RouteResult(
                List.copyOf(stops),
                distance,
                load,
                List.copyOf(path)
        );
    }

    private static void appendPath(
            List<Long> fullPath,
            List<Long> segment
    ) {
        for (int i = 1; i < segment.size(); i++) {
            fullPath.add(segment.get(i));
        }
    }
}
