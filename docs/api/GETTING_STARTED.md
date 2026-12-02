# Getting Started

## 1. Overview

This guide describes how to configure, build and run
the Warehouse Picker Route Optimization Platform.

It also explains how to authenticate and send the
first REST API requests.

## 2. Prerequisites

- Java Development Kit 21.
- Git.
- PostgreSQL database.
- Node.js and npm for separate frontend development.
- Docker for Testcontainers integration tests.

The Maven Wrapper is included in the repository.
A separate Maven installation is not required.

## 3. Obtain the Source Code

```powershell
git clone https://github.com/Vladkosheliuk/warehouse-picker-route-optimization.git

cd warehouse-picker-route-optimization
```

## 4. Database Configuration

The backend supports local and hosted PostgreSQL
databases.

The required connection settings are supplied through
application configuration and environment variables.

| Variable | Description |
|---|---|
| DB_URL | PostgreSQL JDBC connection URL |
| DB_USERNAME | Application database user |
| DB_PASSWORD | Application database password |
| FLYWAY_USERNAME | Database migration user |
| FLYWAY_PASSWORD | Database migration password |

Follow the [Database Setup](../database/DATABASE_SETUP.md)
guide before starting the application.

Flyway manages the database structure using versioned
migration scripts.

Database credentials must not be committed to
version control.

### Initial Manager

For a fresh database, the initial manager can be
configured using the following variables:

| Variable | Description |
|---|---|
| INITIAL_MANAGER_USERNAME | Manager username |
| INITIAL_MANAGER_PASSWORD | Manager password |
| INITIAL_MANAGER_FULL_NAME | Manager display name |

The password must satisfy the application's
password validation requirements.

The initial manager is created when the required
configuration is supplied and no manager account exists.

Existing user passwords are not reset during startup.

## 5. Running the Application

Two execution modes are supported.

### Development Mode

Start the backend from the repository root:

```powershell
cd backend
.\mvnw.cmd spring-boot:run
```

The backend can also be started through the
BackendApplication run configuration in IntelliJ IDEA.

In a separate terminal, start the frontend:

```powershell
cd frontend
npm ci
npm run dev
```

Local addresses:

| Service | Address |
|---|---|
| Backend | http://localhost:8080 |
| Frontend | http://localhost:5173 |

The Vite development server forwards API requests
to the backend.

### Unified Fullstack Build

From the backend directory:

```powershell
.\mvnw.cmd -Pfullstack clean verify
```

The fullstack profile builds the React frontend
and packages it into the Spring Boot application.

The executable JAR is generated at:

`backend/target/backend-0.0.1-SNAPSHOT.jar`

With the database configuration available, run:

```powershell
java -jar target\backend-0.0.1-SNAPSHOT.jar
```

Open the application:

http://localhost:8080/

A separate frontend development server is not
required in this mode.

## 6. Verify Backend Availability

```powershell
Invoke-RestMethod -Uri "http://localhost:8080/actuator/health"
```

Expected response:

```json
{
  "status": "UP"
}
```

## 7. HTTP Basic Authentication

HTTP Basic is supported for external API clients,
integration examples and testing.

The following command prompts for the password
without placing it directly in the command:

```powershell
curl.exe --user demo-manager http://localhost:8080/api/auth/me
```

Replace demo-manager with an existing username.

Example response:

```json
{
  "username": "demo-manager",
  "role": "MANAGER"
}
```

Retrieve warehouses:

```powershell
curl.exe --user demo-manager http://localhost:8080/api/warehouses
```

HTTP Basic requests do not require the browser
CSRF token when handled through the explicit
Basic authentication security chain.

HTTPS must be used outside local development.

## 8. Browser Authentication

The browser application uses JWT authentication
through an HttpOnly cookie.

The frontend does not store the JWT in localStorage.

The login workflow consists of:

1. Request a CSRF token.
2. Submit login credentials with the CSRF header.
3. Receive the authentication cookie.
4. Retrieve the current user.
5. Include an appropriate CSRF token in requests
   that modify application data.

### Request a CSRF Token

The following PowerShell example uses a web session
to retain cookies between requests.

```powershell
$baseUrl = "http://localhost:8080"

$csrf = Invoke-RestMethod `
    -Uri "$baseUrl/api/auth/csrf" `
    -SessionVariable browserSession
```

### Sign In

```powershell
$credentials = Get-Credential

$body = @{
    username = $credentials.UserName
    password = $credentials.GetNetworkCredential().Password
} | ConvertTo-Json

$headers = @{
    "X-Requested-With" = "XMLHttpRequest"
}

$headers[$csrf.headerName] = $csrf.token

Invoke-RestMethod `
    -Uri "$baseUrl/api/auth/login" `
    -Method Post `
    -WebSession $browserSession `
    -Headers $headers `
    -ContentType "application/json" `
    -Body $body

Remove-Variable body
```

A successful login returns HTTP 204.

The authentication cookie is retained by the
web session.

### Retrieve the Current User

```powershell
Invoke-RestMethod `
    -Uri "$baseUrl/api/auth/me" `
    -WebSession $browserSession
```

### Refresh CSRF Before a Mutation

Login clears the previous CSRF token.

Obtain the current token before sending requests
that modify application data.

```powershell
$csrf = Invoke-RestMethod `
    -Uri "$baseUrl/api/auth/csrf" `
    -WebSession $browserSession

$headers[$csrf.headerName] = $csrf.token

$headers["X-Session-User"] = `
    [Uri]::EscapeDataString($credentials.UserName)
```

The application frontend performs CSRF retrieval
automatically.

When the server explicitly rejects a request because
of CSRF validation, the frontend obtains a new token
and retries the request once.

### Sign Out

```powershell
Invoke-RestMethod `
    -Uri "$baseUrl/api/auth/logout" `
    -Method Post `
    -WebSession $browserSession `
    -Headers $headers
```

Logout revokes the access token and clears the
authentication cookie.

## 9. Swagger UI

Open the interactive API documentation:

http://localhost:8080/swagger-ui/index.html

Swagger UI can be used to explore endpoints,
request models, parameters and response codes.

For HTTP Basic testing, use the Authorize control
with an existing account.

Use a separate browser session if an active JWT
cookie would interfere with Basic authentication.

Browser cookie authentication is described in
Section 8.

## 10. Update the OpenAPI Specification

Start the current backend version before exporting
the specification.

From the backend directory:

```powershell
Invoke-WebRequest `
    -Uri "http://localhost:8080/v3/api-docs.yaml" `
    -OutFile ".\target\openapi-current.yaml"
```

Validate the generated specification:

```powershell
npx --yes @redocly/cli@2.86.0 lint .\target\openapi-current.yaml
```

After successful validation, update the repository copy:

```powershell
Copy-Item `
    .\target\openapi-current.yaml `
    ..\docs\api\openapi.yaml `
    -Force
```

The specification should be regenerated when controllers,
request models or API annotations are changed.

## 11. Troubleshooting

| Problem | Possible solution |
|---|---|
| Backend does not start | Verify database settings and Java version |
| Database connection fails | Check credentials, host and network access |
| HTTP 401 | Verify credentials or sign in again |
| HTTP 403 | Check the required role and CSRF token |
| HTTP 404 | Verify the resource identifier |
| HTTP 409 | Check task state, inventory and related records |
| Frontend cannot reach the API | Check the backend and Vite proxy |
| Session lost after backend restart | Sign in again |

## 12. Related Documentation

- [API Reference](API_REFERENCE.md)
- [Integration Tutorial](INTEGRATION_TUTORIAL.md)
- [Database Setup](../database/DATABASE_SETUP.md)
- [Automated Testing](../testing/AUTOMATED_TESTING.md)
- [Frontend Documentation](../../frontend/README.md)
- [Production Deployment](../DEPLOYMENT.md)