package com.warehouse.picker.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.PositiveOrZero;
import jakarta.validation.constraints.Size;

import java.math.BigDecimal;
import java.util.List;

public final class InventoryDto {

    private InventoryDto() {
    }

    public record AddInventoryRequest(
            @NotBlank @Size(max = 50) String sku,
            @NotBlank @Size(max = 200) String name,
            @NotNull @DecimalMin("0.001")
            @Digits(integer = 7, fraction = 3) BigDecimal weightKg,
            @NotBlank @Size(max = 50) String locationCode,
            @NotNull @PositiveOrZero Integer quantity
    ) {
    }

    public record ImportInventoryRequest(
            @NotNull @Size(min = 1, max = 200)
            List<@NotNull @Valid AddInventoryRequest> items
    ) {
    }

    public record InventoryItem(
            Long locationId,
            Long productId,
            String sku,
            String name,
            BigDecimal weightKg,
            Long nodeId,
            String locationCode,
            Integer quantity
    ) {
    }
}
