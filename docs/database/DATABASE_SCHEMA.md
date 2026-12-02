# Database Schema

## 1. Overview

The Warehouse Picker Route Optimization Platform uses PostgreSQL as its relational database.

The database stores warehouse layouts, product inventory, user accounts, picking tasks, calculated routes and collection progress.

A transactional relational model was selected because the application requires structured relationships, referential integrity and consistent updates across multiple tables.

| Property | Value |
|---|---|
| Database | PostgreSQL |
| Hosting | Supabase |
| Schema | public |
| Data model | Relational, OLTP |
| Application tables | 10 |
| Schema management | Flyway |
| ORM | Spring Data JPA and Hibernate |

## 2. Entity Relationship Diagram

The following diagram represents the database tables, attributes, primary keys, foreign keys and relationships.

![Database Schema](database_schema.png)

The diagram was created using dbdiagram.io.

The database structure is defined by five versioned SQL migrations.

## 3. Database Structure

The application tables are divided into five functional groups.

| Group | Tables |
|---|---|
| Warehouse structure | warehouses, warehouse_nodes, warehouse_edges |
| Inventory | products, product_locations |
| User management | users |
| Picking tasks | picking_tasks, picking_task_items |
| Route optimization | picking_routes, route_stops |

The additional flyway_schema_history table is maintained by Flyway and is not part of the application domain model.

### Warehouse Structure

Warehouse layouts are represented as weighted graphs.

The warehouses table stores general warehouse information.

The warehouse_nodes table contains entrances, exits, intersections and storage locations with their coordinates.

The warehouse_edges table stores connections between nodes, distances and permitted movement directions.

Composite foreign keys ensure that connected nodes belong to the same warehouse.

### Product Inventory

Product information is stored in the products table.

Each product has a unique SKU, name and positive weight.

The product_locations table connects products with storage locations and stores available quantities.

A product can be stored in multiple locations and warehouses.

Product metadata is shared across inventory positions, while location and quantity belong to an individual inventory position.

### Users and Picking Tasks

The users table stores application accounts with MANAGER or PICKER roles.

Picking tasks reference a warehouse, their creator and an assigned picker.

The picking_task_items table contains required products and their required and collected quantities.

Task statuses are validated by database constraints and application business rules.

### Picking Routes

The picking_routes table stores calculated route information associated with a picking task.

Supported algorithms:

- OPTIMIZED
- S_SHAPE

Each stored route contains its total distance, accumulated load-distance, calculation time and creation timestamp.

The route_stops table stores ordered collection stops and the final exit.

Intermediate navigation nodes are reconstructed from the warehouse graph.

The database schema allows multiple route records per task. The current picking-session service expects a single saved route and rejects ambiguous route records.

## 4. Table Relationships

| Parent table | Child table | Relationship |
|---|---|---|
| warehouses | warehouse_nodes | One-to-many |
| warehouses | warehouse_edges | One-to-many |
| warehouses | picking_tasks | One-to-many |
| warehouse_nodes | warehouse_edges | One-to-many for each endpoint |
| products | product_locations | One-to-many |
| warehouse_nodes | product_locations | One-to-many |
| users | picking_tasks | One-to-many as creator |
| users | picking_tasks | One-to-many as assigned picker |
| picking_tasks | picking_task_items | One-to-many |
| products | picking_task_items | One-to-many |
| picking_tasks | picking_routes | One-to-many |
| picking_routes | route_stops | One-to-many |
| warehouse_nodes | route_stops | One-to-many |
| products | route_stops | One-to-many |

The assigned picker and route stop product references are nullable.

All application relationships are implemented using foreign key constraints.

## 5. Database Normalization

The database was designed according to Third Normal Form principles to reduce unnecessary data duplication and maintain consistency.

### First Normal Form (1NF)

Each table has a primary key and stores atomic attribute values.

Repeating groups are represented through separate records.

For example, products required for a picking task are stored individually in picking_task_items rather than as a list inside picking_tasks.

### Second Normal Form (2NF)

Non-key attributes depend on the complete candidate key.

Examples include:

- Inventory quantity depends on the product and storage location.
- Required and collected quantities depend on the task and product.
- Route stop information depends on the route and stop order.

### Third Normal Form (3NF)

Independent entities are stored separately.

Product names and weights are stored in products rather than duplicated in picking task items.

User information is stored in users rather than repeated in each picking task.

Warehouse coordinates are stored in warehouse_nodes and referenced by warehouse_edges.

### Design Considerations

Selected calculated values are intentionally stored to preserve route calculation results:

- total_distance_m
- load_distance_kg_m
- calculation_time_ms
- carried_weight_after_kg

The warehouse_edges table also stores warehouse_id together with its endpoint identifiers.

This controlled redundancy supports composite foreign keys and ensures that connected nodes belong to the same warehouse.

These design decisions are documented as practical exceptions to strict normalization.

## 6. Data Integrity

Database constraints provide structural data validation.

| Constraint | Purpose |
|---|---|
| PRIMARY KEY | Unique record identification |
| FOREIGN KEY | Referential integrity |
| UNIQUE | Prevention of duplicate business identifiers |
| NOT NULL | Required attribute validation |
| CHECK | Validation of permitted values and numeric ranges |
| DEFAULT | Initialization of selected attributes |

All application primary keys use PostgreSQL BIGINT identity columns.

Additional business validation is performed by backend services.

Examples include:

- Warehouse graph connectivity.
- Valid storage node types.
- Product availability.
- Picker account eligibility.
- Picking task state transitions.
- Route consistency and stop confirmation order.
- Protection of products used in active picking tasks.

Detailed column definitions are available in the [Data Dictionary](DATA_DICTIONARY.md).

## 7. Transaction Management

PostgreSQL transactions and Spring transaction management are used to maintain consistent application data.

The following operations require transactional processing:

| Operation | Transaction scope |
|---|---|
| Warehouse map import | Store warehouse nodes and edges |
| Inventory import | Validate and store the complete submitted batch |
| Inventory update | Update product metadata and inventory position |
| Task creation | Store the task, required items and recommended route |
| Task assignment | Update assignment and prepare the saved route |
| Route preparation | Store the route and ordered stops |
| Stop confirmation | Validate the expected stop and update collected quantity |
| Task completion | Validate collected quantities and update task status |

If an operation fails, its transaction is rolled back.

Database locks are used in selected service operations to coordinate concurrent changes and protect picking task progress.

## 8. Route Persistence

The current application stores the recommended picking route during task assignment.

Route comparison and persistent picking sessions serve different purposes.

The route comparison API calculates alternative route results without replacing the saved picking session.

The picking-session service stores the selected route and restores it when the picker starts or resumes an assigned task.

Picking progress is determined from the saved route and collected product quantities.

This allows the route and current collection progress to remain available after browser reloads and backend restarts.

## 9. Database Security

Database permissions are separated from application-level authorization.

| Database role | Responsibility |
|---|---|
| postgres or database owner | Administration and schema migrations |
| app_read | Restricted read-only access |
| app_write | Application data access and modification |
| warehouse_app | Dedicated application login account |

The application uses a restricted database account for normal operations.

Flyway uses separate credentials with the permissions required to manage schema migrations.

The read-only role is restricted from accessing password hashes.

Application roles MANAGER and PICKER are enforced by Spring Security and service-level authorization.

Database credentials are supplied externally and are not stored in the application source code.

See [Database Setup](DATABASE_SETUP.md) for role configuration instructions.

## 10. Database Testing

The database was previously verified using dedicated SQL scripts and a demonstration dataset containing 80 records across all ten application tables.

### Constraint Verification

| Tested condition | Result |
|---|---|
| Negative product weight | Passed |
| Duplicate product SKU | Passed |
| Missing product name | Passed |
| Invalid foreign key reference | Passed |
| Negative stock quantity | Passed |

### Transaction Verification

The SQL transaction test verifies that an invalid task item causes the entire task creation transaction to be rolled back.

The previous verification confirmed that neither the task nor its valid item remained after the failed operation.

### Application Verification

The development version was additionally tested for:

- Inventory editing.
- Protection of products used in active tasks.
- Saved route creation and restoration.
- Persistence of collected quantities.
- Data recovery after backend restart.

Backend integration test results are documented in [Automated Testing](../testing/AUTOMATED_TESTING.md).

## 11. Current Limitations

The picking workflow records collected product quantities but does not automatically deduct them from inventory stock.

Automatic inventory reservation and historical route analytics are outside the current implementation scope.

The application uses the existing warehouse graph to reconstruct saved navigation paths.

The warehouse structure is therefore expected to remain consistent during picking operations.

## 12. Supporting Files

| Resource | Location |
|---|---|
| Database migrations | [Flyway SQL migrations](../../backend/src/main/resources/db/migration/) |
| Security configuration | [Database security scripts](../../database/security/) |
| Demonstration dataset | [Seed data](../../database/seed/01_seed_test_data.sql) |
| Constraint verification | [Constraint tests](../../database/tests/01_test_constraints.sql) |
| Transaction verification | [Transaction tests](../../database/tests/02_test_transactions.sql) |
| Permission verification | [Permission tests](../../database/security/03_verify_permissions.sql) |

## 13. Related Documentation

- [Database Setup](DATABASE_SETUP.md)
- [Data Dictionary](DATA_DICTIONARY.md)
- [System Architecture](../ARCHITECTURE.md)
- [Project Overview](../../README.md)