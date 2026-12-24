package com.warehouse.picker.service;

import com.warehouse.picker.dto.WarehouseMapDTO.NodeType;
import com.warehouse.picker.dto.InventoryDto.AddInventoryRequest;
import com.warehouse.picker.dto.InventoryDto.InventoryItem;
import com.warehouse.picker.entity.Product;
import com.warehouse.picker.entity.ProductLocation;
import com.warehouse.picker.repository.PickingTaskItemRepository;
import com.warehouse.picker.entity.WarehouseNode;
import com.warehouse.picker.repository.ProductLocationRepository;
import com.warehouse.picker.repository.ProductRepository;
import com.warehouse.picker.repository.WarehouseNodeRepository;
import com.warehouse.picker.repository.WarehouseRepository;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.List;
import java.util.NoSuchElementException;

@Service
public class InventoryService {

    private final WarehouseRepository warehouses;
    private final WarehouseNodeRepository nodes;
    private final ProductRepository products;
    private final ProductLocationRepository locations;
    private final PickingTaskItemRepository taskItems;

    private static final List<String> ACTIVE_STATUSES =
            List.of("NEW", "ASSIGNED", "IN_PROGRESS");

    public InventoryService(
            WarehouseRepository warehouses,
            WarehouseNodeRepository nodes,
            ProductRepository products,
            ProductLocationRepository locations,
            PickingTaskItemRepository taskItems
    ) {
        this.warehouses = warehouses;
        this.nodes = nodes;
        this.products = products;
        this.locations = locations;
        this.taskItems = taskItems;
    }

    @Transactional(readOnly = true)
    public List<InventoryItem> getInventory(Long warehouseId) {
        if (!warehouses.existsById(warehouseId)) {
            throw new NoSuchElementException("Warehouse not found: " + warehouseId);
        }

        return locations.findInventoryByWarehouseId(warehouseId)
                .stream()
                .map(this::toItem)
                .toList();
    }

    @Transactional
    public InventoryItem addInventory(Long warehouseId, AddInventoryRequest request) {
        lockWarehouse(warehouseId);
        return addPosition(warehouseId, request);
    }

    @Transactional
    public List<InventoryItem> importInventory(
            Long warehouseId, List<AddInventoryRequest> requests) {
        lockWarehouse(warehouseId);
        List<InventoryItem> result = new ArrayList<>(requests.size());
        for (int i = 0; i < requests.size(); i++) {
            String prefix = "Item " + (i + 1) + ": ";
            try {
                result.add(addPosition(warehouseId, requests.get(i)));
            } catch (NoSuchElementException ex) {
                throw new NoSuchElementException(prefix + ex.getMessage(), ex);
            } catch (IllegalArgumentException ex) {
                throw new IllegalArgumentException(prefix + ex.getMessage(), ex);
            } catch (IllegalStateException ex) {
                throw new IllegalStateException(prefix + ex.getMessage(), ex);
            }
        }
        return result;
    }


    @Transactional
    public InventoryItem updateInventory(
            Long warehouseId,
            Long locationId,
            AddInventoryRequest request
    ) {
        lockWarehouse(warehouseId);

        ProductLocation position = locations.findById(locationId)
                .filter(location -> warehouseId.equals(
                        location.getNode().getWarehouse().getId()
                ))
                .orElseThrow(() -> new NoSuchElementException(
                        "Inventory position not found: " + locationId
                ));

        Long productId = position.getProduct().getId();

        Product product = products.findByIdForUpdate(productId)
                .orElseThrow(() -> new NoSuchElementException(
                        "Product not found: " + productId
                ));

        String sku = request.sku().strip();
        String name = request.name().strip();
        String code = request.locationCode().strip();

        WarehouseNode node = nodes
                .findByWarehouseIdAndNodeCode(warehouseId, code)
                .orElseThrow(() -> new NoSuchElementException(
                        "Storage location not found: " + code
                ));

        if (!NodeType.STORAGE.name().equals(node.getNodeType())) {
            throw new IllegalArgumentException(
                    "Products can only be placed at STORAGE nodes."
            );
        }

        boolean changed =
                !product.getSku().equals(sku)
                        || !product.getName().equals(name)
                        || product.getWeightKg()
                        .compareTo(request.weightKg()) != 0
                        || !position.getNode().getId().equals(node.getId())
                        || !position.getQuantity().equals(request.quantity());

        if (!changed) {
            return toItem(position);
        }

        if (taskItems.existsByProductIdAndTaskStatusIn(
                productId, ACTIVE_STATUSES
        )) {
            throw new IllegalStateException(
                    "Product is used by an open picking task. " +
                            "Complete or cancel it before editing."
            );
        }

        if (products.findBySku(sku)
                .filter(other -> !other.getId().equals(productId))
                .isPresent()) {
            throw new IllegalStateException(
                    "SKU already belongs to another product."
            );
        }

        if (locations.findByProductIdAndNodeId(
                        productId, node.getId()
                )
                .filter(other -> !other.getId().equals(locationId))
                .isPresent()) {
            throw new IllegalStateException(
                    "Product already exists at this storage location."
            );
        }

        long total = locations.sumQuantityByWarehouseAndProduct(
                warehouseId, productId
        );

        if (total - position.getQuantity()
                + request.quantity() > Integer.MAX_VALUE) {
            throw new IllegalArgumentException(
                    "Total product quantity in this warehouse is too large."
            );
        }

        try {
            product.setSku(sku);
            product.setName(name);
            product.setWeightKg(request.weightKg());

            position.setNode(node);
            position.setQuantity(request.quantity());

            return toItem(locations.saveAndFlush(position));

        } catch (DataIntegrityViolationException ex) {
            throw new IllegalStateException(
                    "Inventory conflicts with existing records. " +
                            "Refresh and try again.",
                    ex
            );
        }
    }

    private void lockWarehouse(Long warehouseId) {
        warehouses.findByIdForUpdate(warehouseId)
                .orElseThrow(() -> new NoSuchElementException(
                        "Warehouse not found: " + warehouseId));
    }

    private InventoryItem addPosition(Long warehouseId, AddInventoryRequest request) {
        String sku = request.sku().strip();
        String name = request.name().strip();
        String code = request.locationCode().strip();

        WarehouseNode node = nodes.findByWarehouseIdAndNodeCode(warehouseId, code)
                .orElseThrow(() -> new NoSuchElementException(
                        "Storage location not found in selected warehouse: " + code));

        if (!NodeType.STORAGE.name().equals(node.getNodeType())) {
            throw new IllegalArgumentException("Products can only be placed at STORAGE nodes.");
        }

        try {
            Product product = products.findBySkuForUpdate(sku).orElse(null);

            if (product == null) {
                product = new Product();
                product.setSku(sku);
                product.setName(name);
                product.setWeightKg(request.weightKg());
                product = products.saveAndFlush(product);
            } else if (!product.getName().equals(name)
                    || product.getWeightKg().compareTo(request.weightKg()) != 0) {
                throw new IllegalStateException(
                        "SKU already exists with a different product name or weight.");
            }

            if (locations.findByProductIdAndNodeId(product.getId(), node.getId()).isPresent()) {
                throw new IllegalStateException("Product already exists at this storage location.");
            }

            long total = locations.sumQuantityByWarehouseAndProduct(
                    warehouseId, product.getId());

            if (total + request.quantity() > Integer.MAX_VALUE) {
                throw new IllegalArgumentException("Total product quantity in this warehouse is too large.");
            }

            ProductLocation location = new ProductLocation();
            location.setProduct(product);
            location.setNode(node);
            location.setQuantity(request.quantity());

            return toItem(locations.saveAndFlush(location));
        } catch (DataIntegrityViolationException ex) {
            throw new IllegalStateException(
                    "Inventory changed or conflicts with existing records. Refresh and try again.", ex);
        }
    }

    private InventoryItem toItem(ProductLocation location) {
        Product product = location.getProduct();
        WarehouseNode node = location.getNode();

        return new InventoryItem(
                location.getId(),
                product.getId(),
                product.getSku(),
                product.getName(),
                product.getWeightKg(),
                node.getId(),
                node.getNodeCode(),
                location.getQuantity()
        );
    }
}
