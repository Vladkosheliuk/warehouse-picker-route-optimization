package com.warehouse.picker.mapper;

import com.warehouse.picker.dto.PickingTaskDto.ItemResponse;
import com.warehouse.picker.dto.PickingTaskDto.TaskResponse;
import com.warehouse.picker.entity.PickingTask;
import com.warehouse.picker.entity.PickingTaskItem;
import com.warehouse.picker.entity.User;

import java.util.Comparator;
import java.util.List;

public final class PickingTaskMapper {
    private PickingTaskMapper() {
    }

    public static TaskResponse toResponse(
            PickingTask task,
            List<PickingTaskItem> items
    ) {
        List<ItemResponse> lines = items.stream()
                .sorted(Comparator.comparing(
                        PickingTaskItem::getId
                ))
                .map(item -> new ItemResponse(
                        item.getId(),
                        item.getProduct().getId(),
                        item.getProduct().getSku(),
                        item.getProduct().getName(),
                        item.getRequiredQuantity(),
                        item.getCollectedQuantity()
                ))
                .toList();

        User picker = task.getAssignedPicker();

        return new TaskResponse(
                task.getId(),
                task.getWarehouse().getId(),
                task.getWarehouse().getName(),
                picker == null ? null : picker.getId(),
                picker == null ? null : picker.getUsername(),
                task.getStatus(),
                task.getCreatedAt(),
                task.getStartedAt(),
                task.getCompletedAt(),
                lines
        );
    }
}
