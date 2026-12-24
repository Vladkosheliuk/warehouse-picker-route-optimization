# REST API Reference

## 1. Overview

The Warehouse Picker Route Optimization API provides
access to warehouse management, inventory, user accounts,
picking tasks and route planning.

| Property | Value |
|---|---|
| API version | 1.0.0 |
| Architecture | REST |
| Data format | JSON |
| Specification | OpenAPI 3.1 |
| API operations | 32 |
| Local server | http://localhost:8080 |
| API prefix | /api |

The complete request and response schemas are available
in the [OpenAPI specification](openapi.yaml).

All identifiers and example values in this document
are illustrative.

## 2. Authentication

The API supports two authentication mechanisms:

- HTTP Basic for external API clients.
- JWT authentication using an HttpOnly cookie for
  browser sessions.

Browser requests that modify application data also
require CSRF protection.

| Role | Responsibilities |
|---|---|
| MANAGER | Warehouse, inventory, user and task management |
| PICKER | Access to assigned tasks and picking operations |

Authentication instructions are provided in
[Getting Started](GETTING_STARTED.md).

## 3. Authentication Endpoints

| Method | Endpoint | Success | Other responses |
|---|---|---:|---|
| GET | /api/auth/csrf | 200 | 401, 403 |
| POST | /api/auth/login | 204 | 400, 401, 403 |
| GET | /api/auth/me | 200 | 401, 403 |
| POST | /api/auth/logout | 204 | 401, 403 |

### Get CSRF Token

`GET /api/auth/csrf`

No request body or query parameters are required.

Example response:

```json
{
  "headerName": "X-XSRF-TOKEN",
  "token": "<csrf-token>"
}
```

The client must retain the associated CSRF cookie.

### Login

`POST /api/auth/login`

Requires the CSRF cookie and header.

Example request:

```json
{
  "username": "demo-manager",
  "password": "<password>"
}
```

A successful response returns HTTP 204 and issues
the authentication cookie.

### Current User

`GET /api/auth/me`

Example response:

```json
{
  "username": "demo-manager",
  "role": "MANAGER"
}
```

### Logout

`POST /api/auth/logout`

Requires an authenticated JWT session and a valid
CSRF token.

No request body is required.

The access token is revoked and its cookie is cleared.

## 4. Warehouse Management

All warehouse management operations require
the MANAGER role.

| Method | Endpoint | Success | Other responses |
|---|---|---:|---|
| GET | /api/warehouses | 200 | 401, 403 |
| GET | /api/warehouses/{id} | 200 | 401, 403, 404 |
| POST | /api/warehouses | 201 | 400, 401, 403 |
| PUT | /api/warehouses/{id} | 200 | 400, 401, 403, 404 |
| DELETE | /api/warehouses/{id} | 204 | 401, 403, 404, 409 |

Example create request:

`POST /api/warehouses`

```json
{
  "name": "Demo Warehouse",
  "description": "Warehouse used for route testing"
}
```

Example update request:

`PUT /api/warehouses/1`

```json
{
  "name": "Updated Warehouse",
  "description": "Updated warehouse description"
}
```

Example warehouse response:

```json
{
  "id": 1,
  "name": "Updated Warehouse",
  "description": "Updated warehouse description"
}
```

The list endpoint returns an array of warehouse objects.

Deletion returns HTTP 204 with no response body.

Warehouses with dependent records cannot be deleted.

## 5. Warehouse Maps

Warehouse maps represent the navigation graph.

| Method | Endpoint | Success | Other responses |
|---|---|---:|---|
| GET | /api/warehouses/{warehouseId}/map | 200 | 401, 403, 404 |
| POST | /api/warehouses/{warehouseId}/map/import | 201 | 400, 401, 403, 404, 409 |

Both operations require the MANAGER role.

Example map import:

`POST /api/warehouses/1/map/import`

```json
{
  "nodes": [
    {
      "code": "ENTRY",
      "type": "ENTRANCE",
      "x": 0,
      "y": 0
    },
    {
      "code": "S1",
      "type": "STORAGE",
      "x": 0,
      "y": 5
    },
    {
      "code": "EXIT",
      "type": "EXIT",
      "x": 0,
      "y": 10
    }
  ],
  "edges": [
    {
      "from": "ENTRY",
      "to": "S1",
      "distanceM": 5,
      "bidirectional": true
    },
    {
      "from": "S1",
      "to": "EXIT",
      "distanceM": 5,
      "bidirectional": true
    }
  ]
}
```

The import and retrieval operations return the
warehouse graph using the WarehouseMapDTO model.

Supported node types:

- ENTRANCE
- EXIT
- INTERSECTION
- STORAGE

The map must contain valid node references,
positive edge distances and navigable connections.

The import operation is intended for warehouses
without an existing map.

## 6. User Management

| Method | Endpoint | Success | Other responses |
|---|---|---:|---|
| GET | /api/users | 200 | 401, 403 |
| POST | /api/users | 201 | 400, 401, 403, 409 |

Both operations require the MANAGER role.

Example request:

`POST /api/users`

```json
{
  "username": "demo-picker",
  "fullName": "Demo Picker",
  "password": "<password-at-least-12-characters>",
  "role": "PICKER"
}
```

Example response:

```json
{
  "id": 2,
  "username": "demo-picker",
  "fullName": "Demo Picker",
  "role": "PICKER",
  "active": true
}
```

The list operation returns an array of user objects.

Passwords and password hashes are not included
in user responses.

## 7. Product Catalog and Inventory

All operations in this section require the MANAGER role.

| Method | Endpoint | Success | Other responses |
|---|---|---:|---|
| GET | /api/catalog/products?warehouseId={id} | 200 | 400, 401, 403, 404 |
| GET | /api/catalog/warehouses/{warehouseId}/inventory | 200 | 401, 403, 404 |
| POST | /api/catalog/warehouses/{warehouseId}/inventory | 201 | 400, 401, 403, 404, 409 |
| PUT | /api/catalog/warehouses/{warehouseId}/inventory/{locationId} | 200 | 400, 401, 403, 404, 409 |
| POST | /api/catalog/warehouses/{warehouseId}/inventory/import | 201 | 400, 401, 403, 404, 409 |

### Available Products

`GET /api/catalog/products?warehouseId=1`

Example response:

```json
[
  {
    "id": 10,
    "sku": "CHAIR-001",
    "name": "Office Chair",
    "weightKg": 12.5,
    "availableQuantity": 50
  }
]
```

This operation provides product options for
picking task creation.

### Warehouse Inventory

`GET /api/catalog/warehouses/1/inventory`

Returns one record per product and storage location,
including inventory positions with zero stock.

Example response:

```json
[
  {
    "locationId": 8,
    "productId": 10,
    "sku": "CHAIR-001",
    "name": "Office Chair",
    "weightKg": 12.5,
    "nodeId": 5,
    "locationCode": "S1",
    "quantity": 50
  }
]
```

### Add Inventory

`POST /api/catalog/warehouses/1/inventory`

Example request:

```json
{
  "sku": "CHAIR-001",
  "name": "Office Chair",
  "weightKg": 12.5,
  "locationCode": "S1",
  "quantity": 50
}
```

Returns the created InventoryItem object.

An existing SKU can be reused when its product
information matches.

Existing inventory positions are not overwritten.

### Update Inventory

`PUT /api/catalog/warehouses/1/inventory/8`

Example request:

```json
{
  "sku": "CHAIR-002",
  "name": "Updated Office Chair",
  "weightKg": 13,
  "locationCode": "S1",
  "quantity": 75
}
```

Returns the updated InventoryItem object.

The SKU, name and weight belong to the shared product
record and therefore affect all warehouses containing
that product.

The location and quantity belong to the selected
inventory position.

Products used in open picking tasks cannot be modified.

### Import Inventory

`POST /api/catalog/warehouses/1/inventory/import`

Example request:

```json
{
  "items": [
    {
      "sku": "LAMP-001",
      "name": "Desk Lamp",
      "weightKg": 1.2,
      "locationCode": "S1",
      "quantity": 20
    }
  ]
}
```

The endpoint accepts between 1 and 200 inventory positions.

The import is transactional. If an item fails validation,
the submitted batch is not partially saved.

The response contains the created inventory positions.

CSV files are parsed by the frontend and submitted
to this endpoint as JSON.

## 8. Picking Tasks

### Endpoint Index

| Method | Endpoint | Role | Success | Other responses |
|---|---|---|---:|---|
| GET | /api/tasks | MANAGER | 200 | 401, 403 |
| POST | /api/tasks | MANAGER | 201 | 400, 401, 403, 404, 409 |
| GET | /api/tasks/my | PICKER | 200 | 401, 403 |
| GET | /api/tasks/{id} | Both | 200 | 401, 403, 404 |
| POST | /api/tasks/{id}/assign | MANAGER | 200 | 400, 401, 403, 404, 409 |
| POST | /api/tasks/{id}/start | PICKER | 200 | 401, 403, 404, 409 |
| POST | /api/tasks/{id}/items/{itemId}/collect | PICKER | 200 | 400, 401, 403, 404, 409 |
| POST | /api/tasks/{id}/complete | PICKER | 200 | 401, 403, 404, 409 |
| POST | /api/tasks/{id}/cancel | MANAGER | 200 | 401, 403, 404, 409 |

Pickers can access only tasks assigned to their accounts.

### Create and Assign a Task

`POST /api/tasks`

```json
{
  "warehouseId": 1,
  "pickerId": 2,
  "items": [
    {
      "productId": 10,
      "quantity": 2
    }
  ]
}
```

The backend validates the task and prepares the
recommended route within the assignment transaction.

If route preparation fails, task creation is rolled back.

### Assign or Reassign

`POST /api/tasks/15/assign`

```json
{
  "pickerId": 2
}
```

The operation is available for tasks in an
appropriate assignment state.

### Start a Task

`POST /api/tasks/15/start`

No request body is required.

The assigned picker starts the task, changing its
status to IN_PROGRESS.

### Collect Product Quantity

`POST /api/tasks/15/items/21/collect`

```json
{
  "quantity": 1
}
```

This operation supports quantity-based collection
where a saved route is not controlling the workflow.

For tasks with a saved route, use the route
confirmation endpoint described in Section 10.

### Complete or Cancel a Task

```text
POST /api/tasks/15/complete
POST /api/tasks/15/cancel
```

Neither operation requires a request body.

Completion requires the necessary product quantities
to have been collected.

Cancellation is restricted to permitted task states.

### Task Response

Task retrieval and successful task operations return
the TaskResponse model.

Example:

```json
{
  "id": 15,
  "warehouseId": 1,
  "warehouseName": "Demo Warehouse",
  "assignedPickerId": 2,
  "assignedPickerUsername": "demo-picker",
  "status": "ASSIGNED",
  "createdAt": "2026-12-02T12:00:00Z",
  "startedAt": null,
  "completedAt": null,
  "items": [
    {
      "id": 21,
      "productId": 10,
      "sku": "CHAIR-001",
      "productName": "Office Chair",
      "requiredQuantity": 2,
      "collectedQuantity": 0
    }
  ]
}
```

The task list endpoints return arrays of this model.

Supported task statuses:

- NEW
- ASSIGNED
- IN_PROGRESS
- COMPLETED
- CANCELLED

## 9. Picking Navigation

`GET /api/tasks/{taskId}/map`

Success response: HTTP 200.

The operation returns the warehouse navigation graph
associated with the selected task.

Pickers are restricted to their own eligible tasks.

Example response:

```json
{
  "taskId": 15,
  "warehouseId": 1,
  "nodes": [
    {
      "id": 4,
      "code": "ENTRY",
      "type": "ENTRANCE",
      "x": 0,
      "y": 0
    },
    {
      "id": 5,
      "code": "S1",
      "type": "STORAGE",
      "x": 0,
      "y": 5
    },
    {
      "id": 6,
      "code": "EXIT",
      "type": "EXIT",
      "x": 0,
      "y": 10
    }
  ],
  "edges": [
    {
      "fromNodeId": 4,
      "toNodeId": 5,
      "distanceM": 5,
      "bidirectional": true
    },
    {
      "fromNodeId": 5,
      "toNodeId": 6,
      "distanceM": 5,
      "bidirectional": true
    }
  ]
}
```

Unlike the warehouse map import model, this response
uses database node identifiers for navigation.

## 10. Picking Route Sessions

These operations require the PICKER role, task
ownership and IN_PROGRESS status.

| Method | Endpoint | Success | Other responses |
|---|---|---:|---|
| GET | /api/tasks/{taskId}/route | 200 | 401, 403, 404, 409 |
| POST | /api/tasks/{taskId}/route | 200 | 400, 401, 403, 404, 409 |
| POST | /api/tasks/{taskId}/route/confirm | 200 | 400, 401, 403, 404, 409 |

### Restore a Saved Route

`GET /api/tasks/15/route`

No request body is required.

Returns the current task and its saved route.

The route field is null if no saved route exists.

### Prepare a Route

`POST /api/tasks/15/route`

```json
{
  "restartAtEntrance": false
}
```

An existing saved route is returned without replacement.

If a task has previous collection progress but no saved
route, restartAtEntrance must confirm that the picker
has returned to the entrance and secured collected
products before a new route is prepared.

### Confirm the Current Stop

`POST /api/tasks/15/route/confirm`

```json
{
  "routeId": 5,
  "stopOrder": 1
}
```

The backend confirms the expected stop and updates
the collected quantity.

Outdated route IDs, repeated confirmations and
incorrect picking sequences are rejected.

The exit is not a product collection stop.

### Response Models

| Model | Fields |
|---|---|
| State | task, route |
| SavedRoute | routeId, step, comparison, map |
| Confirmation | task, step |

The task field uses the TaskResponse model.

The comparison field uses the RouteComparison model.

The map field contains the warehouse navigation graph.

The step field is the zero-based index of the next
route stop. The stopOrder request field starts at 1.

For saved route sessions, comparison.optimized contains
the selected route, even when recommendedAlgorithm
is S_SHAPE. The comparison.sShape field is null.

## 11. Route Calculation and Comparison

`POST /api/routes/calculate/{taskId}`

No request body is required.

Managers can compare picking routes. Pickers are
restricted by task ownership and access rules.

| Status | Meaning |
|---|---|
| 200 | Route calculation successful |
| 400 | Invalid route calculation data |
| 401 | Authentication required |
| 403 | Access denied |
| 404 | Picking task not found |
| 409 | Warehouse or inventory conflict |

The response contains route metrics and the
recommended algorithm.

Example RouteResult:

```json
{
  "stops": [
    {
      "nodeId": 5,
      "productId": 10,
      "quantity": 2,
      "distanceFromPreviousM": 5,
      "carriedWeightAfterKg": 25
    },
    {
      "nodeId": 6,
      "productId": null,
      "quantity": 0,
      "distanceFromPreviousM": 5,
      "carriedWeightAfterKg": 25
    }
  ],
  "totalDistanceM": 10,
  "loadDistanceKgM": 125,
  "fullPathNodeIds": [4, 5, 6]
}
```

The RouteComparison response contains:

| Field | Description |
|---|---|
| taskId | Picking task identifier |
| warehouseId | Warehouse identifier |
| optimized | Recommended route result |
| sShape | S-shape comparison result, when available |
| recommendedAlgorithm | OPTIMIZED or S_SHAPE |

The calculation endpoint is used for route comparison.
It does not replace the persistent picking route session.

Persistent route preparation is handled by task assignment
and route session operations.

## 12. Error Handling

The API uses standard HTTP status codes.

| Status | Description |
|---|---|
| 200 | Successful operation |
| 201 | Resource created |
| 204 | Successful operation without response body |
| 400 | Invalid request or validation failure |
| 401 | Missing or invalid authentication |
| 403 | Insufficient permissions or CSRF rejection |
| 404 | Resource not found |
| 409 | Business rule or application state conflict |
| 500 | Unexpected internal server error |

Application error responses use the documented
ApiError model where applicable.

Example:

```json
{
  "timestamp": "2026-12-02T12:00:00Z",
  "status": 409,
  "error": "Conflict",
  "message": "Product is used by an open picking task.",
  "path": "/api/catalog/warehouses/1/inventory/8"
}
```

Validation responses may also include fieldErrors.

Unexpected server errors handled by the global exception
handler return an HTTP 500 response using Problem Details
(application/problem+json). Internal exception details
are recorded in server logs rather than exposed to clients.

Authentication and authorization failures may return
an empty response body.

An explicit CSRF rejection is identified by the
X-CSRF-Error response header.

Clients should not automatically repeat failed
mutations after network errors or business conflicts.

## 13. Interactive API Documentation

With the backend running:

- [Swagger UI](http://localhost:8080/swagger-ui/index.html)
- [OpenAPI JSON](http://localhost:8080/v3/api-docs)
- [OpenAPI YAML](http://localhost:8080/v3/api-docs.yaml)

The specification is generated from the Spring Boot
application and maintained in the repository.

## 14. Related Documentation

- [OpenAPI Specification](openapi.yaml)
- [Getting Started](GETTING_STARTED.md)
- [Integration Tutorial](INTEGRATION_TUTORIAL.md)
- [Request Examples](examples/)
- [Application Architecture](../ARCHITECTURE.md)