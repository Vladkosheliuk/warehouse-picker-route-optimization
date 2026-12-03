# Frontend Testing

## 1. Overview

Frontend testing verifies the behavior of the React
application, including user interactions, form validation,
API communication and role-specific workflows.

The testing approach combines component tests,
utility tests, API-client tests, end-to-end tests
and manual browser verification.

## 2. Testing Technologies

| Technology | Purpose |
|---|---|
| Vitest | Automated frontend testing |
| React Testing Library | Component and interaction testing |
| jsdom | Browser-like test environment |
| V8 Coverage | Source code coverage measurement |
| Playwright | End-to-end browser testing |
| TypeScript | Static type checking |
| Vite | Production build verification |

## 3. Test Organization

Frontend automated tests are located in:

`frontend/src/test/`

End-to-end tests are located in:

`frontend/e2e/`

Component tests use mocked API responses where necessary
to verify frontend behavior independently of the backend.

End-to-end tests verify selected workflows through a
running application.

## 4. Automated Test Results

Verification date: December 3, 2026.

| Test File | Tests |
|---|---:|
| routeKpi.test.ts | 5 |
| jwtAuth.test.ts | 7 |
| clientCsrf.test.ts | 5 |
| inventoryCsv.test.ts | 8 |
| generateWarehouseLayout.test.ts | 12 |
| InteractiveWarehouseMap.test.tsx | 3 |
| PickerWorkspaceRecovery.test.tsx | 3 |
| LoginPage.test.tsx | 12 |
| PickerDashboard.test.tsx | 7 |
| ManagerDashboard.test.tsx | 12 |
| ProductsInventoryPage.test.tsx | 13 |
| WarehousesPage.test.tsx | 27 |
| WarehouseMapsPage.test.tsx | 32 |
| **Total** | **146** |

| Metric | Result |
|---|---:|
| Test files passed | 13 / 13 |
| Tests passed | 146 / 146 |
| Failed tests | 0 |

## 5. Tested Functionality

### Authentication and Security

Authentication tests verify:

- Login using JSON credentials.
- Restoration of browser sessions.
- HttpOnly JWT cookie authentication workflow.
- CSRF token retrieval and refresh.
- A single retry after an explicit CSRF rejection.
- Handling of unauthorized responses.
- Logout and session cleanup.
- Explicit HTTP Basic API-client compatibility.

### Warehouse Management

Warehouse tests verify:

- Loading warehouse information.
- Creating and editing warehouses.
- Input validation.
- Warehouse deletion.
- Graph loading and interaction.
- Warehouse layout generation.
- Map validation and error handling.

### Product and Inventory Management

Inventory tests verify:

- Loading and filtering products.
- Creating inventory positions.
- Editing product information and storage positions.
- Cancelling product edits.
- Prevention of duplicate storage positions.
- Handling conflicts with active picking tasks.
- CSV parsing, validation and import preview.
- Refreshing inventory after successful operations.

### Picking Workflows

Picker component tests verify the display of assigned
tasks and restoration of saved route progress.

Manager dashboard tests verify navigation and
role-specific application views.

### Utility Functions

Utility tests cover warehouse layout generation,
CSV parsing and route KPI calculations.

## 6. Frontend Code Coverage

Frontend coverage is measured using the V8 coverage
provider for Vitest.

The full-source coverage command includes TypeScript
and TSX files under the frontend src directory.

Test files and TypeScript declaration files are excluded.

### Verified Coverage Results

| Metric | Coverage |
|---|---:|
| Statements | 52.81% |
| Branches | 47.60% |
| Functions | 47.53% |
| Lines | 54.05% |

These values include source files that are not directly
executed by the component and utility tests.

### Selected Module Coverage

| Module | Statements | Branches | Lines |
|---|---:|---:|---:|
| client.ts | 91.13% | 86.36% | 91.13% |
| auth.ts | 81.25% | 37.50% | 81.25% |
| LoginPage.tsx | 97.36% | 89.65% | 100% |
| ManagerDashboard.tsx | 92.50% | 78.78% | 92.10% |
| PickerDashboard.tsx | 93.33% | 83.33% | 98.48% |
| PickerWorkspace.tsx | 59.91% | 62.44% | 60.45% |
| ProductsInventoryPage.tsx | 87.11% | 79.85% | 87.30% |
| WarehousesPage.tsx | 97.08% | 88.23% | 99.23% |
| WarehouseMapsPage.tsx | 88.18% | 84.58% | 89.71% |
| routeKpi.ts | 100% | 100% | 100% |

Several application pages and API modules are not
directly covered by the Vitest suite.

These include the route planner, picking task management,
completed orders and user management pages.

Selected workflows involving these pages are verified
through end-to-end tests and manual testing.

Playwright and manual test results are not included
in the V8 coverage percentages.

## 7. End-to-End Testing

Playwright is used to verify application behavior
in a real browser environment.

The current automated scenarios are:

| Scenario | Test file |
|---|---|
| Picker JWT session survives reload and is revoked on logout | jwt-auth.spec.ts |
| Manager can access tasks and calculate a route | warehouse-workflows.spec.ts |
| Picker can access assigned tasks without manager controls | warehouse-workflows.spec.ts |
| Warehouse change clears previous products and prevents premature submission | warehouse-workflows.spec.ts |
| Picker can complete an assigned picking order | warehouse-workflows.spec.ts |

The warehouse switching test uses a delayed API
response to verify that outdated products are cleared
and order submission is disabled during loading.

The order completion test verifies the picking workflow
from task selection to completion and order history.

The completion scenario requires an isolated test
database and is enabled through the
E2E_ALLOW_TASK_COMPLETION environment variable.

### Verified Results

Verification date: December 3, 2026.

| Metric | Result |
|---|---|
| Browser | Chromium |
| Total tests | 5 |
| Passed | 5 |
| Failed | 0 |
| Skipped | 0 |
| Execution time | 5.8 seconds |

All five browser tests passed in GitHub Actions
against a temporary PostgreSQL 17 database.

The test report is available in the
[GitHub Actions workflow](https://github.com/Vladkosheliuk/warehouse-picker-route-optimization/actions/runs/47066632893).

## 8. Manual Browser Verification

The application was manually verified using Google Chrome
and Microsoft Edge.

The checked workflows included:

- Authentication and role-specific navigation.
- Product creation and editing.
- Protection of products used in active tasks.
- Picking task creation and assignment.
- Route comparison and KPI visualization.
- Interactive picking route navigation.
- Collection progress restoration after page reload.
- Task completion.
- Data persistence after backend restart.
- Creation and authentication of picker accounts.
- Direct access to pages using hash-based URLs.
- Browser Back and Forward navigation.
- Page restoration after browser reload.
- Responsive navigation on narrow screens.
- Warehouse switching under a slow network connection.
- Display of product weights and total order weight.
- Route recommendation when both metrics are equal.
- Route recommendation when optimization improves the metrics.

Manual functional verification does not replace
automated testing or formal usability evaluation.

## 9. Running Frontend Tests

### Install Dependencies

From the repository root:

```powershell
cd frontend
npm ci
```

### Run Automated Tests

```powershell
npm run test
```

### Generate Code Coverage

```powershell
npm run test -- --coverage --coverage.include="src/**/*.{ts,tsx}" --coverage.exclude="src/test/**" --coverage.exclude="**/*.d.ts"
```

The V8 coverage provider must be installed with a
version compatible with the project's Vitest version.

The generated coverage report is located in:

`frontend/coverage/`

### Run End-to-End Tests

The backend, database and frontend must be configured
for the Playwright test environment.

Install the Chromium browser required by Playwright:

```powershell
npx playwright install chromium
```

Configure the following environment variables
using existing test accounts:

| Variable | Description |
|---|---|
| E2E_MANAGER_USERNAME | Test manager username |
| E2E_MANAGER_PASSWORD | Test manager password |
| E2E_PICKER_USERNAME | Test picker username |
| E2E_PICKER_PASSWORD | Test picker password |
| E2E_ALLOW_TASK_COMPLETION | Enables order completion testing in an isolated test database when set to true |

The test database must contain a warehouse,
product inventory and a suitable picking task.

The backend must be running on port 8080.

Playwright starts or reuses the frontend
development server on port 5173.

```powershell
npm run test:e2e
```

The task completion scenario is skipped by default
during local execution.

GitHub Actions enables this scenario against a
temporary PostgreSQL database.

To list available browser tests without executing them:

```powershell
npx playwright test --list
```

To open the HTML report:

```powershell
npx playwright show-report
```

Dedicated test accounts and suitable test data are
required. Production accounts should not be used.

## 10. Production Build

The frontend production build includes TypeScript
compilation and Vite bundling.

```powershell
npm run build
```

The output is generated in:

`frontend/dist/`

The production build was successfully verified on
December 3, 2026.

## 11. Continuous Integration

Frontend tests and production build verification
are configured in:

`.github/workflows/frontend-ci.yml`

Browser-based tests are configured in:

`.github/workflows/playwright-e2e.yml`

The workflow configurations support reproducible
verification of the frontend source code.

## 12. Limitations

The current frontend test suite focuses on the main
application workflows and frequently used components.

Additional tests could improve direct coverage of
the application shell, route planner, user management,
picking task forms and API request wrappers.

Formal usability testing with first-time users
is evaluated separately from automated tests.

## 13. Related Documentation

- [Frontend Architecture](../../frontend/README.md)
- [Front-End Assessment](FRONTEND_CRITERION.md)
- [Automated Testing](../testing/AUTOMATED_TESTING.md)
- [Performance Testing](../testing/PERFORMANCE_TESTING.md)
- [API Reference](../api/API_REFERENCE.md)