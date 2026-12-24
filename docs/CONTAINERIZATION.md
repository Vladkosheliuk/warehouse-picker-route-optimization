# Containerization

## 1. Overview

The Warehouse Picker Route Optimization Platform can run
using Docker Compose.

The containerized environment consists of two application
services:

- Spring Boot backend.
- React frontend served by Nginx.

In the main Compose configuration, PostgreSQL is hosted externally on Supabase. An alternative local configuration (`compose.local.yaml`) runs PostgreSQL in a container using `compose.database.yaml`.

The containerized environment is independent of the existing
AWS EC2 deployment. Both environments can connect to the
same configured PostgreSQL database.

## 2. Container Architecture

```text
                    Browser
                       |
                HTTPS :8443
                       |
    +--------------------------------------+
    |           Docker Compose             |
    |                                      |
    |    +----------------------------+    |
    |    | Frontend (React / Nginx)   |    |
    |    +----------------------------+    |
    |                  |                   |
    |             HTTP :8080               |
    |                  |                   |
    |    +----------------------------+    |
    |    | Backend (Spring Boot)      |    |
    |    +----------------------------+    |
    |                                      |
    |         application-network          |
    +--------------------------------------+
                       |
                   JDBC / SSL
                       |
              Supabase PostgreSQL
```
Nginx serves the compiled React application and forwards
API requests to the backend over the internal Docker network.

The frontend HTTPS port is bound to the local host.
The backend port is not published externally.

TLS certificates are mounted into the frontend container
through a read-only bind mount.

PostgreSQL is hosted on Supabase outside the container
environment. Application data persists independently
of the container lifecycle.

## 3. Project Configuration

| File | Purpose |
|---|---|
| `backend/Dockerfile` | Backend image build |
| `backend/.dockerignore` | Backend build context exclusions |
| `frontend/Dockerfile` | Frontend image build |
| `frontend/.dockerignore` | Frontend build context exclusions |
| `frontend/nginx.conf` | Static files, HTTPS and API proxy |
| `docker-compose.yml` | Application service configuration |
| `.env.example` | Environment configuration template |
| `.env.container` | Local environment configuration |
| `docker/tls/` | Local TLS certificate and private key |
| `compose.database.yaml` | Standalone PostgreSQL with named data volume |
| `compose.local.yaml` | Local database overlay for the full application |

The environment file containing credentials and the local
TLS directory are excluded from version control.

## 4. Docker Images

### Backend

The backend uses a multi-stage Docker build.

The build stage uses `eclipse-temurin:21-jdk-jammy`
to compile the application and package the executable JAR. The runtime stage copies the single packaged `target/*.jar` as `app.jar`, so changing the Maven version does not require changing the Dockerfile.

The runtime stage uses `eclipse-temurin:21-jre-jammy`.
It contains the Java runtime, application JAR and curl
for health checks.

Maven and the Java compiler are not required in the
runtime image.

The application runs as a dedicated non-root user
with UID and GID 10001.

### Frontend

The frontend uses `node:22-bookworm-slim` to install
dependencies and build the React application.

The runtime stage uses
`nginxinc/nginx-unprivileged:1.28-alpine`.

Only the compiled frontend files and Nginx configuration
are copied into the runtime image.

Node.js, npm and the frontend development dependencies
are not required at runtime.

Nginx runs as a non-root user with UID and GID 101.

### Base Image Selection

| Base image | Reason for selection |
|---|---|
| eclipse-temurin:21-jdk-jammy | Provides the Java 21 development environment required for Maven builds. |
| eclipse-temurin:21-jre-jammy | Provides the required Java runtime without the Java compiler, reducing image size. |
| node:22-bookworm-slim | Provides Node.js 22 for frontend compilation while keeping the build environment compact. |
| nginxinc/nginx-unprivileged:1.28-alpine | Provides a lightweight web server with non-root execution and reverse proxy support. |

The selected images match the application technology
requirements and separate build dependencies from
runtime dependencies.

### Build Optimization

- Multi-stage builds separate compilation from execution.
- Dependency files are copied before application sources.
- Maven dependencies are cached using BuildKit.
- npm packages are cached using BuildKit.
- npm ci installs dependencies using package-lock.json.
- Dockerignore files exclude unnecessary build files.
- Runtime images exclude development toolchains.
- Base images use explicit version tags instead of latest.

## 5. Container Configuration

| Property | Backend | Frontend |
|---|---|---|
| Image | warehouse-picker-backend:1.0 | warehouse-picker-frontend:1.0 |
| Internal ports | 8080 | 8080, 8443 |
| Published port | None | 127.0.0.1:8443 |
| Memory limit | 1 GiB | 128 MiB |
| CPU limit | 2 | 0.5 |
| Restart policy | unless-stopped | unless-stopped |
| User ID | 10001 | 101 |
| Stop grace period | 30s | 10s |
| Network | application-network | application-network |

The frontend starts after the backend health check succeeds.

The backend health check uses `/actuator/health`.
The frontend health check uses the internal `/health` endpoint.

Spring Boot is configured for graceful shutdown.

The frontend mounts the local TLS certificate directory
as a read-only volume.

The backend and frontend are stateless and do not store uploaded files. A PostgreSQL data volume is not required in the main configuration because database storage is managed externally by Supabase. The local stack uses the `postgres_data` named volume for PostgreSQL and starts the backend only after PostgreSQL passes its health check. Container logs use the Docker `local` driver with rotation (10 MB per file, up to 3 files per container).

## 6. Environment Configuration

Database credentials are supplied through environment variables.

| Variable | Description |
|---|---|
| DB_URL | PostgreSQL JDBC connection URL |
| DB_USERNAME | Application database username |
| DB_PASSWORD | Application database password |
| FLYWAY_USERNAME | Optional migration username |
| FLYWAY_PASSWORD | Optional migration password |
| FRONTEND_PORT | Local HTTPS port, default 8443 |
| POSTGRES_DB, POSTGRES_USER, POSTGRES_PASSWORD | Local PostgreSQL database name, user and password |
| POSTGRES_PORT | Local PostgreSQL host port, default 5432 |
| INITIAL_MANAGER_USERNAME, INITIAL_MANAGER_PASSWORD, INITIAL_MANAGER_FULL_NAME | Optional initial manager; set all three, with a password of at least 12 characters |

Flyway is disabled in the main Compose configuration to prevent automatic migrations against the existing external database. It is enabled in the local configuration to initialize the fresh PostgreSQL database automatically.

Hibernate continues to validate the database schema.

An initialized PostgreSQL database and an existing
application account are required.

Database initialization and role configuration are described
in [Database Setup](database/DATABASE_SETUP.md).

## 7. Running the Application

### Requirements

- Docker Engine or Docker Desktop.
- Docker Compose with BuildKit support.
- Access to an initialized PostgreSQL database for external mode, or an available PostgreSQL host port (5432 by default, configurable through POSTGRES_PORT).
- Internet access for image downloads and Supabase connectivity.

Recommended resources for local execution:

- At least 2 CPU cores.
- At least 4 GB of available RAM.

Additional resources may be required during image compilation.

### Environment Setup

From the repository root:

```powershell
Copy-Item .env.example .env.container
```

Configure DB_URL, DB_USERNAME and DB_PASSWORD
in the .env.container file.

Use valid credentials for the existing PostgreSQL database.
Do not commit the configured environment file.

### Local HTTPS Certificate

Generate once before starting either Compose mode. On Linux and macOS, from the repository root:

```sh
mkdir -p docker/tls
docker run --rm --mount "type=bind,source=$(pwd)/docker/tls,target=/certs" alpine:3.22 sh -c 'apk add --no-cache openssl && openssl req -x509 -nodes -newkey rsa:2048 -days 365 -keyout /certs/localhost.key -out /certs/localhost.crt -subj "/CN=localhost" -addext "subjectAltName=DNS:localhost,IP:127.0.0.1" && chown 101:101 /certs/localhost.key && chmod 600 /certs/localhost.key'
```

On Windows PowerShell:

Create the local certificate directory:

```powershell
New-Item -ItemType Directory -Force .\docker\tls

$tlsPath = (Resolve-Path .\docker\tls).Path
```

Generate a self-signed certificate:

```powershell
docker run --rm `
    --mount "type=bind,source=$tlsPath,target=/certs" `
    alpine:3.22 `
    sh -c 'apk add --no-cache openssl && openssl req -x509 -nodes -newkey rsa:2048 -days 365 -keyout /certs/localhost.key -out /certs/localhost.crt -subj "/CN=localhost" -addext "subjectAltName=DNS:localhost,IP:127.0.0.1" && chown 101:101 /certs/localhost.key && chmod 600 /certs/localhost.key'
```

The certificate is intended for local development only.
The browser may display a certificate trust warning.

The existing production deployment uses a separate
HTTPS certificate.

### Local PostgreSQL Stack

Copy `.env.example` to `.env.container`, select a local `POSTGRES_PASSWORD`, and set the three `INITIAL_MANAGER_*` values for the first login. Generate the TLS certificate above. The local overlay reuses `compose.database.yaml`, connects PostgreSQL to the application network, and configures Flyway and backend startup dependencies. The local database account is an owner for development/testing only.

```sh
docker compose --env-file .env.container -p pickerroute-local -f docker-compose.yml -f compose.local.yaml config --quiet
docker compose --env-file .env.container -p pickerroute-local -f docker-compose.yml -f compose.local.yaml up --build -d --wait --wait-timeout 240
docker compose --env-file .env.container -p pickerroute-local -f docker-compose.yml -f compose.local.yaml ps
```

The `postgres_data` volume survives `down` (without `-v`). Stop the stack with:

```sh
docker compose --env-file .env.container -p pickerroute-local -f docker-compose.yml -f compose.local.yaml down
```

If another local database is already using port 5432,
configure a different host port through POSTGRES_PORT. The commands in the remainder of this section describe the external database configuration.

### Application Startup

Validate the Compose configuration:

```powershell
docker compose --env-file .env.container -p pickerroute-container config --quiet
```

Build and start the application:

```powershell
docker compose --env-file .env.container -p pickerroute-container up --build -d --wait --wait-timeout 180
```

Check container status:

```powershell
docker compose --env-file .env.container -p pickerroute-container ps
```

Both application containers should report a healthy status.

### Application URLs

| Resource | URL |
|---|---|
| Application | https://localhost:8443/ |
| Backend health | https://localhost:8443/actuator/health |
| Swagger UI | https://localhost:8443/swagger-ui/index.html |
| OpenAPI | https://localhost:8443/v3/api-docs |

These URLs assume the default frontend port.

### Application Shutdown

```powershell
docker compose --env-file .env.container -p pickerroute-container stop
```

Restart the application:

```powershell
docker compose --env-file .env.container -p pickerroute-container up -d --wait
```

Stopping or recreating the application containers
does not remove data stored in Supabase.

## 8. Measurements

The original two-container environment was verified locally
on December 2, 2026 using Docker Desktop on Windows.

### Image Size and Build Time

| Metric | Backend | Frontend |
|---|---:|---:|
| Image disk usage | 531 MB | 82 MB |
| Image content size | 158 MB | 23.2 MB |
| Required image size limit | 1000 MB | 500 MB |
| Initial build time | 88.2 s | 18.5 s |

The final images satisfy the specified size limits.

A repeated combined build using cached layers
completed in 3.3 seconds.

Image sizes can be verified using:

```powershell
docker images warehouse-picker-backend
docker images warehouse-picker-frontend
```

### Multi-stage Build Comparison

The build-stage images were exported separately to compare
their sizes with the final runtime images.

| Image | Build stage | Runtime stage | Reduction |
|---|---:|---:|---:|
| Backend | 798 MB | 531 MB | 33.46% |
| Frontend | 542 MB | 82 MB | 84.87% |
| Total | 1340 MB | 613 MB | 54.25% |

The backend runtime image excludes the JDK and build tools.

The frontend runtime image excludes Node.js, npm and
development dependencies.

The comparison uses the disk usage values reported by
Docker Desktop for the build and runtime images.

Measurements can be reproduced using:

```powershell
docker build --target build -t warehouse-picker-backend-build:1.0 .\backend

docker build --target build -t warehouse-picker-frontend-build:1.0 .\frontend

docker images --filter "reference=warehouse-picker-*"
```

### Runtime Resources

| Metric | Backend | Frontend |
|---|---:|---:|
| Memory usage | 335 MiB | 18.95 MiB |
| Memory limit | 1 GiB | 128 MiB |
| Memory utilization | 32.71% | 14.81% |
| CPU utilization | 5.89% | 0.00% |

Combined memory usage was 353.95 MiB.

These values represent a single runtime observation
and do not constitute a load test.

Reproduce the measurement using:

```powershell
docker stats --no-stream pickerroute-container-backend-1 pickerroute-container-frontend-1
```

### Startup and Shutdown

| Operation | Backend | Frontend |
|---|---:|---:|
| Initial container startup | 17.4 s | 21.8 s |
| Stop | 4.3 s | 0.5 s |
| Restart until healthy | 17.1 s | 5.4 s |

Initial startup was measured when Docker Compose
created the application containers for the first time.

The reported timings are taken from Docker Compose output.

Startup times may vary depending on available resources,
database connectivity and cached build layers.

## 9. Verification

The following checks were completed:

- Backend and frontend images were built successfully.
- Both image sizes satisfy the required limits.
- Both containers run as non-root users.
- Both containers report a healthy status.
- The backend connects to the existing PostgreSQL database.
- The application is accessible through Nginx over HTTPS.
- Authentication and existing application data were verified.
- Both containers were stopped and restarted successfully.
- Application health was restored after the restart.

Verify backend health through the frontend proxy:

```powershell
curl.exe -k https://localhost:8443/actuator/health
```

Expected response:

```json
{
  "groups": ["liveness", "readiness"],
  "status": "UP"
}
```

The -k option is used only for the local self-signed
certificate.

Check container users:

```powershell
docker compose --env-file .env.container -p pickerroute-container exec backend id

docker compose --env-file .env.container -p pickerroute-container exec frontend id
```

Check application logs:

```powershell
docker compose --env-file .env.container -p pickerroute-container logs --tail=100
```

The backend uses structured ECS logging.

## 10. Assessment Criteria

| Criterion | Implementation | Verification |
|---|---|---|
| Dockerfiles | `backend/Dockerfile`, `frontend/Dockerfile` | Successful image builds |
| Build context exclusions | `.dockerignore` in both services | Docker build output |
| Multi-stage builds | Backend and frontend Dockerfiles | Build and runtime stage comparison |
| Dependency caching | Maven and npm cache mounts | Repeated build output |
| Versioned images | Both Dockerfiles and Compose | Docker images |
| Image size limits | Runtime images | 531 MB and 82 MB |
| Non-root execution | USER instructions | Container id command |
| Service orchestration | `docker-compose.yml` | Docker Compose up and ps |
| Environment configuration | `.env.example` | Compose validation |
| Credential protection | `.gitignore` | Git check-ignore |
| Network configuration | `docker-compose.yml` | Application network and port configuration |
| Service dependencies | depends_on | Backend health-based startup |
| Persistent application data | External Supabase PostgreSQL | Existing data available after restart |
| Volume configuration | Read-only TLS bind mount; named PostgreSQL volume in local mode | Certificate availability and local database persistence |
| Health checks | Both Dockerfiles | Healthy container status |
| Resource limits | `docker-compose.yml` | Docker stats |
| Restart policies | `docker-compose.yml` | Compose configuration |
| Graceful shutdown configuration | Backend environment and stop grace period | Container stop and restart |
| HTTPS configuration | `frontend/nginx.conf` | HTTPS application access |
| Structured backend logging | Backend application configuration | ECS logging configuration |
| Performance measurements | Section 8 | Build time, image size and resource usage |
| Architecture documentation | Section 2 | Container architecture diagram |
| Startup documentation | Section 7 and root README | Documented startup commands |

## 11. Current Limitations

- PostgreSQL is an external service and is not included
  in the application Compose environment.
- Database access requires valid connection credentials.
- The local HTTPS certificate is self-signed.
- Flyway migrations are disabled in external database mode, but enabled in local PostgreSQL mode.
- Runtime measurements represent a single observation.
- Containerized deployment to AWS is not implemented.

## 12. Related Documentation

- [Project Overview](../README.md)
- [System Architecture](ARCHITECTURE.md)
- [Database Setup](database/DATABASE_SETUP.md)
- [Production Deployment](DEPLOYMENT.md)
- [Automated Testing](testing/AUTOMATED_TESTING.md)
