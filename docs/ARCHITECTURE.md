# System Architecture

## 1. Architecture Overview

The Warehouse Picker Route Optimization Platform uses
a client-server architecture with a React frontend,
a Spring Boot backend and a PostgreSQL database.

The backend is organized as a modular monolithic application.
Its components are separated according to their responsibilities,
while the application is built and deployed as a single unit.

This approach was selected to simplify development,
transaction management, testing and deployment.

## 2. System Components

The system consists of three main layers:

| Layer | Technologies | Responsibilities |
|---|---|---|
| Presentation | React, TypeScript | User interface and route visualization |
| Application | Java, Spring Boot | REST API, business logic and routing |
| Data | PostgreSQL, Hibernate | Data storage and persistence |

### Component Interaction

The frontend communicates with the backend through
REST endpoints using JSON.

Incoming requests are processed by Spring Security
before reaching the controllers. Controllers delegate
business operations to services, which interact with
routing algorithms and JPA repositories.

Hibernate provides object-relational mapping, while
Flyway manages database schema migrations.

OpenAPI and Swagger UI describe the communication
interface between the frontend and backend.

## 3. Backend Structure

The backend source code is located in:

`backend/src/main/java/com/warehouse/picker/`

| Package | Responsibility |
|---|---|
| algorithm | Shortest paths and picking route algorithms |
| config | Application, security and OpenAPI configuration |
| controller | REST API endpoints |
| dto | Request and response models |
| entity | Persistent domain objects |
| exception | Centralized exception handling |
| mapper | Conversion between entities and DTOs |
| repository | Database access interfaces |
| security | Authentication and authorization components |
| service | Business operations and transaction management |

Routing algorithms are separated from HTTP handling
and database access, allowing them to be tested independently.

## 4. Design Principles

The application follows a layered architecture with clearly separated responsibilities.

### Separation of Concerns

Controllers handle HTTP requests, services implement business rules, repositories manage database access, and algorithm classes perform route calculations.

### Dependency Injection

Dependencies are supplied through constructors using Spring's dependency injection mechanism. This reduces coupling between components and allows dependencies to be replaced with mocks during testing.

### Encapsulation

Business rules are implemented within service classes. Request and response DTOs separate the external API contract from internal persistence entities.

### Modularity and Testability

Routing algorithms are separated from HTTP communication and database access. This allows route calculations to be tested independently of controllers and persistence components.

The separation of authentication, inventory management, task execution and route calculation simplifies maintenance and further development.

## 5. Frontend Architecture

The frontend is a single-page application implemented
with React and TypeScript.

It provides separate workspaces for managers and pickers.

The application uses reusable components, API modules,
React state and role-based navigation.

Detailed frontend architecture is described in
[Frontend Documentation](../frontend/README.md).

## 6. Route Optimization

### Warehouse Graph

A warehouse is represented as a weighted graph. Nodes represent entrances, exits, storage locations and intersections. Edges represent walking paths with positive distances and may be directed or bidirectional.

### Shortest Path Calculation

`ShortestPathFinder` uses Dijkstra's algorithm to calculate the shortest valid path between warehouse nodes.

### Routing Strategies

| Component | Responsibility |
|---|---|
| `RouteOptimizer` | Calculates a picking sequence considering distance and accumulated carried weight |
| `InventoryRouteOptimizer` | Evaluates alternative storage locations when products are available at multiple positions |
| `SShapeRoutePlanner` | Generates the S-shape baseline route |
| `RouteRecommendation` | Selects the recommended route based on distance and load-distance |

### Load-Aware Optimization

The optimizer uses dynamic programming for tasks with up to 16 distinct picking locations. Larger tasks use heuristic search with multiple initial solutions and local search improvements.

The objective function combines total walking distance and normalized load-distance:

`C = D + 0.1 × (L / W)`

Where:

- `C` is the weighted route cost.
- `D` is the total walking distance in metres.
- `L` is the accumulated load-distance in kg·m.
- `W` is the total weight of the products in the order in kg.
- `0.1` is the load-weighting coefficient.

Load-distance is calculated by multiplying the distance of each route segment by the total product weight carried during that segment. The calculation includes the final segment from the last picking location to the warehouse exit.

Normalizing load-distance by the total order weight keeps the weighting coefficient comparable across orders with different total weights.

Products stored at the same location are grouped to avoid unnecessary movement between collection stops.

### Route Comparison and Recommendation

The S-shape strategy serves as the baseline for evaluating route quality.

The optimized route is recommended when at least one
of the two metrics improves without worsening the other.

The S-shape route is selected when both metrics are
equal or when the optimized route increases either
walking distance or load-distance.

KPI targets are used for performance evaluation
rather than as mandatory recommendation thresholds.

If the S-shape baseline cannot produce a feasible route, a valid optimized route can still be recommended without reporting unavailable comparison metrics.

The optimization approach does not guarantee a globally optimal solution for all task sizes and inventory configurations.

## 7. Picking Task Lifecycle

Each picking task has a status representing its
current stage in the collection process.

| Status | Description |
|---|---|
| NEW | Task awaiting assignment |
| ASSIGNED | Task assigned to a picker |
| IN_PROGRESS | Collection has started |
| COMPLETED | All required products have been collected and the task has been completed |
| CANCELLED | Task cancelled by a manager |

During task creation and assignment, the backend
validates product availability and prepares the
recommended picking route.

The assigned picker starts the task, follows the
saved route and confirms product collection.

Each operation is validated according to the current
task status and authenticated user permissions.

Completed and cancelled tasks represent final
states of the picking workflow.

## 8. Route Persistence and Recovery

Picking routes are stored in PostgreSQL together
with their ordered collection stops.

The route lifecycle consists of the following stages:

| Stage | Backend Operation |
|---|---|
| Assignment | Validate the task and prepare the recommended route |
| Persistence | Store the route and ordered stops |
| Execution | Load the saved route for the assigned picker |
| Confirmation | Update collected quantities and picking progress |
| Recovery | Restore the saved route and current picking step |
| Completion | Validate collected quantities and complete the task |

The stored route contains its algorithm, total
distance, load-distance and calculation time.

Intermediate navigation nodes are reconstructed
using the warehouse graph.

The current picking step is determined from
the saved route and collected product quantities.

Transaction management, task locking and stop
validation prevent duplicate collection confirmations.

Picking progress remains available after browser
reloads and backend restarts.

## 9. Database and Transactions

PostgreSQL stores warehouse layouts, products,
users, picking tasks and calculated routes.

Spring Data JPA and Hibernate provide database access.

Flyway manages the database structure through
versioned SQL migrations.

Transactions are used for operations that require
consistent changes across multiple records.

Important transaction scenarios include:

- Warehouse map import.
- Inventory batch import.
- Task creation and route preparation.
- Picking route storage.
- Collection progress updates.

Inventory editing is restricted when a product is
used by an open picking task.

See [Database Schema](database/DATABASE_SCHEMA.md)
for the relational model.

## 10. Authentication and Authorization

Spring Security provides authentication and access control.

The browser application uses JWT authentication through
an HttpOnly cookie named PICKER_ACCESS.

HTTP Basic remains available for explicit external
API-client requests.

Passwords are stored as BCrypt hashes.

JWT signing and verification use Spring Security
and Nimbus rather than a custom cryptographic protocol.

### Browser Security

- HttpOnly authentication cookie.
- SameSite Strict cookie policy.
- Secure cookies when using HTTPS.
- CSRF protection for state-changing requests.
- No JWT storage in localStorage.
- Token revocation on logout.

The current access token lifetime is 60 minutes.

The signing key and token revocation state are held
in application memory.

Restarting the backend therefore requires users
to authenticate again.

Persistent picking tasks and progress are not lost
when authentication sessions are invalidated.

### Access Control

| Operation | Manager | Picker |
|---|---|---|
| Warehouse management | Allowed | Restricted |
| Inventory management | Allowed | Restricted |
| User management | Allowed | Restricted |
| Task creation and assignment | Allowed | Restricted |
| View all tasks | Allowed | Restricted |
| Execute assigned picking tasks | Restricted | Allowed |
| Confirm route stops | Restricted | Allowed |

Picker operations are additionally restricted
by task ownership and task status.

Authorization is enforced by the backend independently
of frontend navigation.

## 11. Error Handling and Logging

Centralized exception handling converts application
exceptions into appropriate HTTP responses.

Domain exceptions are mapped to HTTP responses by the
global exception handler. Unexpected errors are reported
using Problem Details, without exposing internal
exception details to the client.

Request validation, missing resources and business
conflicts are reported through the API.

Spring Security handles authentication and
authorization failures.

Structured logging supports application diagnostics
and records important events, including successful
and failed authentication attempts.

Sensitive credentials and access tokens should
not be included in application logs.

## 12. Deployment Architecture

The production environment uses AWS EC2
to host the application.

| Component | Purpose |
|---|---|
| AWS EC2 | Application hosting |
| Ubuntu | Server operating system |
| Nginx | Reverse proxy and HTTPS termination |
| Let's Encrypt | TLS certificate |
| Spring Boot JAR | Backend and packaged frontend |
| systemd | Application process management |
| PostgreSQL | Persistent data storage |

External requests are received by Nginx over HTTPS
and forwarded to the Spring Boot application
running on port 8080.

The Maven fullstack profile packages the React
frontend together with the backend.

Database credentials and application configuration
are supplied separately from the source code.

See [Deployment Documentation](DEPLOYMENT.md)
for configuration and release instructions.

## 13. Testing and Evaluation

The architecture supports independent algorithm tests,
service tests, database integration tests and browser tests.

Performance is evaluated using HTTP requests against
a running backend.

Detailed results are maintained separately:

- [Automated Testing](testing/AUTOMATED_TESTING.md)
- [Frontend Testing](frontend/TESTING.md)
- [Performance Testing](testing/PERFORMANCE_TESTING.md)

## 14. Architectural Limitations

The application uses a single backend instance.

Distributed token revocation, independent microservices,
message brokers and distributed caching are outside
the current implementation scope.

Warehouse navigation assumes that the stored graph
remains valid during picking operations.

The system does not perform real-time obstacle
detection or physical employee tracking.

The prototype is designed for controlled warehouse
scenarios and academic evaluation.