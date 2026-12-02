
package com.warehouse.picker.repository;

import com.warehouse.picker.entity.ProductLocation;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;

public interface ProductLocationRepository
        extends JpaRepository<ProductLocation, Long> {

    List<ProductLocation> findByProductId(Long productId);

    @EntityGraph(attributePaths = {"product", "node"})
    List<ProductLocation> findByNodeWarehouseId(Long warehouseId);

    Optional<ProductLocation> findByProductIdAndNodeId(
            Long productId,
            Long nodeId
    );

    @Query("""
            SELECT l FROM ProductLocation l
            JOIN FETCH l.product p
            JOIN FETCH l.node n
            WHERE n.warehouse.id = :warehouseId
            ORDER BY p.sku, n.nodeCode
            """)
    List<ProductLocation> findInventoryByWarehouseId(
            @Param("warehouseId") Long warehouseId
    );

    @Query("""
            SELECT COALESCE(SUM(l.quantity), 0)
            FROM ProductLocation l
            WHERE l.product.id = :productId
            AND l.node.warehouse.id = :warehouseId
            """)
    Long sumQuantityByWarehouseAndProduct(
            @Param("warehouseId") Long warehouseId,
            @Param("productId") Long productId
    );
}
