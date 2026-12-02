package com.warehouse.picker.service;

import com.warehouse.picker.dto.PickingTaskDto.AssignRequest;
import com.warehouse.picker.dto.PickingTaskDto.CreateRequest;
import com.warehouse.picker.dto.PickingTaskDto.TaskResponse;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class PickingTaskAssignmentService {

    private final PickingTaskService tasks;
    private final PickingRouteSessionService routes;

    public PickingTaskAssignmentService(
            PickingTaskService tasks,
            PickingRouteSessionService routes
    ) {
        this.tasks = tasks;
        this.routes = routes;
    }

    @Transactional
    public TaskResponse create(
            CreateRequest request,
            Authentication authentication
    ) {
        TaskResponse task = tasks.create(request, authentication);

        routes.prepareForAssignment(task.id());

        return task;
    }

    @Transactional
    public TaskResponse assign(
            Long id,
            AssignRequest request,
            Authentication authentication
    ) {
        TaskResponse task = tasks.assign(
                id,
                request,
                authentication
        );

        routes.prepareForAssignment(task.id());

        return task;
    }
}
