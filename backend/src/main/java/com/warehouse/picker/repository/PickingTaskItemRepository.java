package com.warehouse.picker.repository;

import com.warehouse.picker.entity.PickingTaskItem;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Collection;
import java.util.List;
import java.util.Optional;

public interface PickingTaskItemRepository
        extends JpaRepository<PickingTaskItem, Long> {

    @EntityGraph(attributePaths = "product")
    List<PickingTaskItem> findByTaskId(Long taskId);

    @EntityGraph(attributePaths = "product")
    List<PickingTaskItem> findByTaskIdIn(Collection<Long> taskIds);

    Optional<PickingTaskItem> findByTaskIdAndProductId(
            Long taskId,
            Long productId
    );

    boolean existsByProductIdAndTaskStatusIn(
            Long productId,
            Collection<String> statuses
    );
}
