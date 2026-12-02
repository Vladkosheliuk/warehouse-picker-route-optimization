# Data Dictionary

## 1. Overview

This document describes the application tables, column definitions and database constraints of the Warehouse Picker Route Optimization Platform.

| Property | Value |
|---|---|
| Database | PostgreSQL |
| Schema | public |
| Schema version | V1-V5 |
| Application tables | 10 |

The Flyway SQL migrations are the source of truth for the database structure.

### Constraint Notation

| Abbreviation | Meaning |
|---|---|
| PK | Primary key |
| FK | Foreign key |
| UQ | Unique constraint |
| NN | NOT NULL |
| NULL | Nullable column |

All primary key columns named id use BIGINT GENERATED ALWAYS AS IDENTITY.

## 2. warehouses

**Purpose:** Stores general warehouse information.

**Migration:** V1

| Column | Data Type | Constraints | Description |
|---|---|---|---|
| id | BIGINT | PK, Identity | Warehouse identifier |
| name | VARCHAR(150) | NN | Warehouse name |
| description | TEXT | NULL | Optional description |
| created_at | TIMESTAMPTZ | NN, DEFAULT NOW() | Creation timestamp |

## 3. warehouse_nodes

**Purpose:** Stores warehouse navigation points and storage locations.

**Migration:** V1

| Column | Data Type | Constraints | Description |
|---|---|---|---|
| id | BIGINT | PK, Identity | Node identifier |
| warehouse_id | BIGINT | FK, NN | Parent warehouse |
| node_code | VARCHAR(50) | NN | Node code |
| node_type | VARCHAR(30) | NN, CHECK | Node category |
| x_coordinate | NUMERIC(10,2) | NN | Horizontal coordinate |
| y_coordinate | NUMERIC(10,2) | NN | Vertical coordinate |

Foreign key:

- warehouse_id references warehouses(id).

Unique constraints:

- (warehouse_id, node_code)
- (id, warehouse_id)

Allowed node types:

- ENTRANCE
- EXIT
- INTERSECTION
- STORAGE

## 4. warehouse_edges

**Purpose:** Stores weighted connections between warehouse nodes.

**Migration:** V1

| Column | Data Type | Constraints | Description |
|---|---|---|---|
| id | BIGINT | PK, Identity | Connection identifier |
| warehouse_id | BIGINT | FK, NN | Parent warehouse |
| from_node_id | BIGINT | FK, NN | Starting node |
| to_node_id | BIGINT | FK, NN | Destination node |
| distance_m | NUMERIC(10,2) | NN, CHECK | Distance in metres |
| is_bidirectional | BOOLEAN | NN, DEFAULT TRUE | Whether movement is allowed in both directions |

Foreign keys:

- warehouse_id references warehouses(id).
- (from_node_id, warehouse_id) references warehouse_nodes(id, warehouse_id).
- (to_node_id, warehouse_id) references warehouse_nodes(id, warehouse_id).

Unique constraint:

- (warehouse_id, from_node_id, to_node_id)

Check constraints:

- distance_m > 0
- from_node_id <> to_node_id

## 5. products

**Purpose:** Stores shared product information.

**Migration:** V2

| Column | Data Type | Constraints | Description |
|---|---|---|---|
| id | BIGINT | PK, Identity | Product identifier |
| sku | VARCHAR(50) | NN, UQ | Unique product SKU |
| name | VARCHAR(200) | NN | Product name |
| weight_kg | NUMERIC(10,3) | NN, CHECK | Weight of one product unit in kilograms |

Check constraint:

- weight_kg > 0

Product information is shared between all inventory positions containing the same product.

## 6. product_locations

**Purpose:** Stores product quantities at warehouse locations.

**Migration:** V2

| Column | Data Type | Constraints | Description |
|---|---|---|---|
| id | BIGINT | PK, Identity | Inventory position identifier |
| product_id | BIGINT | FK, NN | Stored product |
| node_id | BIGINT | FK, NN | Warehouse location |
| quantity | INTEGER | NN, DEFAULT 0, CHECK | Available stock quantity |

Foreign keys:

- product_id references products(id).
- node_id references warehouse_nodes(id).

Unique constraint:

- (product_id, node_id)

Check constraint:

- quantity >= 0

The application additionally requires inventory positions to reference STORAGE nodes.

## 7. users

**Purpose:** Stores application user accounts.

**Migration:** V3

| Column | Data Type | Constraints | Description |
|---|---|---|---|
| id | BIGINT | PK, Identity | User identifier |
| username | VARCHAR(100) | NN, UQ, CHECK | Unique login name |
| password_hash | VARCHAR(255) | NN, CHECK | BCrypt password hash |
| full_name | VARCHAR(150) | NN, CHECK | User display name |
| role | VARCHAR(30) | NN, CHECK | Application role |
| is_active | BOOLEAN | NN, DEFAULT TRUE | Account availability |
| created_at | TIMESTAMPTZ | NN, DEFAULT NOW() | Account creation timestamp |

Allowed roles:

- MANAGER
- PICKER

The username, password hash and full name must not be empty after trimming whitespace.

Plaintext passwords are not stored in this table.

JWT access tokens are not stored in the database.

## 8. picking_tasks

**Purpose:** Stores picking task information and lifecycle status.

**Migration:** V4

| Column | Data Type | Constraints | Description |
|---|---|---|---|
| id | BIGINT | PK, Identity | Task identifier |
| warehouse_id | BIGINT | FK, NN | Associated warehouse |
| created_by_id | BIGINT | FK, NN | Task creator |
| assigned_picker_id | BIGINT | FK, NULL | Assigned picker |
| status | VARCHAR(30) | NN, DEFAULT 'NEW', CHECK | Current task status |
| created_at | TIMESTAMPTZ | NN, DEFAULT NOW() | Task creation time |
| started_at | TIMESTAMPTZ | NULL | Picking start time |
| completed_at | TIMESTAMPTZ | NULL | Task completion time |

Foreign keys:

- warehouse_id references warehouses(id).
- created_by_id references users(id).
- assigned_picker_id references users(id).

Allowed statuses:

- NEW
- ASSIGNED
- IN_PROGRESS
- COMPLETED
- CANCELLED

Timestamp constraints:

- started_at must not precede created_at.
- completed_at requires started_at and must not precede it.

## 9. picking_task_items

**Purpose:** Stores required products and collection progress.

**Migration:** V4

| Column | Data Type | Constraints | Description |
|---|---|---|---|
| id | BIGINT | PK, Identity | Task item identifier |
| task_id | BIGINT | FK, NN | Parent picking task |
| product_id | BIGINT | FK, NN | Required product |
| required_quantity | INTEGER | NN, CHECK | Requested quantity |
| collected_quantity | INTEGER | NN, DEFAULT 0, CHECK | Confirmed collected quantity |

Foreign keys:

- task_id references picking_tasks(id).
- product_id references products(id).

Unique constraint:

- (task_id, product_id)

Check constraints:

- required_quantity > 0
- collected_quantity >= 0
- collected_quantity <= required_quantity

The collected_quantity column is used to restore picking progress.

## 10. picking_routes

**Purpose:** Stores calculated picking routes and route metrics.

**Migration:** V5

| Column | Data Type | Constraints | Description |
|---|---|---|---|
| id | BIGINT | PK, Identity | Route identifier |
| task_id | BIGINT | FK, NN | Associated picking task |
| algorithm | VARCHAR(30) | NN, CHECK | Selected routing algorithm |
| total_distance_m | NUMERIC(12,2) | NN, CHECK | Total route distance in metres |
| load_distance_kg_m | NUMERIC(16,3) | NN, CHECK | Accumulated load-distance |
| calculation_time_ms | INTEGER | NN, CHECK | Route calculation time in milliseconds |
| created_at | TIMESTAMPTZ | NN, DEFAULT NOW() | Route creation timestamp |

Foreign key:

- task_id references picking_tasks(id).

Allowed algorithm identifiers:

- OPTIMIZED
- S_SHAPE

Distance, load-distance and calculation time must be non-negative.

The database supports multiple route records per task.

The current picking-session service expects one saved route for the task.

## 11. route_stops

**Purpose:** Stores the ordered stops of a picking route.

**Migration:** V5

| Column | Data Type | Constraints | Description |
|---|---|---|---|
| id | BIGINT | PK, Identity | Route stop identifier |
| route_id | BIGINT | FK, NN | Parent route |
| node_id | BIGINT | FK, NN | Warehouse node |
| stop_order | INTEGER | NN, CHECK | Position in the route |
| product_id | BIGINT | FK, NULL | Product collected at the stop |
| quantity | INTEGER | NULL, CHECK | Planned collection quantity |
| distance_from_previous_m | NUMERIC(12,2) | NN, CHECK | Distance from the previous point |
| carried_weight_after_kg | NUMERIC(12,3) | NN, CHECK | Carried weight after the stop |

Foreign keys:

- route_id references picking_routes(id).
- node_id references warehouse_nodes(id).
- product_id references products(id).

Unique constraint:

- (route_id, stop_order)

Check constraints:

- stop_order >= 1
- distance_from_previous_m >= 0
- carried_weight_after_kg >= 0

Product collection stops require a product reference and a positive quantity.

Non-collection stops require both product_id and quantity to be NULL.

The application stores collection stops followed by the final exit.

Intermediate graph nodes are reconstructed during route restoration.

## 12. Data Quality and Business Validation

Some rules require validation beyond individual database constraints.

| Data Category | Application Validation |
|---|---|
| Warehouse maps | Connectivity and valid navigation paths |
| Inventory | Storage node type and warehouse consistency |
| Products | Valid product metadata and protection of active tasks |
| Users | Account eligibility and role permissions |
| Picking tasks | Available stock and valid status transitions |
| Picking routes | Valid graph references and route consistency |
| Collection progress | Expected stop order and remaining quantities |

Database constraints and backend validation work together to maintain data integrity.

## 13. Migration History

Flyway records applied migrations in the flyway_schema_history table.

| Version | Migration |
|---|---|
| V1 | V1__create_warehouse_structure.sql |
| V2 | V2__create_products.sql |
| V3 | V3__create_users.sql |
| V4 | V4__create_picking_tasks.sql |
| V5 | V5__create_routes.sql |

Migration source files:

[Flyway Migrations](../../backend/src/main/resources/db/migration/)

## 14. Related Documentation

- [Database Schema](DATABASE_SCHEMA.md)
- [Database Setup](DATABASE_SETUP.md)
- [Entity Relationship Diagram](database_schema.png)
- [Database Security Scripts](../../database/security/)
- [Project Overview](../../README.md)