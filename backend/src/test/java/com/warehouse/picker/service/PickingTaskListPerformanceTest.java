package com.warehouse.picker.service;

import com.warehouse.picker.entity.PickingTask;
import com.warehouse.picker.entity.PickingTaskItem;
import com.warehouse.picker.entity.Product;
import com.warehouse.picker.entity.User;
import com.warehouse.picker.entity.Warehouse;
import com.warehouse.picker.repository.PickingTaskItemRepository;
import com.warehouse.picker.repository.PickingTaskRepository;
import com.warehouse.picker.repository.ProductLocationRepository;
import com.warehouse.picker.repository.ProductRepository;
import com.warehouse.picker.repository.UserRepository;
import com.warehouse.picker.repository.WarehouseRepository;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;
import com.warehouse.picker.dto.PickingTaskDto.CollectRequest;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class PickingTaskListPerformanceTest {

    @Mock
    private PickingTaskRepository tasks;
    @Mock
    private PickingTaskItemRepository taskItems;
    @Mock
    private WarehouseRepository warehouses;
    @Mock
    private UserRepository users;
    @Mock
    private ProductRepository products;
    @Mock
    private ProductLocationRepository locations;

    @InjectMocks
    private PickingTaskService service;

    @Test
    void loadsItemsInOneBatchAndKeepsThemWithTheirOwnTasks() {
        User picker = picker();
        Warehouse warehouse = new Warehouse();
        ReflectionTestUtils.setField(warehouse, "id", 1L);
        warehouse.setName("Test warehouse");

        PickingTask first = task(5L, picker, warehouse);
        PickingTask second = task(6L, picker, warehouse);
        PickingTask empty = task(7L, picker, warehouse);

        PickingTaskItem firstItem = item(11L, first, 1);
        PickingTaskItem secondItem = item(12L, second, 2);
        PickingTaskItem thirdItem = item(13L, second, 3);

        when(users.findByUsername("picker")).thenReturn(Optional.of(picker));
        when(tasks.findByAssignedPickerId(7L)).thenReturn(List.of(first, second, empty));
        when(taskItems.findByTaskIdIn(List.of(5L, 6L, 7L)))
                .thenReturn(List.of(thirdItem, firstItem, secondItem));

        var result = service.listMine(
                new UsernamePasswordAuthenticationToken("picker", "test")
        );

        assertEquals(List.of(7L, 6L, 5L), result.stream().map(task -> task.id()).toList());
        assertEquals(0, result.get(0).items().size());
        assertEquals(2, result.get(1).items().size());
        assertEquals(12L, result.get(1).items().get(0).id());
        assertEquals(3, result.get(1).items().get(1).collectedQuantity());
        assertEquals(11L, result.get(2).items().get(0).id());

        verify(taskItems).findByTaskIdIn(List.of(5L, 6L, 7L));
        verify(taskItems, never()).findByTaskId(anyLong());
    }

    @Test
    void skipsItemQueryWhenPickerHasNoTasks() {
        User picker = picker();
        when(users.findByUsername("picker")).thenReturn(Optional.of(picker));
        when(tasks.findByAssignedPickerId(7L)).thenReturn(List.of());

        var result = service.listMine(
                new UsernamePasswordAuthenticationToken("picker", "test")
        );

        assertEquals(0, result.size());
        verifyNoInteractions(taskItems);
    }

    @Test
    void legacyCollectionEndpointCannotBypassAnExistingSavedRoute() {
        User picker = picker();
        Warehouse warehouse = new Warehouse();
        PickingTask task = task(5L, picker, warehouse);
        when(users.findByUsername("picker")).thenReturn(Optional.of(picker));
        when(tasks.findByIdForUpdate(5L)).thenReturn(Optional.of(task));
        when(tasks.hasSavedPickingRoute(5L)).thenReturn(true);
        var error = assertThrows(ResponseStatusException.class,
                () -> service.collect(5L, 11L, new CollectRequest(1),
                        new UsernamePasswordAuthenticationToken("picker", "test")));
        assertEquals(HttpStatus.CONFLICT, error.getStatusCode());
        verifyNoInteractions(taskItems);
    }

    private User picker() {
        User user = new User();
        ReflectionTestUtils.setField(user, "id", 7L);
        user.setUsername("picker");
        user.setRole("PICKER");
        return user;
    }

    private PickingTask task(Long id, User picker, Warehouse warehouse) {
        PickingTask task = new PickingTask();
        ReflectionTestUtils.setField(task, "id", id);
        task.setAssignedPicker(picker);
        task.setWarehouse(warehouse);
        task.setStatus("IN_PROGRESS");
        return task;
    }

    private PickingTaskItem item(Long id, PickingTask task, int collected) {
        Product product = new Product();
        ReflectionTestUtils.setField(product, "id", id);
        product.setName("Test product " + id);
        product.setSku("SKU-" + id);

        PickingTaskItem item = new PickingTaskItem();
        ReflectionTestUtils.setField(item, "id", id);
        item.setTask(task);
        item.setProduct(product);
        item.setRequiredQuantity(5);
        item.setCollectedQuantity(collected);
        return item;
    }
}
