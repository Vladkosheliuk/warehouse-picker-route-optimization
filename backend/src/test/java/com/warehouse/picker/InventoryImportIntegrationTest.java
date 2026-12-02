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
class InventoryImportIntegrationTest {

    private static final String MANAGER = "csv-test-manager";
    private static final String PICKER = "csv-test-picker";
    private static final String PASSWORD = "TestCsvPassword123!";
    private static final String SKU = "CSV-TEST-001";

    @Autowired private JdbcTemplate jdbc;
    @Autowired private MockMvc mvc;
    @Autowired private PasswordEncoder passwordEncoder;
    private Long warehouseId;
    private boolean testDatabase;

    @BeforeEach
    void setUp() {
        assertEquals("warehouse_picker_test", jdbc.queryForObject("SELECT current_database()", String.class));
        testDatabase = true;
        String hash = passwordEncoder.encode(PASSWORD);
        jdbc.update("""
                INSERT INTO public.users (username, password_hash, full_name, role, is_active)
                VALUES (?, ?, 'CSV Manager', 'MANAGER', true), (?, ?, 'CSV Picker', 'PICKER', true)
                """, MANAGER, hash, PICKER, hash);
        warehouseId = jdbc.queryForObject("""
                INSERT INTO public.warehouses (name) VALUES ('CSV import test') RETURNING id
                """, Long.class);
        jdbc.update("""
                INSERT INTO public.warehouse_nodes (warehouse_id, node_code, node_type, x_coordinate, y_coordinate)
                VALUES (?, 'S1', 'STORAGE', 0, 0), (?, 'S2', 'STORAGE', 0, 1)
                """, warehouseId, warehouseId);
    }

    @AfterEach
    void cleanUp() {
        if (!testDatabase) return;
        if (warehouseId != null) {
            jdbc.update("DELETE FROM public.product_locations WHERE node_id IN (SELECT id FROM public.warehouse_nodes WHERE warehouse_id = ?)", warehouseId);
            jdbc.update("DELETE FROM public.warehouse_nodes WHERE warehouse_id = ?", warehouseId);
            jdbc.update("DELETE FROM public.warehouses WHERE id = ?", warehouseId);
        }
        jdbc.update("DELETE FROM public.products WHERE sku = ?", SKU);
        jdbc.update("DELETE FROM public.users WHERE username IN (?, ?)", MANAGER, PICKER);
    }

    private String endpoint() {
        return "/api/catalog/warehouses/" + warehouseId + "/inventory";
    }

    private String item(String code, int quantity) {
        return """
                {"sku":"%s","name":"CSV Chair","weightKg":2.5,"locationCode":"%s","quantity":%d}
                """.formatted(SKU, code, quantity);
    }

    private String batch(String... items) {
        return "{\"items\":[" + String.join(",", items) + "]}";
    }

    @Test
    void importsMultiplePositionsAndMakesThemAvailableToPickingTasks() throws Exception {
        mvc.perform(post(endpoint() + "/import").with(httpBasic(MANAGER, PASSWORD))
                        .contentType(MediaType.APPLICATION_JSON).content(batch(item("S1", 10), item("S2", 5))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.length()").value(2));
        mvc.perform(get("/api/catalog/products").param("warehouseId", warehouseId.toString())
                        .with(httpBasic(MANAGER, PASSWORD)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].availableQuantity").value(15));
        assertEquals(1, jdbc.queryForObject("SELECT COUNT(*) FROM public.products WHERE sku = ?", Integer.class, SKU));
    }

    @Test
    void rollsBackAllPositionsAndNewProductsWhenSecondItemFails() throws Exception {
        mvc.perform(post(endpoint() + "/import").with(httpBasic(MANAGER, PASSWORD))
                        .contentType(MediaType.APPLICATION_JSON).content(batch(item("S1", 10), item("MISSING", 5))))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.message").value("Item 2: Storage location not found in selected warehouse: MISSING"));
        mvc.perform(get(endpoint()).with(httpBasic(MANAGER, PASSWORD)))
                .andExpect(status().isOk()).andExpect(jsonPath("$.length()").value(0));
        assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM public.products WHERE sku = ?", Integer.class, SKU));
    }

    @Test
    void rejectsDuplicatePositionsAndRollsBack() throws Exception {
        mvc.perform(post(endpoint() + "/import").with(httpBasic(MANAGER, PASSWORD))
                        .contentType(MediaType.APPLICATION_JSON).content(batch(item("S1", 10), item("S1", 5))))
                .andExpect(status().isConflict());
        mvc.perform(get(endpoint()).with(httpBasic(MANAGER, PASSWORD)))
                .andExpect(status().isOk()).andExpect(jsonPath("$.length()").value(0));
    }

    @Test
    void validatesNestedItemsAndBatchSize() throws Exception {
        for (String body : new String[]{batch(), batch(item("S1", -1)), batch("null"),
                batch(java.util.Collections.nCopies(201, item("S1", 1)).toArray(String[]::new))}) {
            mvc.perform(post(endpoint() + "/import").with(httpBasic(MANAGER, PASSWORD))
                            .contentType(MediaType.APPLICATION_JSON).content(body))
                    .andExpect(status().isBadRequest());
        }
        assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM public.products WHERE sku = ?", Integer.class, SKU));
    }

    @Test
    void onlyAllowsManagers() throws Exception {
        mvc.perform(post(endpoint() + "/import").contentType(MediaType.APPLICATION_JSON).content(batch(item("S1", 1))))
                .andExpect(status().isUnauthorized());
        mvc.perform(post(endpoint() + "/import").with(httpBasic(PICKER, PASSWORD))
                        .contentType(MediaType.APPLICATION_JSON).content(batch(item("S1", 1))))
                .andExpect(status().isForbidden());
    }
}
