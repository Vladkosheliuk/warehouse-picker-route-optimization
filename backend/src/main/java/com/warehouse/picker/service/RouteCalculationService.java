package com.warehouse.picker.service;

import com.warehouse.picker.dto.WarehouseMapDTO.NodeType;
import com.warehouse.picker.algorithm.RouteOptimizer;
import com.warehouse.picker.algorithm.RouteRecommendation;
import com.warehouse.picker.algorithm.SShapeRoutePlanner;
import com.warehouse.picker.entity.*;
import com.warehouse.picker.repository.*;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.NoSuchElementException;
import java.util.Map;
import java.util.stream.Collectors;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

@Service
public class RouteCalculationService {

    private static final Logger log =
            LoggerFactory.getLogger(RouteCalculationService.class);

    private final PickingTaskRepository taskRepository;
    private final PickingTaskItemRepository taskItemRepository;
    private final WarehouseNodeRepository nodeRepository;
    private final WarehouseEdgeRepository edgeRepository;
    private final ProductLocationRepository locationRepository;
    private final RouteOptimizer routeOptimizer;
    private final SShapeRoutePlanner sShapeRoutePlanner;

    public RouteCalculationService(
            PickingTaskRepository taskRepository,
            PickingTaskItemRepository taskItemRepository,
            WarehouseNodeRepository nodeRepository,
            WarehouseEdgeRepository edgeRepository,
            ProductLocationRepository locationRepository,
            RouteOptimizer routeOptimizer,
            SShapeRoutePlanner sShapeRoutePlanner
    ) {
        this.taskRepository = taskRepository;
        this.taskItemRepository = taskItemRepository;
        this.nodeRepository = nodeRepository;
        this.edgeRepository = edgeRepository;
        this.locationRepository = locationRepository;
        this.routeOptimizer = routeOptimizer;
        this.sShapeRoutePlanner = sShapeRoutePlanner;
    }

    @Transactional(readOnly = true)
    public RouteComparison calculateRoutes(Long taskId) {
        PickingTask task = taskRepository.findById(taskId)
                .orElseThrow(() -> new NoSuchElementException("Picking task not found: " + taskId));
        Long warehouseId = task.getWarehouse().getId();
        List<WarehouseNode> nodes = nodeRepository.findByWarehouseId(warehouseId);
        List<WarehouseEdge> edges = edgeRepository.findByWarehouseId(warehouseId);
        List<PickingTaskItem> taskItems = taskItemRepository.findByTaskId(taskId);

        return calculateRoutes(task, taskItems, nodes, edges);
    }

    // Reuse the locked task and graph already loaded by the picking session.
    RouteComparison calculateRoutes(
            PickingTask task,
            List<PickingTaskItem> taskItems,
            List<WarehouseNode> nodes,
            List<WarehouseEdge> edges
    ) {
        Long taskId = task.getId();
        Long warehouseId = task.getWarehouse().getId();
        WarehouseNode entrance = nodes.stream()
                .filter(node -> NodeType.ENTRANCE.name().equals(node.getNodeType()))
                .findFirst().orElseThrow(() -> new IllegalStateException("Warehouse has no entrance"));
        WarehouseNode exit = nodes.stream()
                .filter(node -> NodeType.EXIT.name().equals(node.getNodeType()))
                .findFirst().orElseThrow(() -> new IllegalStateException("Warehouse has no exit"));
        if (taskItems.isEmpty()) {
            throw new IllegalStateException("Picking task contains no items");
        }
        long loadStarted = System.nanoTime();
        List<ProductLocation> locations = locationRepository.findByNodeWarehouseId(warehouseId);
        Map<Long, List<ProductLocation>> locationsByProduct = locations.stream()
                .filter(location -> location.getQuantity() > 0)
                .collect(Collectors.groupingBy(location -> location.getProduct().getId()));
        long inventoryLoaded = System.nanoTime();
        List<RouteOptimizer.PickLocation> pickLocations = new ArrayList<>();
        List<RouteOptimizer.PickLocation> availableStock = new ArrayList<>();
        boolean hasAlternativeAllocation = false;

        for (PickingTaskItem item : taskItems) {
            int remainingQuantity = item.getRequiredQuantity() - item.getCollectedQuantity();
            if (remainingQuantity <= 0) continue;
            Product product = item.getProduct();
            List<ProductLocation> availableLocations = locationsByProduct
                    .getOrDefault(product.getId(), List.of()).stream()
                    .sorted(Comparator.comparing(location -> location.getNode().getId()))
                    .toList();
            long totalStock = availableLocations.stream().mapToLong(ProductLocation::getQuantity).sum();
            if (totalStock < remainingQuantity) {
                throw new IllegalStateException("Insufficient stock for product: " + product.getSku());
            }
            if (availableLocations.size() > 1 && totalStock > remainingQuantity) {
                hasAlternativeAllocation = true;
            }
            for (ProductLocation location : availableLocations) {
                availableStock.add(new RouteOptimizer.PickLocation(location.getNode().getId(),
                        product.getId(), location.getQuantity(), product.getWeightKg()));
                // Preserve the original baseline allocation; both planners see the same inventory.
                if (remainingQuantity == 0) continue;
                int quantityToPick = Math.min(remainingQuantity, location.getQuantity());
                pickLocations.add(new RouteOptimizer.PickLocation(location.getNode().getId(),
                        product.getId(), quantityToPick, product.getWeightKg()));
                remainingQuantity -= quantityToPick;
            }
        }
        if (pickLocations.isEmpty()) {
            throw new IllegalStateException("No remaining products to pick");
        }
        long optimizationStarted = System.nanoTime();
        RouteRecommendation.Decision optimizedDecision = hasAlternativeAllocation
                ? routeOptimizer.optimizeInventoryWithDecision(
                entrance.getId(), exit.getId(), pickLocations,
                availableStock, nodes, edges)
                : new RouteRecommendation.Decision(
                routeOptimizer.optimize(entrance.getId(), exit.getId(), pickLocations, nodes, edges),
                RouteRecommendation.Source.OPTIMIZED);
        RouteOptimizer.RouteResult sShape;
        try {
            sShape = sShapeRoutePlanner.plan(entrance.getId(), exit.getId(), pickLocations, nodes, edges);
        } catch (IllegalArgumentException ex) {
            if (!"No path exists between the selected nodes".equals(ex.getMessage())) {
                throw ex;
            }
            // The baseline cannot visit the selected locations in its prescribed order.
            // Keep the valid optimized route, but do not fabricate a baseline metric.
            sShape = null;
        }
        RouteRecommendation.Decision recommendation =
                RouteRecommendation.decide(sShape, optimizedDecision.route());

        if (recommendation.route() == null) {
            throw new IllegalStateException("No feasible picking route was found");
        }

        RouteRecommendation.Source source =
                recommendation.source() == RouteRecommendation.Source.S_SHAPE
                        || optimizedDecision.source() == RouteRecommendation.Source.S_SHAPE
                        ? RouteRecommendation.Source.S_SHAPE
                        : RouteRecommendation.Source.OPTIMIZED;

        log.atInfo()
                .addKeyValue("event", "route_calculated")
                .addKeyValue("task_id", taskId)
                .addKeyValue("warehouse_id", warehouseId)
                .addKeyValue("algorithm", source.name())
                .addKeyValue("inventory_ms", (inventoryLoaded - loadStarted) / 1_000_000)
                .addKeyValue("optimization_ms", (System.nanoTime() - optimizationStarted) / 1_000_000)
                .log("Picking route calculated");

        return new RouteComparison(taskId, warehouseId, recommendation.route(), sShape, source);
    }

    public record RouteComparison(
            Long taskId,
            Long warehouseId,
            RouteOptimizer.RouteResult optimized,
            RouteOptimizer.RouteResult sShape,
            RouteRecommendation.Source recommendedAlgorithm
    ) {
    }
}
