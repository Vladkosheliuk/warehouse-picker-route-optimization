# Frontend Application

## 1. Overview

The PickerRoute frontend is a single-page application
developed with React and TypeScript.

It provides separate workspaces for warehouse managers
and order pickers, allowing users to manage warehouse
operations and follow calculated picking routes.

The frontend communicates with the Spring Boot backend
through REST API requests.

## 2. Technology Stack

| Technology | Purpose |
|---|---|
| React | Component-based user interface |
| TypeScript | Static typing and data models |
| Vite | Development server and production build |
| CSS | Application styling and responsive layouts |
| Fetch API | Communication with the backend |
| SVG | Interactive warehouse visualization |
| Vitest | Automated frontend testing |
| React Testing Library | Component testing |
| Playwright | End-to-end testing |

React was selected because its component-based approach
supports reusable interface elements and separation
of application functionality.

TypeScript helps maintain consistent data structures
between frontend components and API responses.

Vite provides a development environment with fast
feedback and production build support.

## 3. Application Structure

The frontend source code is organized by responsibility.

| Directory or File | Responsibility |
|---|---|
| src/api/ | REST API communication |
| src/components/ | Reusable interface components |
| src/pages/ | Application pages and workspaces |
| src/types/ | TypeScript data models |
| src/utils/ | Supporting functions and calculations |
| src/test/ | Automated frontend tests |
| src/App.tsx | Application state and navigation |
| e2e/ | Browser-based tests |

Page components implement individual application
features, while shared components are reused across
different workspaces.

API modules separate network communication from
presentation logic.

## 4. Component Architecture

The following structure describes the main frontend
components and their connections.

```text
App
 |
 +-- Authentication
 |   +-- LoginPage
 |
 +-- Manager Workspace
 |   +-- ManagerDashboard
 |   +-- WarehousesPage
 |   +-- WarehouseMapsPage
 |   +-- ProductsInventoryPage
 |   +-- PickingTasksPage
 |   +-- RoutePlannerPage
 |   +-- UsersPage
 |
 +-- Picker Workspace
 |   +-- PickerDashboard
 |   +-- PickerWorkspace
 |   +-- CompletedOrdersPage
 |
 +-- Shared Components and Utilities
     +-- InteractiveWarehouseMap
     +-- WarehouseLayoutGenerator
     +-- InventoryCsvImport
     +-- Confirmation dialogs
     +-- API client
```

The application shell manages authentication,
navigation and the active workspace.

Individual pages manage their own data loading,
forms and user interactions.

## 5. Application Navigation

Navigation uses hash-based URLs and React state.
Each main application page has its own URL,
allowing direct access, page reloads and navigation
using the browser's Back and Forward buttons.

The application remains a single-page application
and does not require separate HTML documents.

On screens up to 700 pixels wide, the sidebar
collapses into an expandable navigation menu.

Available navigation options depend on the
authenticated user's role.

### Manager Workspace

| Page | Functionality |
|---|---|
| Dashboard | Overview and access to management functions |
| Picking Tasks | Create, assign and monitor tasks |
| Route Planner | Calculate and compare picking routes |
| Warehouses | Create, edit and manage warehouses |
| Warehouse Maps | Generate and view warehouse layouts |
| Products & Inventory | Add, edit and import products |
| User Management | Manage user accounts |
| About Algorithms | Information about routing strategies |

### Picker Workspace

| Page | Functionality |
|---|---|
| Dashboard | Overview of assigned tasks |
| My Picking Tasks | Execute assigned picking tasks |
| Completed Orders | View completed tasks |
| About Algorithms | Information about routing strategies |

Frontend navigation restrictions improve usability,
while the backend independently enforces permissions.

## 6. State Management

Application state is managed using React hooks.

| State | Responsibility |
|---|---|
| Authentication | Current user and application role |
| Navigation | Selected page synchronized with the URL and mobile menu state |
| Forms | Input values and validation errors |
| API data | Warehouses, products, users and tasks |
| Request state | Loading, saving and error indicators |
| Picking state | Saved route and current collection progress |

The application uses local component state rather
than introducing a separate global state library.

Persistent business data is maintained by the backend.

After a page reload, authentication and picking
information can be restored from the server.

## 7. API Communication

REST API communication is handled through the
modules located in `src/api/`.

The shared API client manages request headers,
JSON serialization, response parsing and error handling.

The browser uses JWT authentication through an
HttpOnly cookie issued by the backend.

CSRF tokens are obtained for state-changing requests.

The JWT is not stored in localStorage.

Authentication failures are handled through the
application session management mechanism.

Detailed API documentation is available in the
[API Reference](../docs/api/API_REFERENCE.md).

## 8. User Workflows

### Warehouse Manager

1. Sign in to the application.
2. Select or create a warehouse.
3. Configure the warehouse layout.
4. Add or import product inventory.
5. Create or select a picker account.
6. Create and assign a picking task.
7. Compare available picking routes.
8. Monitor task execution and completion.

### Order Picker

1. Sign in to the application.
2. Open an assigned picking task.
3. Start the task and load its saved route.
4. Follow the displayed picking sequence.
5. Confirm the collection of each product.
6. Continue to the warehouse exit.
7. Complete the task.

## 9. Interactive Warehouse Map

The interactive map represents the warehouse
as a graph of nodes and connections.

It displays storage locations, walking paths,
entrances, exits and calculated picking routes.

The map supports:

- Zooming and navigation.
- Fullscreen visualization.
- Highlighting of picking locations.
- Display of the current route step.
- Visualization of collection progress.

The route itself is calculated by the backend.
The frontend is responsible for presenting
the received graph and picking sequence.

## 10. Route Comparison

The Route Planner displays the results of
the weight-aware optimizer and the S-shape baseline.

Before calculating a route, the interface displays:

- Products included in the selected order.
- Required product quantities.
- Weight per product unit.
- Total weight of each order item.
- Total order weight.
- Fixed load-weighting coefficient of 0.1.

Product weights are configured in Products & Inventory,
while required quantities are defined during task creation.
The interface provides links to both application pages.

Product and inventory changes that conflict with active
picking tasks are restricted by the backend.

The comparison includes:

- Total walking distance.
- Accumulated load-distance.
- Percentage difference between route metrics.
- Achievement of the defined KPI targets.
- Recommended picking sequence.

The optimized route is recommended when at least
one metric improves without worsening the other.

When both metrics are equal or the alternative route
worsens either metric, the S-shape route is recommended.

If the S-shape baseline is unavailable, a feasible
optimized route can still be recommended.

KPI calculations are separated into utility functions.

If a comparison result is unavailable, the interface
does not present an invalid percentage improvement.

## 11. Validation and Error Handling

Forms validate required values before submitting
requests to the backend.

The interface displays loading indicators,
validation messages and operation results.

Invalid quantities, missing fields and incorrect
storage locations are rejected.

When a manager changes the selected warehouse,
previously loaded products and draft order items
are cleared.

Product selection and order submission remain
disabled until the product list for the selected
warehouse has been loaded successfully.

Outdated API responses are ignored, and selected
products are validated against the current warehouse
before the order is submitted.

Confirmation dialogs are used for selected actions
that require user approval.

When a collection operation has an uncertain result,
the application restores the current state from
the backend before allowing further collection.

## 12. Running the Frontend

Install the project dependencies:

```powershell
npm ci
```

Start the development server:

```powershell
npm run dev
```

The development application is available at:

http://localhost:5173/

The Spring Boot backend must also be running.

Database configuration and complete startup instructions
are provided in [Getting Started](../docs/api/GETTING_STARTED.md).

## 13. Production Build

```powershell
npm run build
```

The production files are generated in `dist/`.

The frontend can also be packaged together with
the backend using the Maven fullstack profile.

See [Deployment Documentation](../docs/DEPLOYMENT.md).

## 14. Testing

The frontend is verified through component tests,
utility tests, API-client tests and browser-based tests.

Test commands, coverage results and manual verification
are documented in [Frontend Testing](../docs/frontend/TESTING.md).

## 15. Related Documentation

- [Project Overview](../README.md)
- [System Architecture](../docs/ARCHITECTURE.md)
- [Frontend Assessment](../docs/frontend/FRONTEND_CRITERION.md)
- [Frontend Testing](../docs/frontend/TESTING.md)
- [API Reference](../docs/api/API_REFERENCE.md)