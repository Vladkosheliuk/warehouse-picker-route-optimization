# Warehouse Picker Route Optimization Platform

PickerRoute is a full-stack warehouse management and
order-picking application developed as a Bachelor's project.

**Live application:** [PickerRoute](https://56.228.138.90/)

## Project Overview

The platform supports warehouse managers and pickers
in organizing and performing order-picking tasks.

A warehouse is represented as a weighted graph containing
entrances, exits, intersections, storage locations and
connections between them.

Managers can configure warehouse layouts, manage inventory,
create user accounts and assign picking tasks.

Pickers can follow calculated routes, confirm collected
products and track their progress through an interactive
warehouse map.

The system compares a load-aware routing algorithm with
the S-shape picking strategy to evaluate walking distance
and accumulated load-distance.

## Problem Statement

Order picking is an important process in warehouse logistics.
Inefficient collection routes can increase walking distance,
physical effort and order-processing time.

Traditional picking strategies follow predefined movement
patterns and may not consider the weight and location of
individual products.

This project investigates how graph-based route planning
and product weight information can support more efficient
warehouse picking operations.

## Project Objectives

- Represent warehouse layouts as navigable graphs.
- Manage products, storage locations and inventory quantities.
- Create and assign picking tasks to warehouse employees.
- Calculate and store picking routes.
- Consider product weight during route optimization.
- Compare the load-aware optimization algorithm with the S-shape baseline.
- Provide interactive route visualization and progress tracking.
- Ensure secure access and persistent application data.
- Evaluate the implemented solution through reproducible tests.

## Main Features

### Manager

- Warehouse creation and layout management.
- Product and inventory management.
- Manual product editing and CSV import.
- User account management.
- Picking task creation and assignment.
- Route comparison and KPI evaluation.
- Monitoring of picking task progress.

### Picker

- Access to assigned picking tasks.
- Interactive warehouse route visualization.
- Step-by-step product collection.
- Confirmation of collected quantities.
- Restoration of saved routes and picking progress.
- Task completion and order history.

## Route Optimization

The application uses Dijkstra's algorithm to calculate shortest paths within the warehouse graph.

The load-aware optimizer combines walking distance and accumulated carried weight when determining the picking sequence. It uses dynamic programming for tasks with up to 16 distinct picking locations and heuristic search for larger tasks.

When products are available at multiple storage positions, the inventory optimizer can evaluate alternative collection locations.

The S-shape strategy serves as the baseline for route comparison.

| Metric | Unit |
|---|---|
| Walking distance | m |
| Load-distance | kg·m |
| Route calculation time | ms |
| Picking stops | count |

The evaluation targets are a 10% reduction in walking distance and a 5% reduction in load-distance compared with the S-shape baseline.

The recommended route is selected based on both distance and load-distance. The evaluation targets are not guaranteed for every picking task.

See [Architecture Documentation](docs/ARCHITECTURE.md#6-route-optimization) for implementation details.

## Technology Stack

| Component | Technology |
|---|---|
| Backend | Java 21, Spring Boot |
| Frontend | React, TypeScript, Vite |
| Database | PostgreSQL |
| Persistence | Spring Data JPA, Hibernate |
| Migrations | Flyway |
| Security | Spring Security, JWT, CSRF, HTTP Basic |
| API documentation | OpenAPI, Swagger UI |
| Backend testing | JUnit, Mockito, Testcontainers |
| Frontend testing | Vitest, React Testing Library |
| End-to-end testing | Playwright |
| Code coverage | JaCoCo |
| Continuous integration | GitHub Actions |
| Deployment | AWS EC2, Nginx |

## System Architecture

The application follows a layered architecture.

```mermaid
flowchart LR
    U[Manager / Picker] --> F[React Frontend]
    F --> S[Spring Security]
    S --> C[REST Controllers]
    C --> B[Business Services]
    B --> A[Routing Algorithms]
    B --> R[JPA Repositories]
    R --> D[(PostgreSQL)]
```

See the [Architecture Documentation](docs/ARCHITECTURE.md)
for further details.

## Getting Started

The application can run in development mode or as
a unified executable JAR.

Requirements:

- Java 21
- PostgreSQL
- Node.js 22 and npm for frontend development
- Docker for integration testing

Configure the database using the instructions in
[Database Setup](docs/database/DATABASE_SETUP.md).

For local development and API access, see
[Getting Started](docs/api/GETTING_STARTED.md).

For production configuration, see
[Deployment Documentation](docs/DEPLOYMENT.md).

## Documentation

### Application

| Document | Description |
|---|---|
| [Architecture](docs/ARCHITECTURE.md) | Backend structure, security and routing |
| [Frontend](frontend/README.md) | Frontend architecture and user workflows |
| [Deployment](docs/DEPLOYMENT.md) | Production configuration |

### REST API

| Document | Description |
|---|---|
| [Getting Started](docs/api/GETTING_STARTED.md) | Setup and first API request |
| [API Reference](docs/api/API_REFERENCE.md) | Endpoints and examples |
| [Integration Tutorial](docs/api/INTEGRATION_TUTORIAL.md) | Practical integration workflow |
| [OpenAPI](docs/api/openapi.yaml) | API specification |
| [Request Examples](docs/api/examples/) | JSON request examples |

### Database

| Document | Description |
|---|---|
| [Database Setup](docs/database/DATABASE_SETUP.md) | Database configuration |
| [Database Schema](docs/database/DATABASE_SCHEMA.md) | Relational model and integrity |
| [Data Dictionary](docs/database/DATA_DICTIONARY.md) | Table and column descriptions |
| [ER Diagram](docs/database/database_schema.png) | Database relationships |

### Testing and Evaluation

| Document | Description |
|---|---|
| [Automated Testing](docs/testing/AUTOMATED_TESTING.md) | Backend tests and coverage |
| [Frontend Testing](docs/frontend/TESTING.md) | Component and browser tests |
| [Performance Testing](docs/testing/PERFORMANCE_TESTING.md) | Response time and concurrent load |
| [Front-End Assessment](docs/frontend/FRONTEND_CRITERION.md) | University assessment criteria |
| [GitHub Actions](https://github.com/Vladkosheliuk/warehouse-picker-route-optimization/actions) | Automated build and test workflows |

## Current Limitations

- The routing heuristic does not guarantee a globally
  optimal route.
- The system is evaluated using controlled warehouse
  scenarios rather than a live industrial deployment.
- Route improvements depend on warehouse connectivity,
  product locations and order composition.

---

Bachelor's Project — 2026