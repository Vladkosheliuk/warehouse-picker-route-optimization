package com.warehouse.picker.controller;

import com.warehouse.picker.service.PickingRouteSessionService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.responses.ApiResponses;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/tasks/{taskId}/route")
@Tag(
        name = "Picking Route Sessions",
        description = "Store, restore and follow warehouse picking routes."
)
public class PickingRouteSessionController {

    private final PickingRouteSessionService service;

    public PickingRouteSessionController(
            PickingRouteSessionService service
    ) {
        this.service = service;
    }

    @GetMapping
    @Operation(
            summary = "Restore a saved picking route",
            description = """
                    Returns the current task, saved route, warehouse map
                    and picking progress.

                    Requires the PICKER role and ownership of the task.
                    The task must have IN_PROGRESS status.

                    If no route has been saved, the route field is null.
                    """
    )
    @ApiResponses({
            @ApiResponse(
                    responseCode = "200",
                    description = "Current picking state retrieved"
            ),
            @ApiResponse(
                    responseCode = "401",
                    description = "Authentication required",
                    content = @Content
            ),
            @ApiResponse(
                    responseCode = "403",
                    description = "Picker role or task ownership required",
                    content = @Content
            ),
            @ApiResponse(
                    responseCode = "404",
                    description = "Picking task not found",
                    content = @Content(
                            mediaType = "application/json",
                            schema = @Schema(
                                    ref = "#/components/schemas/ApiError"
                            )
                    )
            ),
            @ApiResponse(
                    responseCode = "409",
                    description = """
                            Invalid task status, inconsistent saved progress
                            or changed warehouse paths.
                            """,
                    content = @Content(
                            mediaType = "application/json",
                            schema = @Schema(
                                    ref = "#/components/schemas/ApiError"
                            )
                    )
            )
    })
    public PickingRouteSessionService.State restore(
            @Parameter(
                    description = "Picking task ID",
                    example = "15"
            )
            @PathVariable Long taskId,
            Authentication authentication
    ) {
        return service.restore(taskId, authentication);
    }

    @PostMapping
    @Operation(
            summary = "Prepare a picking route",
            description = """
                    Returns the existing saved route when available.

                    If no saved route exists, calculates and stores
                    a route for the remaining products.

                    Requires the PICKER role, task ownership
                    and IN_PROGRESS status.

                    For a task with previously collected products,
                    restartAtEntrance confirms that the picker has
                    returned to the entrance and secured those products.

                    An existing saved route is not replaced.
                    """
    )
    @ApiResponses({
            @ApiResponse(
                    responseCode = "200",
                    description = "Picking route prepared or restored"
            ),
            @ApiResponse(
                    responseCode = "400",
                    description = "Invalid request or route calculation data",
                    content = @Content(
                            mediaType = "application/json",
                            schema = @Schema(
                                    ref = "#/components/schemas/ApiError"
                            )
                    )
            ),
            @ApiResponse(
                    responseCode = "401",
                    description = "Authentication required",
                    content = @Content
            ),
            @ApiResponse(
                    responseCode = "403",
                    description = """
                            Insufficient permissions or invalid CSRF token.
                            """,
                    content = @Content
            ),
            @ApiResponse(
                    responseCode = "404",
                    description = "Picking task or required data not found",
                    content = @Content(
                            mediaType = "application/json",
                            schema = @Schema(
                                    ref = "#/components/schemas/ApiError"
                            )
                    )
            ),
            @ApiResponse(
                    responseCode = "409",
                    description = """
                            Invalid task status, no remaining products,
                            missing entrance confirmation or route conflict.
                            """,
                    content = @Content(
                            mediaType = "application/json",
                            schema = @Schema(
                                    ref = "#/components/schemas/ApiError"
                            )
                    )
            )
    })
    public PickingRouteSessionService.State build(
            @Parameter(
                    description = "Picking task ID",
                    example = "15"
            )
            @PathVariable Long taskId,
            @Valid @RequestBody BuildRequest request,
            Authentication authentication
    ) {
        return service.build(
                taskId,
                request.restartAtEntrance(),
                authentication
        );
    }

    @PostMapping("/confirm")
    @Operation(
            summary = "Confirm the current picking stop",
            description = """
                    Records the quantity collected at the expected
                    picking stop and advances the picking progress.

                    Requires the PICKER role, task ownership
                    and IN_PROGRESS status.

                    Repeated confirmations, outdated route IDs
                    and incorrect stop orders are rejected.

                    The final exit is not a product collection stop.
                    """
    )
    @ApiResponses({
            @ApiResponse(
                    responseCode = "200",
                    description = "Picking stop confirmed"
            ),
            @ApiResponse(
                    responseCode = "400",
                    description = "Invalid route ID or stop order",
                    content = @Content(
                            mediaType = "application/json",
                            schema = @Schema(
                                    ref = "#/components/schemas/ApiError"
                            )
                    )
            ),
            @ApiResponse(
                    responseCode = "401",
                    description = "Authentication required",
                    content = @Content
            ),
            @ApiResponse(
                    responseCode = "403",
                    description = """
                            Insufficient permissions or invalid CSRF token.
                            """,
                    content = @Content
            ),
            @ApiResponse(
                    responseCode = "404",
                    description = "Picking task not found",
                    content = @Content(
                            mediaType = "application/json",
                            schema = @Schema(
                                    ref = "#/components/schemas/ApiError"
                            )
                    )
            ),
            @ApiResponse(
                    responseCode = "409",
                    description = """
                            Saved route changed, stop already confirmed,
                            incorrect picking sequence or inconsistent progress.
                            """,
                    content = @Content(
                            mediaType = "application/json",
                            schema = @Schema(
                                    ref = "#/components/schemas/ApiError"
                            )
                    )
            )
    })
    public PickingRouteSessionService.Confirmation confirm(
            @Parameter(
                    description = "Picking task ID",
                    example = "15"
            )
            @PathVariable Long taskId,
            @Valid @RequestBody ConfirmRequest request,
            Authentication authentication
    ) {
        return service.confirm(
                taskId,
                request.routeId(),
                request.stopOrder(),
                authentication
        );
    }

    public record BuildRequest(
            @Schema(
                    description = """
                            Confirms a return to the warehouse entrance
                            before creating a route for remaining products.
                            """,
                    example = "false",
                    defaultValue = "false"
            )
            boolean restartAtEntrance
    ) {
    }

    public record ConfirmRequest(
            @NotNull
            @Positive
            @Schema(
                    description = "Current saved route ID",
                    example = "5"
            )
            Long routeId,

            @NotNull
            @Positive
            @Schema(
                    description = "Expected picking stop number, starting at 1",
                    example = "1"
            )
            Integer stopOrder
    ) {
    }
}