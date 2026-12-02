package com.warehouse.picker.controller;

import com.warehouse.picker.repository.WarehouseNodeRepository;
import com.warehouse.picker.repository.WarehouseEdgeRepository;
import com.warehouse.picker.service.PickingTaskService;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;

import org.springframework.security.core.Authentication;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import java.math.BigDecimal;
import java.util.List;

@RestController
@RequestMapping("/api/tasks")
@Tag(name = "Picking Navigation")
public class PickingTaskMapController {

    private final PickingTaskService taskService;
    private final WarehouseNodeRepository nodeRepository;
    private final WarehouseEdgeRepository edgeRepository;

    public PickingTaskMapController(
            PickingTaskService taskService,
            WarehouseNodeRepository nodeRepository,
            WarehouseEdgeRepository edgeRepository
    ) {
        this.taskService = taskService;
        this.nodeRepository = nodeRepository;
        this.edgeRepository = edgeRepository;
    }

    @GetMapping("/{taskId}/map")
    @Transactional(readOnly = true)
    @Operation(
            summary = "Get the warehouse map for a picking task",
            description = "Returns a warehouse graph with database node IDs. "
                    + "Pickers can access their own active tasks only."
    )
    public TaskMapResponse getTaskMap(
            @PathVariable Long taskId,
            Authentication authentication
    ) {
        taskService.assertRouteAccessible(
                taskId,
                authentication
        );

        var task = taskService.findOne(
                taskId,
                authentication
        );

        Long warehouseId = task.warehouseId();

        List<MapNode> nodes = nodeRepository
                .findByWarehouseId(warehouseId)
                .stream()
                .map(node -> new MapNode(
                        node.getId(),
                        node.getNodeCode(),
                        node.getNodeType(),
                        node.getXCoordinate(),
                        node.getYCoordinate()
                ))
                .toList();

        List<MapEdge> edges = edgeRepository
                .findByWarehouseId(warehouseId)
                .stream()
                .map(edge -> new MapEdge(
                        edge.getFromNode().getId(),
                        edge.getToNode().getId(),
                        edge.getDistanceM(),
                        edge.isBidirectional()
                ))
                .toList();

        return new TaskMapResponse(
                taskId,
                warehouseId,
                nodes,
                edges
        );
    }

    public record MapNode(
            Long id,
            String code,
            String type,
            BigDecimal x,
            BigDecimal y
    ) {
    }

    public record MapEdge(
            Long fromNodeId,
            Long toNodeId,
            BigDecimal distanceM,
            boolean bidirectional
    ) {
    }

    public record TaskMapResponse(
            Long taskId,
            Long warehouseId,
            List<MapNode> nodes,
            List<MapEdge> edges
    ) {
    }
}