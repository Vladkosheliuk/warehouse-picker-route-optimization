# Database Setup

## 1. Overview

The application uses PostgreSQL as its relational database.

The development and deployed application use PostgreSQL hosted on Supabase.

A local PostgreSQL database can also be started using Docker Compose.

Flyway manages the database structure through versioned SQL migrations.

## 2. Prerequisites

- Java 21.
- PostgreSQL database or Supabase project.
- Docker for local database deployment and integration testing.
- PostgreSQL administration tool or SQL Editor.

## 3. Supabase Configuration

Open the Supabase project dashboard and select the Connect section.

Use the Session Pooler connection settings when configuring the backend.

Example JDBC URL:

```text
jdbc:postgresql://<pooler-host>:5432/postgres?sslmode=require
```

The database hostname and project reference must be replaced with the values provided by Supabase.

### Backend Configuration

Configure the following environment variables in the IntelliJ IDEA Run/Debug Configuration or the environment of the Java process.

| Variable | Description |
|---|---|
| DB_URL | PostgreSQL JDBC connection URL |
| DB_USERNAME | Application database username |
| DB_PASSWORD | Application database password |
| FLYWAY_USERNAME | Database migration username |
| FLYWAY_PASSWORD | Database migration password |

The restricted application database account is named warehouse_app.

When using the Supabase session pooler, its username includes the project reference.

```text
warehouse_app.<project-reference>
```

Database credentials must not be committed to the repository.

### Containerized Application

Docker Compose can connect the application containers
to the existing Supabase database.

The configuration and startup instructions are available
in the [Containerization Guide](../CONTAINERIZATION.md).

## 4. Local PostgreSQL with Docker

The repository includes a Docker Compose configuration for local PostgreSQL deployment.

From the repository root, create a `.env` file if it does
not already exist and configure the following variables:

```dotenv
POSTGRES_DB=warehouse_picker
POSTGRES_USER=warehouse_owner
POSTGRES_PASSWORD=replace_with_your_local_password
```

Start PostgreSQL:

```powershell
docker compose -f compose.database.yaml up -d
```

Check the container status:

```powershell
docker compose -f compose.database.yaml ps
```

Default connection settings:

| Parameter | Value |
|---|---|
| Host | localhost |
| Port | 5432 by default (configurable via POSTGRES_PORT) |
| Database | warehouse_picker |
| Initial database owner | warehouse_owner |

Example local JDBC URL:

```text
jdbc:postgresql://localhost:5432/warehouse_picker
```
If POSTGRES_PORT is changed, use the configured port
when connecting from the host machine.
The internal PostgreSQL container port remains 5432.

The database owner is used for initial schema creation and security configuration.

Normal application operations should use the restricted database account.

### Configure the Backend Connection

Docker Compose uses the root .env file to configure
the PostgreSQL container.

These variables are not automatically transferred
to the Spring Boot application.

For the initial local setup, configure the following
variables in the PowerShell terminal:

```powershell
$db = Get-Credential -UserName "warehouse_owner" -Message "Local database credentials"

$env:DB_URL = "jdbc:postgresql://localhost:5432/warehouse_picker"
$env:DB_USERNAME = $db.UserName
$env:DB_PASSWORD = $db.GetNetworkCredential().Password
$env:FLYWAY_USERNAME = $env:DB_USERNAME
$env:FLYWAY_PASSWORD = $env:DB_PASSWORD
```

Use the same database password as in the local .env file.

These settings apply only to the current terminal session.

For the first application startup, the database owner
can be used to initialize the schema.

After configuring database roles and permissions,
use the restricted warehouse_app account for normal
application operations.

The backend can also be configured through the
IntelliJ IDEA Run/Debug Configuration.

For local PostgreSQL installations, administrative
role references in the security scripts must match
the actual database owner.

## 5. Flyway Migrations

Flyway creates and validates the database schema during
backend startup when migrations are enabled.

Migrations are disabled in the main application Compose configuration because it connects to an existing initialized database. To start both application containers with a fresh local database and automatic migrations, follow the [Docker Quick Start](../../README.md#docker-quick-start).

The migration files are located in:

[backend/src/main/resources/db/migration/](../../backend/src/main/resources/db/migration/)

| Version | Database Objects |
|---|---|
| V1 | Warehouses, nodes and edges |
| V2 | Products and product locations |
| V3 | Application users |
| V4 | Picking tasks and task items |
| V5 | Picking routes and route stops |

Flyway requires credentials with sufficient permissions to manage database objects.

Hibernate validates the existing database schema instead of automatically creating or updating tables.

### Verify Applied Migrations

Execute the following query:

```sql
SELECT version, description, success
FROM public.flyway_schema_history
ORDER BY installed_rank;
```

The five application migrations should be present with success set to true.

Previously applied migration files should not be modified.

## 6. Database Roles and Permissions

The database separates administrative access from normal application access.

| Role | Responsibility |
|---|---|
| postgres or database owner | Schema administration |
| app_read | Restricted read-only access |
| app_write | Application data modification |
| warehouse_app | Dedicated backend login |

Security scripts are available in:

[database/security/](../../database/security/)

### Initial Database Configuration

For a new database:

1. Configure the database owner credentials.
2. Start the backend to apply Flyway migrations.
3. Stop the backend after schema initialization.
4. Execute the role and permission configuration scripts.
5. Assign a secure password to warehouse_app.
6. Verify database permissions.
7. Configure the backend to use the restricted application account and separate Flyway credentials.
8. Start the backend again.

Execute the security scripts using an account with sufficient administrative privileges.

| Script | Purpose |
|---|---|
| [01_create_roles.sql](../../database/security/01_create_roles.sql) | Create database access roles |
| [02_grant_permissions.sql](../../database/security/02_grant_permissions.sql) | Configure access permissions |
| [04_create_application_user.sql](../../database/security/04_create_application_user.sql) | Create the application login |
| [03_verify_permissions.sql](../../database/security/03_verify_permissions.sql) | Verify access restrictions |

Assign the application account password securely through PostgreSQL administration tools.

When using psql:

```text
\password warehouse_app
```

Do not include real database passwords in SQL scripts or repository files.

Existing configured databases do not require repeated role creation.

## 7. Initial Application Manager

The application does not provide public account registration.

An initial manager can be created during application startup using the following configuration:

| Variable | Purpose |
|---|---|
| INITIAL_MANAGER_USERNAME | Initial manager login |
| INITIAL_MANAGER_PASSWORD | Initial manager password |
| INITIAL_MANAGER_FULL_NAME | Initial manager display name |

All three values must be supplied to enable initial manager creation.

The initial manager is created only when no manager account already exists.

Existing user passwords are not automatically replaced during startup.

Additional user accounts can be created through the manager workspace.

## 8. Demonstration Data

A demonstration dataset is available in:

[01_seed_test_data.sql](../../database/seed/01_seed_test_data.sql)

The dataset contains 80 records across the application tables.

It includes a warehouse graph, products, inventory positions, user accounts, picking tasks and example picking routes.

The example routes are predefined demonstration records rather than measured results from the final routing algorithm.

Import the dataset only into a suitable empty test database.

The seed dataset includes application user accounts.

If the seed creates a manager first, automatic initial manager creation is skipped.

Choose either initial manager configuration or the appropriate demonstration account setup according to the test environment.

## 9. Database Verification

### SQL Verification

The following scripts are available for database testing:

| Script | Purpose |
|---|---|
| [Constraint Tests](../../database/tests/01_test_constraints.sql) | Validate database constraints |
| [Transaction Tests](../../database/tests/02_test_transactions.sql) | Verify transaction rollback |
| [Permission Tests](../../database/security/03_verify_permissions.sql) | Verify database access restrictions |

Run these scripts against a dedicated development or test database.

### Application Verification

Start the backend using the instructions in:

[Getting Started](../api/GETTING_STARTED.md)

Check application health:

```powershell
Invoke-RestMethod -Uri "http://localhost:8080/actuator/health"
```

The expected application health status is UP.

Automated integration tests use a separate PostgreSQL test environment through Testcontainers.

## 10. Production Configuration

The deployed application runs on AWS EC2 and connects to Supabase PostgreSQL.

Database configuration is supplied externally through the systemd environment file.

The production setup and release process are described in:

[Deployment Documentation](../DEPLOYMENT.md)

## 11. Related Documentation

- [Database Schema](DATABASE_SCHEMA.md)
- [Data Dictionary](DATA_DICTIONARY.md)
- [Entity Relationship Diagram](database_schema.png)
- [Automated Testing](../testing/AUTOMATED_TESTING.md)
- [Project Overview](../../README.md)
