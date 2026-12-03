# Frontend Assessment

## 1. Project Information

| Property | Value |
|---|---|
| Project | Warehouse Picker Route Optimization Platform |
| Application | PickerRoute |
| Criterion | Frontend |
| Application type | Single-page application |
| Framework | React |
| Language | TypeScript |
| Build tool | Vite |

The frontend provides a web interface for warehouse
managers and order pickers.

## 2. Requirements and Implementation

| Requirement | Implementation | Location |
|---|---|---|
| Modern frontend framework | React | frontend/package.json |
| Single-page application | Conditional page rendering | App.tsx |
| Component architecture | Separate pages and reusable components | src/pages, src/components |
| Technology justification | Description of selected technologies | Frontend README |
| Navigation | Hash-based URLs and role-specific navigation | App.tsx |
| Responsive navigation | Expandable mobile navigation menu | App.tsx, App.css |
| Form consistency | Warehouse-specific product loading and submission validation | PickingTasksPage.tsx |
| Route inputs | Product quantities, weights and fixed optimization coefficient | RoutePlannerPage.tsx |
| State management | React hooks | App.tsx and page components |
| Backend integration | REST API and shared HTTP client | src/api |
| Authentication | JWT cookie sessions and CSRF handling | auth.ts, client.ts, LoginPage.tsx |
| Error handling | Validation and API error messages | Page components and client.ts |
| Data visualization | Interactive warehouse graph | InteractiveWarehouseMap.tsx |
| Automated testing | Component, utility and API-client tests | src/test |
| End-to-end testing | Browser workflow verification | e2e |

All frontend source paths in this table are
relative to the frontend directory or its
source directory, as appropriate.

## 3. Architecture and Technology Selection

The frontend is organized into page components,
shared components, API modules, data types
and supporting utilities.

React hooks are used to manage application
and component state.

The frontend communicates with the backend
without reloading the entire application
when navigating between workspaces.

Technology justification, component architecture
and navigation are described in:

[Frontend Architecture](../../frontend/README.md)

## 4. Main User Scenarios

| Scenario | Main Components |
|---|---|
| User authentication | LoginPage |
| Manager overview | ManagerDashboard |
| Warehouse management | WarehousesPage |
| Warehouse layout configuration | WarehouseMapsPage, WarehouseLayoutGenerator |
| Product management | ProductsInventoryPage |
| CSV inventory import | InventoryCsvImport |
| Task creation and assignment | PickingTasksPage |
| Route comparison | RoutePlannerPage |
| User management | UsersPage |
| Assigned task execution | PickerWorkspace |
| Interactive navigation | InteractiveWarehouseMap |
| Completed task history | CompletedOrdersPage |

Detailed user workflows are available in
the [Frontend README](../../frontend/README.md).

## 5. Security and Error Handling

The frontend restores authenticated browser sessions
and displays navigation according to the user's role.

Protected operations are authorized by the backend.

The shared API client handles HTTP errors,
session expiration and CSRF token management.

Forms display validation errors and prevent
invalid data from being submitted.

Loading and saving states help prevent
unintended repeated operations.

## 6. Testing and Verification

The frontend is verified using Vitest,
React Testing Library and Playwright.

Verification date: December 3, 2026.

| Verification | Result |
|---|---|
| Frontend automated tests | 146 / 146 passed |
| Playwright browser tests | 5 / 5 passed |
| Production build | Successful |
| GitHub Actions | All checks passed |

Browser tests were executed against a temporary
PostgreSQL database in GitHub Actions.

Detailed coverage results and test execution
instructions are available in:

[Frontend Testing](TESTING.md)

Manual verification was performed in
Google Chrome and Microsoft Edge.

Formal usability testing with first-time users
is evaluated separately.

## 7. Running the Application

Local development instructions:

[Getting Started](../api/GETTING_STARTED.md)

Frontend-specific development and build commands:

[Frontend README](../../frontend/README.md)

## 8. Published Application

The application is hosted on AWS EC2
and is accessible through HTTPS.

Application URL:

https://56.228.138.90/

The published application may contain an earlier
revision until the current development version
is released.

Deployment details are available in
[Deployment Documentation](../DEPLOYMENT.md).

## 9. Source Code and Supporting Materials

- [Frontend Source](../../frontend/src/)
- [Frontend Tests](../../frontend/src/test/)
- [End-to-End Tests](../../frontend/e2e/)
- [Application Architecture](../ARCHITECTURE.md)
- [Frontend Testing](TESTING.md)
- [OpenAPI Specification](../api/openapi.yaml)
- [Project Repository](https://github.com/Vladkosheliuk/warehouse-picker-route-optimization)