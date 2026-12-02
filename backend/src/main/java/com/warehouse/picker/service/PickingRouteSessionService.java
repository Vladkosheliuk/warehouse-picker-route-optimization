package com.warehouse.picker.service;

import com.warehouse.picker.algorithm.RouteOptimizer;
import com.warehouse.picker.algorithm.RouteRecommendation;
import com.warehouse.picker.algorithm.ShortestPathFinder;
import com.warehouse.picker.dto.PickingTaskDto.TaskResponse;
import com.warehouse.picker.entity.*;
import com.warehouse.picker.repository.*;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;
import io.swagger.v3.oas.annotations.media.Schema;

import java.math.BigDecimal;
import java.util.*;
import java.util.function.Function;
import java.util.stream.Collectors;

@Service
public class PickingRouteSessionService {

    private final PickingTaskService taskService;
    private final PickingTaskItemRepository items;
    private final PickingRouteRepository routes;
    private final RouteStopRepository stops;
    private final WarehouseNodeRepository nodes;
    private final WarehouseEdgeRepository edges;
    private final RouteCalculationService calculator;
    private final ShortestPathFinder pathFinder;

    public PickingRouteSessionService(
            PickingTaskService taskService,
            PickingTaskItemRepository items,
            PickingRouteRepository routes,
            RouteStopRepository stops,
            WarehouseNodeRepository nodes,
            WarehouseEdgeRepository edges,
            RouteCalculationService calculator,
            ShortestPathFinder pathFinder
    ) {
        this.taskService = taskService;
        this.items = items;
        this.routes = routes;
        this.stops = stops;
        this.nodes = nodes;
        this.edges = edges;
        this.calculator = calculator;
        this.pathFinder = pathFinder;
    }

    // Both restore and build take the same task lock as collection and completion.
    @Transactional
    public State restore(Long taskId, Authentication authentication) {
        PickingTask task = activeTask(taskId, authentication);
        List<PickingTaskItem> taskItems = items.findByTaskId(taskId);
        PickingRoute saved = existingRoute(taskId);
        return new State(taskService.toResponse(task, taskItems),
                saved == null ? null : restoreRoute(task, taskItems, saved));
    }

    @Transactional
    public State build(
            Long taskId,
            boolean restartAtEntrance,
            Authentication authentication
    ) {
        PickingTask task = activeTask(taskId, authentication);

        return buildForTask(task, restartAtEntrance);
    }

    void prepareForAssignment(Long taskId) {
        PickingTask task = taskService.lockTask(taskId);

        if (!"ASSIGNED".equals(task.getStatus())) {
            throw conflict("Task is not ASSIGNED");
        }

        buildForTask(task, false);
    }

    private State buildForTask(
            PickingTask task,
            boolean restartAtEntrance
    ) {
        Long taskId = task.getId();

        List<PickingTaskItem> taskItems = items.findByTaskId(taskId);

        PickingRoute saved = existingRoute(taskId);
        if (saved != null) {
            return new State(taskService.toResponse(task, taskItems),
                    restoreRoute(task, taskItems, saved));
        }
        if (taskItems.isEmpty() || taskItems.stream().allMatch(
                item -> item.getCollectedQuantity().equals(item.getRequiredQuantity()))) {
            throw conflict("No remaining products to pick");
        }
        if (!restartAtEntrance && taskItems.stream().anyMatch(item -> item.getCollectedQuantity() > 0)) {
            throw conflict("Confirm return to the entrance and that previously collected products are secured");
        }
        Graph graph = graph(task);
        long started = System.nanoTime();
        var comparison = calculator.calculateRoutes(task, taskItems, graph.nodes(), graph.edges());
        int elapsedMs = (int) Math.min(Integer.MAX_VALUE,
                (System.nanoTime() - started) / 1_000_000);
        var result = comparison.optimized();
        Map<Long, WarehouseNode> nodeById = graph.nodes().stream()
                .collect(Collectors.toMap(WarehouseNode::getId, Function.identity()));
        Map<Long, Product> productById = taskItems.stream()
                .map(PickingTaskItem::getProduct)
                .collect(Collectors.toMap(Product::getId, Function.identity()));

        // The current schema stores picks and the final exit, not intermediate graph nodes.
        List<RouteStop> planned = new ArrayList<>();
        for (var stop : result.stops()) {
            RouteStop entity = new RouteStop();
            entity.setStopOrder(planned.size() + 1);
            WarehouseNode node = nodeById.get(stop.nodeId());
            if (node == null) throw conflict("Route contains an unknown node");
            entity.setNode(node);
            if (stop.productId() != null) {
                Product product = productById.get(stop.productId());
                if (product == null) throw conflict("Route contains an unknown product");
                entity.setProduct(product);
                entity.setQuantity(stop.quantity());
            }
            entity.setDistanceFromPreviousM(stop.distanceFromPreviousM());
            entity.setCarriedWeightAfterKg(stop.carriedWeightAfterKg());
            planned.add(entity);
        }
        int next = nextStop(taskItems, planned);
        if (next != 0) throw conflict("New route does not match the remaining task items");

        PickingRoute route = new PickingRoute();
        route.setTask(task);
        route.setAlgorithm(comparison.recommendedAlgorithm().name());
        route.setTotalDistanceM(result.totalDistanceM());
        route.setLoadDistanceKgM(result.loadDistanceKgM());
        route.setCalculationTimeMs(elapsedMs);
        route = routes.saveAndFlush(route);
        for (RouteStop stop : planned) stop.setRoute(route);
        stops.saveAllAndFlush(planned);
        SavedRoute session = new SavedRoute(route.getId(), 0,
                new RouteCalculationService.RouteComparison(taskId, task.getWarehouse().getId(),
                        result, null, comparison.recommendedAlgorithm()), map(task, graph));
        return new State(taskService.toResponse(task, taskItems), session);
    }

    @Transactional
    public Confirmation confirm(Long taskId, Long routeId, int stopOrder,
                                Authentication authentication) {
        PickingTask task = activeTask(taskId, authentication);
        PickingRoute route = existingRoute(taskId);
        if (route == null || !route.getId().equals(routeId)) {
            throw conflict("Saved route changed. Refresh tasks before continuing.");
        }
        List<PickingTaskItem> taskItems = items.findByTaskId(taskId);
        List<RouteStop> planned = stops.findByRouteIdOrderByStopOrderAsc(routeId);
        int next = nextStop(taskItems, planned);
        if (stopOrder != next + 1 || next >= planned.size() - 1) {
            throw conflict("This picking stop is no longer current. Refresh before continuing.");
        }
        RouteStop stop = planned.get(next);
        PickingTaskItem item = taskItems.stream()
                .filter(line -> line.getProduct().getId().equals(stop.getProduct().getId()))
                .findFirst().orElseThrow(() -> conflict("Route product is missing from the task"));
        long updated = (long) item.getCollectedQuantity() + stop.getQuantity();
        if (updated > item.getRequiredQuantity()) throw conflict("Collected quantity exceeds the order");
        item.setCollectedQuantity((int) updated);
        items.save(item);
        int confirmed = nextStop(taskItems, planned);
        if (confirmed != next + 1) throw conflict("Picking progress is inconsistent");
        return new Confirmation(taskService.toResponse(task, taskItems), confirmed);
    }

    private PickingTask activeTask(Long taskId, Authentication authentication) {
        User picker = taskService.currentUser(authentication);
        taskService.requirePicker(picker);
        PickingTask task = taskService.lockTask(taskId);
        taskService.checkOwnership(task, picker);
        if (!"IN_PROGRESS".equals(task.getStatus())) throw conflict("Task is not IN_PROGRESS");
        return task;
    }

    private PickingRoute existingRoute(Long taskId) {
        List<PickingRoute> saved = routes.findByTaskId(taskId);
        if (saved.size() > 1) throw conflict("Multiple saved routes exist. Contact a manager.");
        return saved.isEmpty() ? null : saved.getFirst();
    }

    private int nextStop(List<PickingTaskItem> taskItems, List<RouteStop> planned) {
        if (planned.isEmpty()) throw conflict("Saved route has no stops");
        List<RouteProgress.Pick> picks = new ArrayList<>();
        for (int i = 0; i < planned.size(); i++) {
            RouteStop stop = planned.get(i);
            if (!Objects.equals(stop.getStopOrder(), i + 1)) throw conflict("Invalid stop order");
            boolean exit = i == planned.size() - 1;
            if (exit) {
                if (stop.getProduct() != null || stop.getQuantity() != null
                        || !"EXIT".equals(stop.getNode().getNodeType())) {
                    throw conflict("Saved route has an invalid exit");
                }
            } else {
                if (stop.getProduct() == null || stop.getQuantity() == null) {
                    throw conflict("Saved route has an invalid picking stop");
                }
                picks.add(new RouteProgress.Pick(stop.getProduct().getId(), stop.getQuantity()));
            }
        }
        return RouteProgress.nextStop(taskItems.stream()
                .map(item -> new RouteProgress.Item(item.getProduct().getId(),
                        item.getRequiredQuantity(), item.getCollectedQuantity()))
                .toList(), picks);
    }

    private SavedRoute restoreRoute(PickingTask task, List<PickingTaskItem> taskItems, PickingRoute saved) {
        List<RouteStop> planned = stops.findByRouteIdOrderByStopOrderAsc(saved.getId());
        int next = nextStop(taskItems, planned);
        Graph graph = graph(task);
        Long previous = graph.nodes().stream()
                .filter(node -> "ENTRANCE".equals(node.getNodeType()))
                .findFirst().orElseThrow(() -> conflict("Warehouse entrance is unavailable")).getId();
        List<Long> fullPath = new ArrayList<>();
        fullPath.add(previous);
        List<RouteOptimizer.RouteStop> resultStops = new ArrayList<>();
        BigDecimal total = BigDecimal.ZERO;
        for (RouteStop stop : planned) {
            ShortestPathFinder.PathResult path;
            try {
                path = pathFinder.findShortestPath(previous, stop.getNode().getId(),
                        graph.nodes(), graph.edges());
            } catch (IllegalArgumentException ex) {
                throw conflict("Warehouse path changed. Contact a manager.");
            }
            if (path.distanceM().compareTo(stop.getDistanceFromPreviousM()) != 0) {
                throw conflict("Warehouse path distance changed. Contact a manager.");
            }
            fullPath.addAll(path.nodeIds().subList(1, path.nodeIds().size()));
            total = total.add(path.distanceM());
            resultStops.add(new RouteOptimizer.RouteStop(stop.getNode().getId(),
                    stop.getProduct() == null ? null : stop.getProduct().getId(),
                    stop.getQuantity() == null ? 0 : stop.getQuantity(),
                    stop.getDistanceFromPreviousM(), stop.getCarriedWeightAfterKg()));
            previous = stop.getNode().getId();
        }
        if (total.compareTo(saved.getTotalDistanceM()) != 0) throw conflict("Saved route distance is inconsistent");
        var route = new RouteOptimizer.RouteResult(List.copyOf(resultStops), saved.getTotalDistanceM(),
                saved.getLoadDistanceKgM(), List.copyOf(fullPath));
        var comparison = new RouteCalculationService.RouteComparison(task.getId(), task.getWarehouse().getId(),
                route, null, RouteRecommendation.Source.valueOf(saved.getAlgorithm()));
        return new SavedRoute(saved.getId(), next, comparison, map(task, graph));
    }

    private Graph graph(PickingTask task) {
        Long warehouseId = task.getWarehouse().getId();
        return new Graph(nodes.findByWarehouseId(warehouseId), edges.findByWarehouseId(warehouseId));
    }

    private PickingMap map(PickingTask task, Graph graph) {
        return new PickingMap(task.getId(), task.getWarehouse().getId(),
                graph.nodes().stream().map(node -> new MapNode(node.getId(), node.getNodeCode(),
                        node.getNodeType(), node.getXCoordinate(), node.getYCoordinate())).toList(),
                graph.edges().stream().map(edge -> new MapEdge(edge.getFromNode().getId(),
                        edge.getToNode().getId(), edge.getDistanceM(), edge.isBidirectional())).toList());
    }

    private static ResponseStatusException conflict(String message) {
        return new ResponseStatusException(HttpStatus.CONFLICT, message);
    }

    private record Graph(List<WarehouseNode> nodes, List<WarehouseEdge> edges) {
    }

    public record MapNode(Long id, String code, String type, BigDecimal x, BigDecimal y) {
    }

    public record MapEdge(Long fromNodeId, Long toNodeId, BigDecimal distanceM, boolean bidirectional) {
    }

    public record PickingMap(Long taskId, Long warehouseId, List<MapNode> nodes, List<MapEdge> edges) {
    }

    public record SavedRoute(

            @Schema(description = "Persistent route ID", example = "5")
            Long routeId,

            @Schema(
                    description = "Zero-based index of the next route stop",
                    example = "0"
            )
            int step,

            @Schema(
                    description = """
                            Saved route information. The optimized field contains
                            the selected route. The recommendedAlgorithm field
                            identifies the selected strategy. The sShape field
                            is null for a saved route session.
                            """
            )
            RouteCalculationService.RouteComparison comparison,

            @Schema(description = "Warehouse navigation graph")
            PickingMap map

    ) {
    }

    public record State(

            @Schema(description = "Current task and collected quantities")
            TaskResponse task,

            @Schema(description = "Saved route, or null if no route exists")
            SavedRoute route

    ) {
    }

    public record Confirmation(

            @Schema(description = "Task with updated collection progress")
            TaskResponse task,

            @Schema(
                    description = "Zero-based index of the next route stop",
                    example = "1"
            )
            int step

    ) {
    }
}