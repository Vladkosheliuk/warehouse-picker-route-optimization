package com.warehouse.picker.service;

import com.warehouse.picker.entity.Warehouse;
import com.warehouse.picker.repository.WarehouseRepository;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.NoSuchElementException;

@Service
public class WarehouseService {

    private static final int MAX_NAME_LENGTH = 150;
    private static final int MAX_DESCRIPTION_LENGTH = 1000;

    private final WarehouseRepository warehouseRepository;

    public WarehouseService(WarehouseRepository warehouseRepository) {
        this.warehouseRepository = warehouseRepository;
    }

    @Transactional(readOnly = true)
    public List<Warehouse> getAllWarehouses() {
        return warehouseRepository.findAll();
    }

    @Transactional(readOnly = true)
    public Warehouse getWarehouseById(Long id) {
        return warehouseRepository.findById(id)
                .orElseThrow(() ->
                        new NoSuchElementException(
                                "Warehouse not found with id: " + id
                        )
                );
    }

    @Transactional
    public Warehouse createWarehouse(Warehouse warehouse) {
        validateAndNormalize(warehouse);

        return warehouseRepository.save(warehouse);
    }

    @Transactional
    public Warehouse updateWarehouse(
            Long id,
            Warehouse updatedWarehouse
    ) {
        Warehouse warehouse = getWarehouseById(id);

        validateAndNormalize(updatedWarehouse);

        warehouse.setName(updatedWarehouse.getName());
        warehouse.setDescription(updatedWarehouse.getDescription());

        return warehouseRepository.save(warehouse);
    }

    @Transactional
    public void deleteWarehouse(Long id) {
        Warehouse warehouse = getWarehouseById(id);

        try {
            warehouseRepository.delete(warehouse);
            warehouseRepository.flush();
        } catch (DataIntegrityViolationException ex) {
            throw new IllegalStateException(
                    "Warehouse cannot be deleted because related records exist.",
                    ex
            );
        }
    }

    private void validateAndNormalize(Warehouse warehouse) {
        if (warehouse.getName() == null ||
                warehouse.getName().isBlank()) {
            throw new IllegalArgumentException(
                    "Warehouse name is required."
            );
        }

        String name = warehouse.getName().strip();

        if (name.length() > MAX_NAME_LENGTH) {
            throw new IllegalArgumentException(
                    "Warehouse name must not exceed 150 characters."
            );
        }

        String description = warehouse.getDescription();

        if (name.codePoints().noneMatch(Character::isLetterOrDigit)) {
            throw new IllegalArgumentException(
                    "Warehouse name must contain at least one letter or digit."
            );
        }

        if (description != null) {
            description = description.strip();

            if (description.length() > MAX_DESCRIPTION_LENGTH) {
                throw new IllegalArgumentException(
                        "Description must not exceed 1000 characters."
                );
            }
        }

        warehouse.setName(name);
        warehouse.setDescription(description);
    }
}