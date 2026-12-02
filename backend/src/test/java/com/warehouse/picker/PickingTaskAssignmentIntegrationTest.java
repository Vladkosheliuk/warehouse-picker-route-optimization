package com.warehouse.picker;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.web.servlet.MockMvc;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.httpBasic;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@Import(TestcontainersConfiguration.class)
@SpringBootTest(properties = {
        "spring.flyway.user=test_user",
        "spring.flyway.password=test_password"
})
@AutoConfigureMockMvc
class PickingTaskAssignmentIntegrationTest {

    private static final String MANAGER = "assignment-test-manager";
    private static final String PICKER = "assignment-test-picker";
    private static final String PASSWORD = "TestAssignmentPassword123!";
    private static final String SKU = "ASSIGNMENT-TEST-001";

    @Autowired
    private JdbcTemplate jdbc;

    @Autowired
    private MockMvc mvc;

    @Autowired
    private PasswordEncoder passwordEncoder;

    private Long warehouseId;
    private Long pickerId;
    private Long productId;
    private Long entranceId;
    private Long storageId;
    private Long exitId;

    private boolean testDatabase;

    @BeforeEach
    void setUp() {
        assertEquals(
                "warehouse_picker_test",
                jdbc.queryForObject(
                        "SELECT current_database()",
                        String.class
                )
        );

        testDatabase = true;

        String hash = passwordEncoder.encode(PASSWORD);

        jdbc.update("""
                INSERT INTO public.users
                    (username, password_hash, full_name, role, is_active)
                VALUES
                    (?, ?, 'Assignment Manager', 'MANAGER', true),
                    (?, ?, 'Assignment Picker', 'PICKER', true)
                """, MANAGER, hash, PICKER, hash);

        pickerId = jdbc.queryForObject("""
                SELECT id
                FROM public.users
                WHERE username = ?
                """, Long.class, PICKER);

        warehouseId = jdbc.queryForObject("""
                INSERT INTO public.warehouses (name)
                VALUES ('Assignment test warehouse')
                RETURNING id
                """, Long.class);

        entranceId = addNode("ENTRY", "ENTRANCE", 0);
        storageId = addNode("S01", "STORAGE", 1);
        exitId = addNode("EXIT", "EXIT", 2);

        addEdge(entranceId, storageId);
        addEdge(storageId, exitId);

        productId = jdbc.queryForObject("""
                INSERT INTO public.products (sku, name, weight_kg)
                VALUES (?, 'Assignment test product', 2)
                RETURNING id
                """, Long.class, SKU);

        jdbc.update("""
                INSERT INTO public.product_locations
                    (product_id, node_id, quantity)
                VALUES (?, ?, 10)
                """, productId, storageId);
    }

    private Long addNode(String code, String type, int y) {
        return jdbc.queryForObject("""
                INSERT INTO public.warehouse_nodes
                    (warehouse_id, node_code, node_type,
                     x_coordinate, y_coordinate)
                VALUES (?, ?, ?, 0, ?)
                RETURNING id
                """, Long.class, warehouseId, code, type, y);
    }

    private void addEdge(Long from, Long to) {
        jdbc.update("""
                INSERT INTO public.warehouse_edges
                    (warehouse_id, from_node_id, to_node_id,
                     distance_m, is_bidirectional)
                VALUES (?, ?, ?, 1, true)
                """, warehouseId, from, to);
    }

    private String taskRequest() {
        return """
                {
                    "warehouseId": %d,
                    "pickerId": %d,
                    "items": [
                        {
                            "productId": %d,
                            "quantity": 2
                        }
                    ]
                }
                """.formatted(warehouseId, pickerId, productId);
    }

    private Long createTask() throws Exception {
        mvc.perform(post("/api/tasks")
                        .with(httpBasic(MANAGER, PASSWORD))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(taskRequest()))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.status").value("ASSIGNED"));

        return jdbc.queryForObject("""
                SELECT id
                FROM public.picking_tasks
                WHERE warehouse_id = ?
                """, Long.class, warehouseId);
    }

    @Test
    void savesRouteBeforeAssigningTask() throws Exception {
        Long taskId = createTask();

        Long routeId = jdbc.queryForObject("""
                SELECT id
                FROM public.picking_routes
                WHERE task_id = ?
                """, Long.class, taskId);

        assertEquals(
                2,
                jdbc.queryForObject("""
                        SELECT COUNT(*)
                        FROM public.route_stops
                        WHERE route_id = ?
                        """, Integer.class, routeId)
        );

        mvc.perform(get("/api/tasks/my")
                        .with(httpBasic(PICKER, PASSWORD)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].id").value(taskId))
                .andExpect(jsonPath("$[0].status").value("ASSIGNED"));
    }

    @Test
    void restoresSavedRouteWhenPickerStartsTask() throws Exception {
        Long taskId = createTask();

        Long routeId = jdbc.queryForObject("""
                SELECT id
                FROM public.picking_routes
                WHERE task_id = ?
                """, Long.class, taskId);

        mvc.perform(post("/api/tasks/" + taskId + "/start")
                        .with(httpBasic(PICKER, PASSWORD)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("IN_PROGRESS"));

        mvc.perform(get("/api/tasks/" + taskId + "/route")
                        .with(httpBasic(PICKER, PASSWORD)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.route.routeId").value(routeId))
                .andExpect(jsonPath("$.route.step").value(0));
    }

    @Test
    void doesNotDuplicateRouteWhenAssigningAgain() throws Exception {
        Long taskId = createTask();

        mvc.perform(post("/api/tasks/" + taskId + "/assign")
                        .with(httpBasic(MANAGER, PASSWORD))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                    "pickerId": %d
                                }
                                """.formatted(pickerId)))
                .andExpect(status().isOk());

        assertEquals(
                1,
                jdbc.queryForObject("""
                        SELECT COUNT(*)
                        FROM public.picking_routes
                        WHERE task_id = ?
                        """, Integer.class, taskId)
        );
    }

    @Test
    void rollsBackTaskWhenRouteCannotBeCalculated() throws Exception {
        jdbc.update("""
                DELETE FROM public.warehouse_edges
                WHERE warehouse_id = ?
                  AND to_node_id = ?
                """, warehouseId, exitId);

        mvc.perform(post("/api/tasks")
                        .with(httpBasic(MANAGER, PASSWORD))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(taskRequest()))
                .andExpect(status().is4xxClientError());

        assertEquals(
                0,
                jdbc.queryForObject("""
                        SELECT COUNT(*)
                        FROM public.picking_tasks
                        WHERE warehouse_id = ?
                        """, Integer.class, warehouseId)
        );

        mvc.perform(get("/api/tasks/my")
                        .with(httpBasic(PICKER, PASSWORD)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(0));
    }

    @AfterEach
    void cleanUp() {
        if (!testDatabase) {
            return;
        }

        if (warehouseId != null) {
            jdbc.update("""
                    DELETE FROM public.route_stops
                    WHERE route_id IN (
                        SELECT r.id
                        FROM public.picking_routes r
                        JOIN public.picking_tasks t
                            ON t.id = r.task_id
                        WHERE t.warehouse_id = ?
                    )
                    """, warehouseId);

            jdbc.update("""
                    DELETE FROM public.picking_routes
                    WHERE task_id IN (
                        SELECT id
                        FROM public.picking_tasks
                        WHERE warehouse_id = ?
                    )
                    """, warehouseId);

            jdbc.update("""
                    DELETE FROM public.picking_task_items
                    WHERE task_id IN (
                        SELECT id
                        FROM public.picking_tasks
                        WHERE warehouse_id = ?
                    )
                    """, warehouseId);

            jdbc.update("""
                    DELETE FROM public.picking_tasks
                    WHERE warehouse_id = ?
                    """, warehouseId);

            jdbc.update("""
                    DELETE FROM public.product_locations
                    WHERE node_id IN (
                        SELECT id
                        FROM public.warehouse_nodes
                        WHERE warehouse_id = ?
                    )
                    """, warehouseId);

            jdbc.update("""
                    DELETE FROM public.warehouse_edges
                    WHERE warehouse_id = ?
                    """, warehouseId);

            jdbc.update("""
                    DELETE FROM public.warehouse_nodes
                    WHERE warehouse_id = ?
                    """, warehouseId);

            jdbc.update("""
                    DELETE FROM public.warehouses
                    WHERE id = ?
                    """, warehouseId);
        }

        jdbc.update("""
                DELETE FROM public.products
                WHERE sku = ?
                """, SKU);

        jdbc.update("""
                DELETE FROM public.users
                WHERE username IN (?, ?)
                """, MANAGER, PICKER);
    }
}
