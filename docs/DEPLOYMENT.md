# Production Deployment

## 1. Overview

The Warehouse Picker Route Optimization Platform is deployed on Amazon Web Services using an EC2 instance.

The React frontend and Spring Boot backend are packaged into a single executable JAR.

PostgreSQL is hosted separately on Supabase.

The deployment was initially verified on November 25, 2026.

The public deployment may contain an earlier revision until the current development version is released.

## 2. Application URLs

| Resource | URL |
|---|---|
| Application | https://56.228.138.90/ |
| Health check | https://56.228.138.90/actuator/health |
| Swagger UI | https://56.228.138.90/swagger-ui/index.html |
| OpenAPI JSON | https://56.228.138.90/v3/api-docs |
| OpenAPI YAML | https://56.228.138.90/v3/api-docs.yaml |

Protected API endpoints require authentication.

Public application availability and API documentation should be verified after each release.

## 3. Infrastructure

| Component | Technology |
|---|---|
| Cloud provider | Amazon Web Services |
| Hosting service | Amazon EC2 |
| AWS region | Europe (Stockholm), eu-north-1 |
| Operating system | Ubuntu 24.04 LTS |
| Java runtime | Java 21 |
| Application | Spring Boot and React |
| Database | Supabase PostgreSQL |
| Reverse proxy | Nginx |
| Process management | systemd |
| TLS certificate | Let's Encrypt |
| Certificate management | Certbot |
| Continuous integration | GitHub Actions |

## 4. Deployment Architecture

The application is deployed as a single process managed by systemd.

The request flow is:

```text
Browser
   |
 HTTPS
   |
 Nginx
   |
 Spring Boot JAR
   |
 PostgreSQL
```

Nginx receives external HTTPS requests and forwards them to the backend on port 8080.

The Spring Boot application serves both the REST API and the packaged frontend.

The frontend and backend therefore use the same origin in production.

A separate Vite development server is not required.

## 5. Application Build

The production artifact is generated using the Maven fullstack profile.

From the repository root on Windows:

```powershell
cd backend
.\mvnw.cmd -Pfullstack clean verify
```

On Linux:

```bash
cd backend
./mvnw -Pfullstack clean verify
```

The fullstack build includes frontend compilation, backend testing, coverage verification and executable JAR packaging.

Java 21 and Docker are required for the verification process.

Generated artifact:

```text
backend/target/backend-0.0.1-SNAPSHOT.jar
```

Only a successfully verified build should be deployed.

## 6. Environment Configuration

Database credentials and other sensitive settings are supplied externally.

The production environment file is located at:

```text
/etc/warehouse-picker.env
```

Required database variables are described in the [Database Setup](database/DATABASE_SETUP.md) guide.

The environment file is loaded by the systemd service and protected using restricted file permissions.

Database credentials must not be embedded in the executable JAR or committed to version control.

## 7. Application Process Management

The application runs as a systemd service named warehouse-picker.

Check its status:

```bash
sudo systemctl status warehouse-picker
```

Restart the application:

```bash
sudo systemctl restart warehouse-picker
```

View recent logs:

```bash
sudo journalctl -u warehouse-picker -n 100 --no-pager
```

Follow application logs:

```bash
sudo journalctl -u warehouse-picker -f
```

Spring Boot uses structured ECS logging.

## 8. Network and HTTPS Configuration

The public application is accessed through Nginx.

| Port | Purpose | Access |
|---|---|---|
| 22 | SSH administration | Restricted administrator access |
| 80 | HTTP and certificate validation | Public |
| 443 | HTTPS | Public |
| 8080 | Internal Spring Boot API | No public inbound rule |

Nginx forwards application requests to 127.0.0.1:8080.

HTTP requests are redirected to HTTPS, with exceptions where required for certificate validation.

The TLS certificate is managed through Certbot.

### Certificate Verification

Check the installed certificate:

```bash
sudo /snap/bin/certbot certificates
```

Check the certificate renewal timer:

```bash
sudo systemctl list-timers --all | grep certbot
```

Test certificate renewal:

```bash
sudo /snap/bin/certbot renew --dry-run
```

After an actual certificate renewal, verify the Nginx configuration and reload the service when required.

```bash
sudo nginx -t
sudo systemctl reload nginx
```

Certificate validity and renewal must be monitored to maintain HTTPS availability.

## 9. Application Release Process

The existing EC2 instance is reused for new releases.

The release process consists of the following steps:

1. Verify the current application source and automated tests.
2. Build the fullstack executable JAR.
3. Upload the new artifact to the EC2 instance.
4. Preserve a copy of the previous working artifact.
5. Replace the application artifact used by the systemd service.
6. Restart the application service.
7. Verify application health and HTTPS access.
8. Verify authentication, API endpoints and main application workflows.

The application artifact can be transferred using SCP over SSH.

The existing systemd service configuration determines the executable JAR location.

Database configuration remains separate from the application artifact.

If a release fails, restore the previous compatible application artifact and restart the service.

The current release process is performed manually after automated build verification.

## 10. Production Verification

### Application Health

```bash
curl -i https://56.228.138.90/actuator/health
```

Expected result:

- HTTP 200.
- Application health status UP.

### HTTPS Redirection

```bash
curl -I http://56.228.138.90/actuator/health
```

Expected result:

- HTTP 301.
- Redirect to the HTTPS address.

### Unauthorized API Access

```bash
curl -i -X POST https://56.228.138.90/api/routes/calculate/1
```

Expected result:

- HTTP 401.

Protected operations must reject unauthenticated requests.

### Functional Verification

After deploying the current development version, verify:

- Manager and picker authentication.
- Warehouse and inventory management.
- Picking task creation and assignment.
- Route calculation and comparison.
- Saved route restoration.
- Product collection confirmation.
- Task completion and persistence.
- Swagger UI and OpenAPI availability.

A backend restart invalidates existing browser JWT sessions because the signing key is generated during application startup.

Persistent application data remains stored in PostgreSQL.

## 11. Continuous Integration

GitHub Actions provides automated backend, frontend and end-to-end verification.

The workflow configurations are available in:

[GitHub Actions Workflows](../.github/workflows/)

Published workflow results:

[GitHub Actions](https://github.com/Vladkosheliuk/warehouse-picker-route-optimization/actions)

Current local test results and coverage are documented separately:

- [Automated Testing](testing/AUTOMATED_TESTING.md)
- [Frontend Testing](frontend/TESTING.md)
- [Performance Testing](testing/PERFORMANCE_TESTING.md)

Automated production deployment is not part of the current release process.

## 12. Related Documentation

- [Project Overview](../README.md)
- [System Architecture](ARCHITECTURE.md)
- [Database Setup](database/DATABASE_SETUP.md)
- [Getting Started](api/GETTING_STARTED.md)
- [API Reference](api/API_REFERENCE.md)