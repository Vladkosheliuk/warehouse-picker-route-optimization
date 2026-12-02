package com.warehouse.picker.controller;

import com.warehouse.picker.dto.ApiError;
import com.warehouse.picker.dto.InventoryDto.AddInventoryRequest;
import com.warehouse.picker.dto.InventoryDto.InventoryItem;
import com.warehouse.picker.dto.InventoryDto.ImportInventoryRequest;
import com.warehouse.picker.service.InventoryService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.responses.ApiResponses;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/catalog/warehouses/{warehouseId}/inventory")
@Tag(name = "Product Catalog")
public class InventoryController {

    private final InventoryService service;

    public InventoryController(InventoryService service) {
        this.service = service;
    }

    @GetMapping
    @Operation(summary = "List warehouse inventory (MANAGER)",
            description = "Returns one row per product and storage location, including zero stock.")
    @ApiResponses({
            @ApiResponse(responseCode = "200", description = "Inventory retrieved"),
            @ApiResponse(responseCode = "401", description = "Authentication required", content = @Content),
            @ApiResponse(responseCode = "403", description = "Manager role required", content = @Content),
            @ApiResponse(responseCode = "404", description = "Warehouse not found",
                    content = @Content(mediaType = "application/json", schema = @Schema(implementation = ApiError.class)))
    })
    public List<InventoryItem> getInventory(@PathVariable Long warehouseId) {
        return service.getInventory(warehouseId);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @Operation(summary = "Add product to warehouse inventory (MANAGER)",
            description = "Creates a product or reuses a matching SKU and assigns it to a new STORAGE location. " +
                    "Does not overwrite existing product data or stock.")
    @ApiResponses({
            @ApiResponse(responseCode = "201", description = "Inventory location created"),
            @ApiResponse(responseCode = "400", description = "Invalid product or storage location data",
                    content = @Content(mediaType = "application/json", schema = @Schema(implementation = ApiError.class))),
            @ApiResponse(responseCode = "401", description = "Authentication required", content = @Content),
            @ApiResponse(responseCode = "403", description = "Manager role required", content = @Content),
            @ApiResponse(responseCode = "404", description = "Warehouse or storage location not found",
                    content = @Content(mediaType = "application/json", schema = @Schema(implementation = ApiError.class))),
            @ApiResponse(responseCode = "409", description = "Conflicting SKU or existing inventory location",
                    content = @Content(mediaType = "application/json", schema = @Schema(implementation = ApiError.class)))
    })
    public InventoryItem addInventory(
            @PathVariable Long warehouseId,
            @Valid @RequestBody AddInventoryRequest request
    ) {
        return service.addInventory(warehouseId, request);
    }

    @PutMapping("/{locationId}")
    @Operation(
            summary = "Update an inventory position (MANAGER)",
            description = "Updates product information and storage position. " +
                    "Products used in open picking tasks cannot be modified."
    )
    @ApiResponses({
            @ApiResponse(responseCode = "200",
                    description = "Inventory position updated"),
            @ApiResponse(responseCode = "400",
                    description = "Invalid inventory data",
                    content = @Content(
                            schema = @Schema(implementation = ApiError.class))),
            @ApiResponse(responseCode = "401",
                    description = "Authentication required",
                    content = @Content),
            @ApiResponse(responseCode = "403",
                    description = "Manager role required",
                    content = @Content),
            @ApiResponse(responseCode = "404",
                    description = "Inventory position or location not found",
                    content = @Content(
                            schema = @Schema(implementation = ApiError.class))),
            @ApiResponse(responseCode = "409",
                    description = "Active picking task or conflicting inventory data",
                    content = @Content(
                            schema = @Schema(implementation = ApiError.class)))
    })
    public InventoryItem updateInventory(
            @PathVariable Long warehouseId,
            @PathVariable Long locationId,
            @Valid @RequestBody AddInventoryRequest request
    ) {
        return service.updateInventory(
                warehouseId,
                locationId,
                request
        );
    }

    @PostMapping("/import")
    @ResponseStatus(HttpStatus.CREATED)
    @Operation(summary = "Import warehouse inventory (MANAGER)",
            description = "Adds 1–200 inventory positions atomically. If any item fails, none are saved. Existing stock is not overwritten.")
    @ApiResponses({
            @ApiResponse(responseCode = "201", description = "All positions created"),
            @ApiResponse(responseCode = "400", description = "Invalid inventory data",
                    content = @Content(mediaType = "application/json", schema = @Schema(implementation = ApiError.class))),
            @ApiResponse(responseCode = "401", description = "Authentication required", content = @Content),
            @ApiResponse(responseCode = "403", description = "Manager role required", content = @Content),
            @ApiResponse(responseCode = "404", description = "Warehouse or storage location not found",
                    content = @Content(mediaType = "application/json", schema = @Schema(implementation = ApiError.class))),
            @ApiResponse(responseCode = "409", description = "Conflicting SKU or existing inventory location",
                    content = @Content(mediaType = "application/json", schema = @Schema(implementation = ApiError.class)))
    })
    public List<InventoryItem> importInventory(
            @PathVariable Long warehouseId,
            @Valid @RequestBody ImportInventoryRequest request
    ) {
        return service.importInventory(warehouseId, request.items());
    }
}
