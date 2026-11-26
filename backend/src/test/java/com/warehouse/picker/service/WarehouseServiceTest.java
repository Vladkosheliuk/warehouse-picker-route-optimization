package com.warehouse.picker.service;

import com.warehouse.picker.entity.Warehouse;
import com.warehouse.picker.repository.WarehouseRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.dao.DataIntegrityViolationException;

import java.util.List;
import java.util.NoSuchElementException;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class WarehouseServiceTest {

    @Mock
    private WarehouseRepository warehouseRepository;

    @InjectMocks
    private WarehouseService warehouseService;

    private Warehouse warehouse;

    @BeforeEach
    void setUp() {
        warehouse = new Warehouse();
        warehouse.setName("Main Warehouse");
        warehouse.setDescription("Primary warehouse");
    }

    @Test
    void getAllWarehouses_shouldReturnWarehouseList() {
        when(warehouseRepository.findAll())
                .thenReturn(List.of(warehouse));

        List<Warehouse> result = warehouseService.getAllWarehouses();

        assertEquals(1, result.size());
        assertEquals("Main Warehouse", result.get(0).getName());

        verify(warehouseRepository).findAll();
    }

    @Test
    void getWarehouseById_shouldReturnWarehouseWhenExists() {
        when(warehouseRepository.findById(1L))
                .thenReturn(Optional.of(warehouse));

        Warehouse result = warehouseService.getWarehouseById(1L);

        assertSame(warehouse, result);
        verify(warehouseRepository).findById(1L);
    }

    @Test
    void getWarehouseById_shouldThrowExceptionWhenNotFound() {
        when(warehouseRepository.findById(999L))
                .thenReturn(Optional.empty());

        NoSuchElementException exception = assertThrows(
                NoSuchElementException.class,
                () -> warehouseService.getWarehouseById(999L)
        );

        assertEquals(
                "Warehouse not found with id: 999",
                exception.getMessage()
        );

        verify(warehouseRepository).findById(999L);
    }

    @Test
    void getAllWarehouses_shouldReturnEmptyList() {
        when(warehouseRepository.findAll())
                .thenReturn(List.of());

        List<Warehouse> result = warehouseService.getAllWarehouses();

        assertTrue(result.isEmpty());
        verify(warehouseRepository).findAll();
    }

    @Test
    void createWarehouse_shouldSaveWarehouse() {
        when(warehouseRepository.save(warehouse))
                .thenReturn(warehouse);

        Warehouse result = warehouseService.createWarehouse(warehouse);

        assertSame(warehouse, result);
        verify(warehouseRepository).save(warehouse);
    }

    @Test
    void updateWarehouse_shouldUpdateExistingWarehouse() {
        Warehouse updatedData = new Warehouse();
        updatedData.setName("Updated Warehouse");
        updatedData.setDescription("Updated description");

        when(warehouseRepository.findById(1L))
                .thenReturn(Optional.of(warehouse));

        when(warehouseRepository.save(warehouse))
                .thenReturn(warehouse);

        Warehouse result = warehouseService.updateWarehouse(1L, updatedData);

        assertEquals("Updated Warehouse", result.getName());
        assertEquals("Updated description", result.getDescription());

        verify(warehouseRepository).findById(1L);
        verify(warehouseRepository).save(warehouse);
    }

    @Test
    void updateWarehouse_shouldThrowExceptionWhenNotFound() {
        Warehouse updatedData = new Warehouse();
        updatedData.setName("Updated Warehouse");

        when(warehouseRepository.findById(999L))
                .thenReturn(Optional.empty());

        assertThrows(
                NoSuchElementException.class,
                () -> warehouseService.updateWarehouse(999L, updatedData)
        );

        verify(warehouseRepository, never()).save(any());
    }

    @Test
    void deleteWarehouse_shouldDeleteExistingWarehouse() {
        when(warehouseRepository.findById(1L))
                .thenReturn(Optional.of(warehouse));

        warehouseService.deleteWarehouse(1L);

        verify(warehouseRepository).findById(1L);
        verify(warehouseRepository).delete(warehouse);
        verify(warehouseRepository).flush();
    }

    @Test
    void deleteWarehouse_shouldThrowExceptionWhenNotFound() {
        when(warehouseRepository.findById(999L))
                .thenReturn(Optional.empty());

        assertThrows(
                NoSuchElementException.class,
                () -> warehouseService.deleteWarehouse(999L)
        );

        verify(warehouseRepository, never()).delete(any());
    }
    @Test
    void createWarehouse_shouldNormalizeWhitespace() {
        warehouse.setName("  Main Warehouse  ");
        warehouse.setDescription("  Primary warehouse  ");

        when(warehouseRepository.save(warehouse))
                .thenReturn(warehouse);

        Warehouse result = warehouseService.createWarehouse(warehouse);

        assertEquals("Main Warehouse", result.getName());
        assertEquals("Primary warehouse", result.getDescription());

        verify(warehouseRepository).save(warehouse);
    }

    @Test
    void createWarehouse_shouldRejectMissingOrBlankName() {
        for (String invalidName : new String[]{null, "", "   "}) {
            warehouse.setName(invalidName);

            IllegalArgumentException exception = assertThrows(
                    IllegalArgumentException.class,
                    () -> warehouseService.createWarehouse(warehouse)
            );

            assertEquals(
                    "Warehouse name is required.",
                    exception.getMessage()
            );
        }

        verify(warehouseRepository, never()).save(any());
    }

    @Test
    void createWarehouse_shouldRejectNameExceedingLimit() {
        warehouse.setName("A".repeat(151));

        IllegalArgumentException exception = assertThrows(
                IllegalArgumentException.class,
                () -> warehouseService.createWarehouse(warehouse)
        );

        assertEquals(
                "Warehouse name must not exceed 150 characters.",
                exception.getMessage()
        );

        verify(warehouseRepository, never()).save(any());
    }

    @Test
    void createWarehouse_shouldRejectDescriptionExceedingLimit() {
        warehouse.setDescription("A".repeat(1001));

        IllegalArgumentException exception = assertThrows(
                IllegalArgumentException.class,
                () -> warehouseService.createWarehouse(warehouse)
        );

        assertEquals(
                "Description must not exceed 1000 characters.",
                exception.getMessage()
        );

        verify(warehouseRepository, never()).save(any());
    }

    @Test
    void createWarehouse_shouldAcceptMaximumAllowedLengths() {
        warehouse.setName("A".repeat(150));
        warehouse.setDescription("B".repeat(1000));

        when(warehouseRepository.save(warehouse))
                .thenReturn(warehouse);

        Warehouse result = warehouseService.createWarehouse(warehouse);

        assertEquals(150, result.getName().length());
        assertEquals(1000, result.getDescription().length());

        verify(warehouseRepository).save(warehouse);
    }

    @Test
    void createWarehouse_shouldAllowMissingDescription() {
        warehouse.setDescription(null);

        when(warehouseRepository.save(warehouse))
                .thenReturn(warehouse);

        Warehouse result = warehouseService.createWarehouse(warehouse);

        assertNull(result.getDescription());

        verify(warehouseRepository).save(warehouse);
    }

    @Test
    void updateWarehouse_shouldRejectInvalidName() {
        Warehouse updatedData = new Warehouse();
        updatedData.setName("   ");
        updatedData.setDescription("Updated description");

        when(warehouseRepository.findById(1L))
                .thenReturn(Optional.of(warehouse));

        assertThrows(
                IllegalArgumentException.class,
                () -> warehouseService.updateWarehouse(1L, updatedData)
        );

        assertEquals("Main Warehouse", warehouse.getName());
        assertEquals("Primary warehouse", warehouse.getDescription());

        verify(warehouseRepository, never()).save(any());
    }

    @Test
    void deleteWarehouse_shouldRejectDeletionWithRelatedRecords() {
        when(warehouseRepository.findById(1L))
                .thenReturn(Optional.of(warehouse));

        doThrow(new DataIntegrityViolationException(
                "Foreign key constraint violation"
        )).when(warehouseRepository).flush();

        IllegalStateException exception = assertThrows(
                IllegalStateException.class,
                () -> warehouseService.deleteWarehouse(1L)
        );

        assertEquals(
                "Warehouse cannot be deleted because related records exist.",
                exception.getMessage()
        );

        verify(warehouseRepository).delete(warehouse);
        verify(warehouseRepository).flush();
    }

    @Test
    void createWarehouse_shouldRejectSymbolOnlyName() {
        warehouse.setName("@#$%^&");

        IllegalArgumentException exception = assertThrows(
                IllegalArgumentException.class,
                () -> warehouseService.createWarehouse(warehouse)
        );

        assertEquals(
                "Warehouse name must contain at least one letter or digit.",
                exception.getMessage()
        );

        verify(warehouseRepository, never()).save(any());
    }

    @Test
    void createWarehouse_shouldAcceptInternationalName() {
        warehouse.setName("Vilniaus sandėlis №5");

        when(warehouseRepository.save(warehouse))
                .thenReturn(warehouse);

        Warehouse result = warehouseService.createWarehouse(warehouse);

        assertEquals(
                "Vilniaus sandėlis №5",
                result.getName()
        );

        verify(warehouseRepository).save(warehouse);
    }
}
