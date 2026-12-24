# Automated Testing and Coverage

## 1. Overview

Automated testing is used to verify the business logic,
routing algorithms, security mechanisms and database
operations of the Warehouse Picker Route Optimization
Platform.

The testing approach combines unit tests, integration
tests, frontend component tests and end-to-end tests.

This document focuses on backend testing and code
coverage. Frontend and performance testing are described
in separate documents.

## 2. Testing Technologies

| Technology | Purpose |
|---|---|
| JUnit 5 | Unit and integration testing |
| Mockito | Isolation of service dependencies |
| Spring Boot Test | Application integration testing |
| MockMvc | REST API and security testing |
| Testcontainers | Isolated PostgreSQL test environment |
| JaCoCo | Backend code coverage measurement |
| GitHub Actions | Automated build and test verification |

## 3. Backend Test Organization

Backend tests are located in:

`backend/src/test/java/com/warehouse/picker/`

The test suite covers the following application areas:

| Area | Tested functionality |
|---|---|
| Algorithms | Shortest paths, route generation and weight-aware optimization |
| Warehouse management | Warehouse operations and graph validation |
| Inventory | Product creation, editing, stock validation and CSV import |
| Picking tasks | Assignment, collection, completion and cancellation |
| Route sessions | Route persistence, restoration and collection progress |
| Authentication | JWT, HTTP Basic and session invalidation |
| Authorization | Role restrictions and access to assigned tasks |
| Validation | Invalid requests, conflicting records and missing entities |
| Database integration | PostgreSQL, Flyway and transaction handling |

## 4. Unit Testing

Unit tests verify individual algorithms and service
operations independently of external infrastructure.

Mockito is used where repository or service dependencies
need to be isolated.

### Route Optimization

Algorithm tests verify:

- Shortest-path calculations.
- Directed and bidirectional warehouse connections.
- Handling of unreachable locations.
- Picking sequence generation.
- S-shape traversal.
- Accumulated carried weight.
- Walking distance and load-distance calculations.
- Selection of lighter products under equal travel conditions.

RouteRecommendationTest verifies:

- S-shape selection when both route metrics are equal.
- Optimized route selection when walking distance decreases.
- Optimized route selection when load-distance decreases.
- Rejection of routes that increase walking distance.
- Rejection of routes that increase load-distance.
- Selection of a feasible route when the baseline is unavailable.
- Baseline selection when the optimized route is unavailable.

### Business Logic

Service tests verify warehouse management, inventory
validation, picking task lifecycle and access restrictions.

Invalid operations are tested alongside successful
operations to verify that business rules are enforced.

## 5. Integration Testing

Integration tests verify interactions between REST
controllers, security filters, services, repositories
and the PostgreSQL database.

Testcontainers provides an isolated PostgreSQL environment.
Flyway applies the application migrations before database
integration tests are executed.

The integration tests do not require access to the
production database.

The tests cover:

- Application startup and database connectivity.
- Authentication and authorization.
- Warehouse and inventory operations.
- Product editing and validation.
- Protection of products used in active picking tasks.
- Picking task creation and assignment.
- Route storage and picking progress.
- Invalid requests and conflicting application states.
- OpenAPI generation.

Transactional tests use rollback where appropriate to
prevent test data from affecting subsequent scenarios.

## 6. Verified Backend Test Results

Verification date: December 24, 2026.

| Metric | Result |
|---|---:|
| Total tests | 204 |
| Passed | 204 |
| Failures | 0 |
| Errors | 0 |
| Skipped | 0 |

All backend tests completed successfully in the
recorded local test execution.

The Maven clean verify command completed with
BUILD SUCCESS, including JaCoCo coverage verification.

All configured coverage thresholds were satisfied.

## 7. Code Coverage

JaCoCo measures backend instruction and branch coverage.

The Maven configuration defines minimum coverage
thresholds of 80% for instructions and branches.

### Overall Coverage

| Metric | Required | Measured |
|---|---:|---:|
| Instruction coverage | 80% | 91.03% |
| Branch coverage | 80% | 80.12% |

Both measured values exceed the configured thresholds.

### Coverage by Package

| Package | Instructions | Branches |
|---|---:|---:|
| service | 93.78% | 82.93% |
| controller | 53.42% | 50% |
| algorithm | 94.38% | 81.21% |
| dto | 72.19% | N/A |
| config | 93.87% | 70% |
| entity | 90.07% | N/A |
| mapper | 56.03% | 25% |
| security | 98.07% | 82% |
| exception | 100% | 90% |
| repository | N/A | N/A |
| application root package | 37.50% | N/A |
| **Overall** | **91.03%** | **80.12%** |

The highest coverage is concentrated in the routing
algorithms, business services, exception handling
and security components.

Controller and mapper coverage is lower and represents
an area for further improvement.

The repository package has no measurable executable
instructions because it contains repository interfaces.

The configured coverage thresholds apply to
the backend as a whole, not to individual packages.

Coverage indicates which instructions and branches were
executed during testing. It does not independently prove
the absence of defects.

## 8. Running Backend Tests

### Prerequisites

- Java Development Kit 21.
- Docker running locally.
- Maven Wrapper included in the repository.

From the repository root on Windows:

```powershell
cd backend
.\mvnw.cmd clean verify
```

On Linux:

```bash
cd backend
./mvnw clean verify
```

The Maven verify phase runs the automated test suite,
generates the JaCoCo report and evaluates the configured
coverage thresholds.

### Test Reports

JUnit reports:

`backend/target/surefire-reports/`

JaCoCo HTML report:

`backend/target/site/jacoco/index.html`

JaCoCo XML report:

`backend/target/site/jacoco/jacoco.xml`

On Windows, the HTML report can be opened using:

```powershell
Invoke-Item .\target\site\jacoco\index.html
```

Generated reports are build artifacts and can be
reproduced from the application source.

## 9. Fullstack Build

The fullstack Maven profile builds the frontend and
packages it together with the Spring Boot backend.

From the backend directory:

```powershell
.\mvnw.cmd -Pfullstack clean verify
```

The resulting executable application is located in
the backend target directory.

Application configuration and database credentials
must be supplied separately.

See [Deployment Documentation](../DEPLOYMENT.md)
for further instructions.

## 10. Continuous Integration

GitHub Actions provides automated verification of
repository changes.

| Workflow | Responsibility |
|---|---|
| backend-tests.yml | Backend tests and JaCoCo verification |
| frontend-ci.yml | Frontend tests and production build |
| playwright-e2e.yml | Browser-based integration tests |

The backend workflow uses Java 21 and an isolated
database environment for integration testing.

The CI workflows are available in:

`.github/workflows/`

Published workflow executions can be reviewed in
[GitHub Actions](https://github.com/Vladkosheliuk/warehouse-picker-route-optimization/actions).

The results recorded in this document refer to local
verification of the development version. Published CI
results may refer to an earlier application revision.

## 11. Test Isolation and Limitations

Integration tests use dedicated test infrastructure.

Production credentials and data must not be used in
automated test environments.

The main limitations of the current testing approach are:

- Automated tests cannot cover every possible warehouse
  layout and order configuration.
- Some presentation and mapping components have lower
  code coverage.
- Performance measurements are conducted separately
  against a running application.
- Manual verification is still required for selected
  browser interactions and usability scenarios.

## 12. Related Documentation

- [Frontend Testing](../frontend/TESTING.md)
- [Performance Testing](PERFORMANCE_TESTING.md)
- [Application Architecture](../ARCHITECTURE.md)
- [Database Schema](../database/DATABASE_SCHEMA.md)
- [API Reference](../api/API_REFERENCE.md)