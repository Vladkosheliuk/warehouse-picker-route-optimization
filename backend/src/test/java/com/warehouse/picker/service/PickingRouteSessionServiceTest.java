package com.warehouse.picker.service;

import com.warehouse.picker.algorithm.ShortestPathFinder;
import com.warehouse.picker.entity.*;
import com.warehouse.picker.repository.*;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.web.server.ResponseStatusException;

import java.math.BigDecimal;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class PickingRouteSessionServiceTest {

    @Mock private PickingTaskService taskService;
    @Mock private PickingTaskItemRepository items;
    @Mock private PickingRouteRepository routes;
    @Mock private RouteStopRepository stops;
    @Mock private WarehouseNodeRepository nodes;
    @Mock private WarehouseEdgeRepository edges;
    @Mock private RouteCalculationService calculator;
    @Mock private ShortestPathFinder pathFinder;
    @InjectMocks private PickingRouteSessionService service;

    private final Authentication auth = new UsernamePasswordAuthenticationToken("picker", "test");
    private PickingTask task;
    private PickingRoute route;
    private PickingTaskItem item;
    private List<RouteStop> planned;
    private User picker;

    @BeforeEach
    void setUp() {
        picker = identified(new User(), 7L);
        task = identified(new PickingTask(), 11L);
        task.setStatus("IN_PROGRESS");
        task.setAssignedPicker(picker);
        task.setWarehouse(identified(new Warehouse(), 1L));
        route = identified(new PickingRoute(), 9L);
        route.setTask(task);
        Product product = identified(new Product(), 2L);
        item = identified(new PickingTaskItem(), 3L);
        item.setTask(task);
        item.setProduct(product);
        item.setRequiredQuantity(5);
        item.setCollectedQuantity(0);
        WarehouseNode storage = identified(new WarehouseNode(), 4L);
        storage.setNodeType("STORAGE");
        WarehouseNode exit = identified(new WarehouseNode(), 5L);
        exit.setNodeType("EXIT");
        planned = List.of(stop(1, storage, product, 2), stop(2, storage, product, 3),
                stop(3, exit, null, null));
    }

    @Test
    void repeatedConfirmationCannotCollectTwiceEvenForSameProduct() {
        givenRoute();
        assertEquals(1, service.confirm(11L, 9L, 1, auth).step());
        assertEquals(2, item.getCollectedQuantity());

        var duplicate = assertThrows(ResponseStatusException.class,
                () -> service.confirm(11L, 9L, 1, auth));
        assertEquals(HttpStatus.CONFLICT, duplicate.getStatusCode());
        assertEquals(2, item.getCollectedQuantity());
        verify(items, times(1)).save(item);

        assertEquals(2, service.confirm(11L, 9L, 2, auth).step());
        assertEquals(5, item.getCollectedQuantity());
    }

    @Test
    void rejectsOutOfOrderAndExitAsCollection() {
        givenRoute();
        assertThrows(ResponseStatusException.class, () -> service.confirm(11L, 9L, 2, auth));
        assertThrows(ResponseStatusException.class, () -> service.confirm(11L, 9L, 3, auth));
        assertEquals(0, item.getCollectedQuantity());
        verify(items, never()).save(any());
    }

    @Test
    void rejectsDifferentRouteId() {
        givenActor();
        when(routes.findByTaskId(11L)).thenReturn(List.of(route));
        assertThrows(ResponseStatusException.class, () -> service.confirm(11L, 99L, 1, auth));
        verifyNoInteractions(items, stops);
    }

    @Test
    void checksOwnershipBeforeReadingOrChangingRoute() {
        givenActor();
        doThrow(new ResponseStatusException(HttpStatus.FORBIDDEN))
                .when(taskService).checkOwnership(task, picker);
        var error = assertThrows(ResponseStatusException.class,
                () -> service.confirm(11L, 9L, 1, auth));
        assertEquals(HttpStatus.FORBIDDEN, error.getStatusCode());
        verifyNoInteractions(items, routes, stops);
    }

    @Test
    void oldPartiallyCollectedOrderRequiresExplicitRestart() {
        givenActor();
        item.setCollectedQuantity(2);
        when(items.findByTaskId(11L)).thenReturn(List.of(item));
        when(routes.findByTaskId(11L)).thenReturn(List.of());
        assertThrows(ResponseStatusException.class, () -> service.build(11L, false, auth));
        verifyNoInteractions(calculator, stops, nodes, edges);
    }

    @Test
    void restoresRemainingStepAndReconstructsThePathWithoutReoptimizing() {
        givenRoute();
        item.setCollectedQuantity(2);
        WarehouseNode entrance = identified(new WarehouseNode(), 1L);
        entrance.setNodeType("ENTRANCE");
        List<WarehouseNode> graph = List.of(entrance, planned.get(0).getNode(), planned.get(2).getNode());
        List<WarehouseEdge> graphEdges = List.of();
        planned.get(0).setDistanceFromPreviousM(new BigDecimal("8.00"));
        planned.get(1).setDistanceFromPreviousM(BigDecimal.ZERO);
        planned.get(2).setDistanceFromPreviousM(new BigDecimal("12.00"));
        route.setTotalDistanceM(new BigDecimal("20.00"));
        route.setLoadDistanceKgM(new BigDecimal("15.000"));
        route.setAlgorithm("OPTIMIZED");
        when(nodes.findByWarehouseId(1L)).thenReturn(graph);
        when(edges.findByWarehouseId(1L)).thenReturn(graphEdges);
        when(pathFinder.findShortestPath(1L, 4L, graph, graphEdges))
                .thenReturn(new ShortestPathFinder.PathResult(List.of(1L, 4L), new BigDecimal("8.00")));
        when(pathFinder.findShortestPath(4L, 4L, graph, graphEdges))
                .thenReturn(new ShortestPathFinder.PathResult(List.of(4L), BigDecimal.ZERO));
        when(pathFinder.findShortestPath(4L, 5L, graph, graphEdges))
                .thenReturn(new ShortestPathFinder.PathResult(List.of(4L, 5L), new BigDecimal("12.00")));

        var restored = service.restore(11L, auth).route();
        assertEquals(9L, restored.routeId());
        assertEquals(1, restored.step());
        assertEquals(List.of(1L, 4L, 5L), restored.comparison().optimized().fullPathNodeIds());
        assertEquals(new BigDecimal("20.00"), restored.comparison().optimized().totalDistanceM());
        verifyNoInteractions(calculator);
        verify(items, never()).save(any());
    }

    private void givenActor() {
        when(taskService.currentUser(auth)).thenReturn(picker);
        when(taskService.lockTask(11L)).thenReturn(task);
    }

    private void givenRoute() {
        givenActor();
        when(routes.findByTaskId(11L)).thenReturn(List.of(route));
        when(items.findByTaskId(11L)).thenReturn(List.of(item));
        when(stops.findByRouteIdOrderByStopOrderAsc(9L)).thenReturn(planned);
    }

    private RouteStop stop(int order, WarehouseNode node, Product product, Integer quantity) {
        RouteStop result = new RouteStop();
        result.setRoute(route);
        result.setStopOrder(order);
        result.setNode(node);
        result.setProduct(product);
        result.setQuantity(quantity);
        return result;
    }

    private <T> T identified(T value, long id) {
        ReflectionTestUtils.setField(value, "id", id);
        return value;
    }
}
