package com.warehouse.picker;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.httpBasic;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@Import(TestcontainersConfiguration.class)
@SpringBootTest(properties = {
        "spring.flyway.user=test_user",
        "spring.flyway.password=test_password"
})
@AutoConfigureMockMvc
@Transactional
class InventoryIntegrationTest {

    private static final String MANAGER = "inventory-test-manager";
    private static final String PICKER = "inventory-test-picker";
    private static final String PASSWORD = "TestInventoryPassword123!";
    private static final String SKU = "INV-TEST-001";
    private static final String UPDATED_SKU = "INV-TEST-002";

    @Autowired
    private JdbcTemplate jdbc;

    @Autowired
    private MockMvc mvc;

    @Autowired
    private PasswordEncoder passwordEncoder;

    private Long warehouseId;
    private Long otherWarehouseId;

    @BeforeEach
    void setUp() {
        assertEquals(
                "warehouse_picker_test",
                jdbc.queryForObject(
                        "SELECT current_database()",
                        String.class
                )
        );

        String hash = passwordEncoder.encode(PASSWORD);

        jdbc.update("""
                INSERT INTO public.users
                    (username, password_hash, full_name, role, is_active)
                VALUES (?, ?, 'Inventory Manager', 'MANAGER', true),
                       (?, ?, 'Inventory Picker', 'PICKER', true)
                """, MANAGER, hash, PICKER, hash);

        warehouseId = jdbc.queryForObject("""
                INSERT INTO public.warehouses (name)
                VALUES ('Inventory test warehouse')
                RETURNING id
                """, Long.class);

        otherWarehouseId = jdbc.queryForObject("""
                INSERT INTO public.warehouses (name)
                VALUES ('Other inventory warehouse')
                RETURNING id
                """, Long.class);

        addNode(warehouseId, "S01", "STORAGE");
        addNode(warehouseId, "S02", "STORAGE");
        addNode(warehouseId, "ENTRY", "ENTRANCE");
        addNode(otherWarehouseId, "OTHER", "STORAGE");
    }

    private void addNode(Long id, String code, String type) {
        jdbc.update("""
                INSERT INTO public.warehouse_nodes
                    (warehouse_id, node_code, node_type,
                     x_coordinate, y_coordinate)
                VALUES (?, ?, ?, 0, 0)
                """, id, code, type);
    }

    private String endpoint(Long id) {
        return "/api/catalog/warehouses/" + id + "/inventory";
    }

    private String request(
            String name,
            String weight,
            String code,
            int quantity
    ) {
        return request(SKU, name, weight, code, quantity);
    }

    private String request(
            String sku,
            String name,
            String weight,
            String code,
            int quantity
    ) {
        return """
                {
                    "sku": "%s",
                    "name": "%s",
                    "weightKg": %s,
                    "locationCode": "%s",
                    "quantity": %d
                }
                """.formatted(sku, name, weight, code, quantity);
    }

    private void addStock(String code, int quantity) throws Exception {
        mvc.perform(post(endpoint(warehouseId))
                        .with(httpBasic(MANAGER, PASSWORD))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(request(
                                "Test Chair",
                                "2.500",
                                code,
                                quantity
                        )))
                .andExpect(status().isCreated());
    }

    private Long inventoryLocationId(String code) {
        return jdbc.queryForObject("""
                SELECT l.id
                FROM public.product_locations l
                JOIN public.products p ON p.id = l.product_id
                JOIN public.warehouse_nodes n ON n.id = l.node_id
                WHERE p.sku = ?
                  AND n.warehouse_id = ?
                  AND n.node_code = ?
                """, Long.class, SKU, warehouseId, code);
    }

    private Long productId(String sku) {
        return jdbc.queryForObject("""
                SELECT id
                FROM public.products
                WHERE sku = ?
                """, Long.class, sku);
    }

    private void createTaskWithProduct(String taskStatus) {
        Long taskId = jdbc.queryForObject("""
                INSERT INTO public.picking_tasks
                    (warehouse_id, created_by_id,
                     assigned_picker_id, status, started_at)
                VALUES (
                    ?,
                    (SELECT id FROM public.users WHERE username = ?),
                    CASE
                        WHEN ? = 'NEW' THEN NULL
                        ELSE (SELECT id FROM public.users WHERE username = ?)
                    END,
                    ?,
                    CASE
                        WHEN ? = 'IN_PROGRESS' THEN NOW()
                        ELSE NULL
                    END
                )
                RETURNING id
                """,
                Long.class,
                warehouseId,
                MANAGER,
                taskStatus,
                PICKER,
                taskStatus,
                taskStatus
        );

        jdbc.update("""
                INSERT INTO public.picking_task_items
                    (task_id, product_id, required_quantity)
                VALUES (?, ?, 2)
                """, taskId, productId(SKU));
    }

    @Test
    void listsEmptyInventory() throws Exception {
        mvc.perform(get(endpoint(warehouseId))
                        .with(httpBasic(MANAGER, PASSWORD)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(0));
    }

    @Test
    void createsProductAndMakesItAvailableForPickingTasks()
            throws Exception {

        mvc.perform(post(endpoint(warehouseId))
                        .with(httpBasic(MANAGER, PASSWORD))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(request(
                                "  Test Chair  ",
                                "2.500",
                                "S01",
                                15
                        )))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.productId").isNumber())
                .andExpect(jsonPath("$.locationId").isNumber())
                .andExpect(jsonPath("$.sku").value(SKU))
                .andExpect(jsonPath("$.name").value("Test Chair"))
                .andExpect(jsonPath("$.weightKg").value(2.5))
                .andExpect(jsonPath("$.locationCode").value("S01"))
                .andExpect(jsonPath("$.quantity").value(15));

        mvc.perform(get(endpoint(warehouseId))
                        .with(httpBasic(MANAGER, PASSWORD)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].quantity").value(15));

        mvc.perform(get("/api/catalog/products")
                        .param("warehouseId", warehouseId.toString())
                        .with(httpBasic(MANAGER, PASSWORD)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].sku").value(SKU))
                .andExpect(jsonPath("$[0].availableQuantity").value(15));
    }

    @Test
    void reusesSkuAcrossStorageLocationsAndAggregatesQuantity()
            throws Exception {

        addStock("S01", 15);
        addStock("S02", 5);

        mvc.perform(get(endpoint(warehouseId))
                        .with(httpBasic(MANAGER, PASSWORD)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(2))
                .andExpect(jsonPath("$[0].locationCode").value("S01"))
                .andExpect(jsonPath("$[1].locationCode").value("S02"));

        mvc.perform(get("/api/catalog/products")
                        .param("warehouseId", warehouseId.toString())
                        .with(httpBasic(MANAGER, PASSWORD)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].availableQuantity").value(20));

        assertEquals(
                1,
                jdbc.queryForObject("""
                        SELECT COUNT(*)
                        FROM public.products
                        WHERE sku = ?
                        """, Integer.class, SKU)
        );
    }

    @Test
    void keepsZeroStockInInventoryButNotInPickingCatalog()
            throws Exception {

        addStock("S01", 0);

        mvc.perform(get(endpoint(warehouseId))
                        .with(httpBasic(MANAGER, PASSWORD)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].quantity").value(0));

        mvc.perform(get("/api/catalog/products")
                        .param("warehouseId", warehouseId.toString())
                        .with(httpBasic(MANAGER, PASSWORD)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(0));
    }

    @Test
    void rejectsDuplicateLocationWithoutOverwritingStock()
            throws Exception {

        addStock("S01", 15);

        mvc.perform(post(endpoint(warehouseId))
                        .with(httpBasic(MANAGER, PASSWORD))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(request(
                                "Test Chair",
                                "2.5",
                                "S01",
                                99
                        )))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.message").value(
                        "Product already exists at this storage location."
                ));

        assertEquals(
                15,
                jdbc.queryForObject("""
                        SELECT quantity
                        FROM public.product_locations
                        WHERE id = ?
                        """,
                        Integer.class,
                        inventoryLocationId("S01")
                )
        );
    }

    @Test
    void rejectsConflictingSkuMetadata() throws Exception {
        addStock("S01", 15);

        mvc.perform(post(endpoint(warehouseId))
                        .with(httpBasic(MANAGER, PASSWORD))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(request(
                                "Different product",
                                "2.5",
                                "S02",
                                1
                        )))
                .andExpect(status().isConflict());

        assertEquals(
                "Test Chair",
                jdbc.queryForObject("""
                        SELECT name
                        FROM public.products
                        WHERE sku = ?
                        """, String.class, SKU)
        );
    }

    @Test
    void rejectsLocationsFromOtherWarehouses() throws Exception {
        mvc.perform(post(endpoint(warehouseId))
                        .with(httpBasic(MANAGER, PASSWORD))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(request(
                                "Test Chair",
                                "2.5",
                                "OTHER",
                                1
                        )))
                .andExpect(status().isNotFound());
    }

    @Test
    void rejectsEntranceAsStorageLocation() throws Exception {
        mvc.perform(post(endpoint(warehouseId))
                        .with(httpBasic(MANAGER, PASSWORD))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(request(
                                "Test Chair",
                                "2.5",
                                "ENTRY",
                                1
                        )))
                .andExpect(status().isBadRequest());
    }

    @Test
    void rejectsUnknownWarehouse() throws Exception {
        mvc.perform(get(endpoint(Long.MAX_VALUE))
                        .with(httpBasic(MANAGER, PASSWORD)))
                .andExpect(status().isNotFound());
    }

    @ParameterizedTest
    @ValueSource(strings = {"0", "-1", "0.0001", "10000000"})
    void rejectsInvalidWeights(String weight) throws Exception {
        mvc.perform(post(endpoint(warehouseId))
                        .with(httpBasic(MANAGER, PASSWORD))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(request(
                                "Test Chair",
                                weight,
                                "S01",
                                1
                        )))
                .andExpect(status().isBadRequest());
    }

    @Test
    void rejectsNegativeQuantity() throws Exception {
        mvc.perform(post(endpoint(warehouseId))
                        .with(httpBasic(MANAGER, PASSWORD))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(request(
                                "Test Chair",
                                "2.5",
                                "S01",
                                -1
                        )))
                .andExpect(status().isBadRequest());
    }

    @Test
    void preventsIntegerOverflowInPickingCatalog() throws Exception {
        addStock("S01", Integer.MAX_VALUE);

        mvc.perform(post(endpoint(warehouseId))
                        .with(httpBasic(MANAGER, PASSWORD))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(request(
                                "Test Chair",
                                "2.5",
                                "S02",
                                1
                        )))
                .andExpect(status().isBadRequest());
    }

    @Test
    void requiresAuthenticationAndManagerRole() throws Exception {
        mvc.perform(get(endpoint(warehouseId)))
                .andExpect(status().isUnauthorized());

        mvc.perform(get(endpoint(warehouseId))
                        .with(httpBasic(PICKER, PASSWORD)))
                .andExpect(status().isForbidden());

        mvc.perform(post(endpoint(warehouseId))
                        .with(httpBasic(PICKER, PASSWORD))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(request(
                                "Test Chair",
                                "2.5",
                                "S01",
                                1
                        )))
                .andExpect(status().isForbidden());
    }

    @Test
    void updatesExistingInventoryPosition() throws Exception {
        addStock("S01", 15);

        Long locationId = inventoryLocationId("S01");
        Long originalProductId = productId(SKU);

        mvc.perform(put(endpoint(warehouseId) + "/" + locationId)
                        .with(httpBasic(MANAGER, PASSWORD))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(request(
                                UPDATED_SKU,
                                "Updated Chair",
                                "12.000",
                                "S02",
                                20
                        )))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.locationId").value(locationId))
                .andExpect(jsonPath("$.productId").value(originalProductId))
                .andExpect(jsonPath("$.sku").value(UPDATED_SKU))
                .andExpect(jsonPath("$.name").value("Updated Chair"))
                .andExpect(jsonPath("$.weightKg").value(12.0))
                .andExpect(jsonPath("$.locationCode").value("S02"))
                .andExpect(jsonPath("$.quantity").value(20));

        mvc.perform(get(endpoint(warehouseId))
                        .with(httpBasic(MANAGER, PASSWORD)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].sku").value(UPDATED_SKU))
                .andExpect(jsonPath("$[0].name").value("Updated Chair"))
                .andExpect(jsonPath("$[0].weightKg").value(12.0))
                .andExpect(jsonPath("$[0].locationCode").value("S02"))
                .andExpect(jsonPath("$[0].quantity").value(20));

        assertEquals(originalProductId, productId(UPDATED_SKU));

        assertEquals(
                0,
                jdbc.queryForObject("""
                        SELECT COUNT(*)
                        FROM public.products
                        WHERE sku = ?
                        """, Integer.class, SKU)
        );

        mvc.perform(get("/api/catalog/products")
                        .param("warehouseId", warehouseId.toString())
                        .with(httpBasic(MANAGER, PASSWORD)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].sku").value(UPDATED_SKU))
                .andExpect(jsonPath("$[0].weightKg").value(12.0))
                .andExpect(jsonPath("$[0].availableQuantity").value(20));
    }

    @Test
    void updatesSharedProductWithoutChangingOtherLocationStock()
            throws Exception {

        addStock("S01", 15);
        addStock("S02", 5);

        Long locationId = inventoryLocationId("S01");

        mvc.perform(put(endpoint(warehouseId) + "/" + locationId)
                        .with(httpBasic(MANAGER, PASSWORD))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(request(
                                "Updated Chair",
                                "8.5",
                                "S01",
                                25
                        )))
                .andExpect(status().isOk());

        mvc.perform(get(endpoint(warehouseId))
                        .with(httpBasic(MANAGER, PASSWORD)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(2))
                .andExpect(jsonPath("$[0].name").value("Updated Chair"))
                .andExpect(jsonPath("$[0].weightKg").value(8.5))
                .andExpect(jsonPath("$[0].quantity").value(25))
                .andExpect(jsonPath("$[1].name").value("Updated Chair"))
                .andExpect(jsonPath("$[1].weightKg").value(8.5))
                .andExpect(jsonPath("$[1].quantity").value(5));
    }

    @Test
    void rejectsEditingPositionFromAnotherWarehouse()
            throws Exception {

        addStock("S01", 15);

        Long locationId = inventoryLocationId("S01");

        mvc.perform(put(endpoint(otherWarehouseId) + "/" + locationId)
                        .with(httpBasic(MANAGER, PASSWORD))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(request(
                                "Test Chair",
                                "2.5",
                                "OTHER",
                                20
                        )))
                .andExpect(status().isNotFound());
    }

    @Test
    void rejectsUnknownInventoryPosition() throws Exception {
        mvc.perform(put(endpoint(warehouseId) + "/" + Long.MAX_VALUE)
                        .with(httpBasic(MANAGER, PASSWORD))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(request(
                                "Updated Chair",
                                "12",
                                "S01",
                                20
                        )))
                .andExpect(status().isNotFound());
    }

    @Test
    void preventsPickerFromEditingInventory() throws Exception {
        addStock("S01", 15);

        Long locationId = inventoryLocationId("S01");

        mvc.perform(put(endpoint(warehouseId) + "/" + locationId)
                        .with(httpBasic(PICKER, PASSWORD))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(request(
                                "Updated Chair",
                                "12",
                                "S02",
                                20
                        )))
                .andExpect(status().isForbidden());
    }

    @ParameterizedTest
    @ValueSource(strings = {"NEW", "ASSIGNED", "IN_PROGRESS"})
    void preventsEditingProductUsedInOpenTask(String taskStatus)
            throws Exception {

        addStock("S01", 15);
        createTaskWithProduct(taskStatus);

        Long locationId = inventoryLocationId("S01");

        mvc.perform(put(endpoint(warehouseId) + "/" + locationId)
                        .with(httpBasic(MANAGER, PASSWORD))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(request(
                                "Updated Chair",
                                "12",
                                "S02",
                                20
                        )))
                .andExpect(status().isConflict());

        assertEquals(
                "Test Chair",
                jdbc.queryForObject("""
                        SELECT name
                        FROM public.products
                        WHERE sku = ?
                        """, String.class, SKU)
        );

        assertEquals(
                15,
                jdbc.queryForObject("""
                        SELECT quantity
                        FROM public.product_locations
                        WHERE id = ?
                        """, Integer.class, locationId)
        );
    }

    @Test
    void allowsEditingProductAfterTaskCancellation() throws Exception {
        addStock("S01", 15);
        createTaskWithProduct("CANCELLED");

        Long locationId = inventoryLocationId("S01");

        mvc.perform(put(endpoint(warehouseId) + "/" + locationId)
                        .with(httpBasic(MANAGER, PASSWORD))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(request(
                                "Updated Chair",
                                "12",
                                "S02",
                                20
                        )))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.name").value("Updated Chair"))
                .andExpect(jsonPath("$.locationCode").value("S02"))
                .andExpect(jsonPath("$.quantity").value(20));
    }

    @Test
    void rejectsMovingProductToExistingStoragePosition()
            throws Exception {

        addStock("S01", 15);
        addStock("S02", 5);

        Long locationId = inventoryLocationId("S01");

        mvc.perform(put(endpoint(warehouseId) + "/" + locationId)
                        .with(httpBasic(MANAGER, PASSWORD))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(request(
                                "Test Chair",
                                "2.5",
                                "S02",
                                20
                        )))
                .andExpect(status().isConflict());

        assertEquals(
                15,
                jdbc.queryForObject("""
                        SELECT quantity
                        FROM public.product_locations
                        WHERE id = ?
                        """, Integer.class, locationId)
        );
    }

    @Test
    void rejectsUpdatingSkuToExistingProductSku() throws Exception {
        addStock("S01", 15);

        mvc.perform(post(endpoint(warehouseId))
                        .with(httpBasic(MANAGER, PASSWORD))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(request(
                                UPDATED_SKU,
                                "Test Table",
                                "10",
                                "S02",
                                5
                        )))
                .andExpect(status().isCreated());

        Long locationId = inventoryLocationId("S01");
        Long originalProductId = productId(SKU);

        mvc.perform(put(endpoint(warehouseId) + "/" + locationId)
                        .with(httpBasic(MANAGER, PASSWORD))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(request(
                                UPDATED_SKU,
                                "Updated Chair",
                                "12",
                                "S01",
                                20
                        )))
                .andExpect(status().isConflict());

        assertEquals(originalProductId, productId(SKU));
    }

    @ParameterizedTest
    @ValueSource(strings = {"0", "-1", "0.0001", "10000000"})
    void rejectsInvalidWeightWhenEditing(String weight)
            throws Exception {

        addStock("S01", 15);

        Long locationId = inventoryLocationId("S01");

        mvc.perform(put(endpoint(warehouseId) + "/" + locationId)
                        .with(httpBasic(MANAGER, PASSWORD))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(request(
                                "Updated Chair",
                                weight,
                                "S02",
                                20
                        )))
                .andExpect(status().isBadRequest());
    }

    @Test
    void rejectsNegativeQuantityWhenEditing() throws Exception {
        addStock("S01", 15);

        Long locationId = inventoryLocationId("S01");

        mvc.perform(put(endpoint(warehouseId) + "/" + locationId)
                        .with(httpBasic(MANAGER, PASSWORD))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(request(
                                "Test Chair",
                                "2.5",
                                "S01",
                                -1
                        )))
                .andExpect(status().isBadRequest());
    }

    @Test
    void rejectsMovingProductToEntrance() throws Exception {
        addStock("S01", 15);

        Long locationId = inventoryLocationId("S01");

        mvc.perform(put(endpoint(warehouseId) + "/" + locationId)
                        .with(httpBasic(MANAGER, PASSWORD))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(request(
                                "Test Chair",
                                "2.5",
                                "ENTRY",
                                15
                        )))
                .andExpect(status().isBadRequest());
    }

    @Test
    void preventsQuantityOverflowWhenEditing() throws Exception {
        addStock("S01", Integer.MAX_VALUE - 1);
        addStock("S02", 1);

        Long locationId = inventoryLocationId("S02");

        mvc.perform(put(endpoint(warehouseId) + "/" + locationId)
                        .with(httpBasic(MANAGER, PASSWORD))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(request(
                                "Test Chair",
                                "2.5",
                                "S02",
                                2
                        )))
                .andExpect(status().isBadRequest());
    }
}
