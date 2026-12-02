package com.warehouse.picker.repository;

import com.warehouse.picker.entity.RouteStop;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface RouteStopRepository extends JpaRepository<RouteStop, Long> {

    @EntityGraph(attributePaths = {"node", "product"})
    List<RouteStop> findByRouteIdOrderByStopOrderAsc(Long routeId);
}
