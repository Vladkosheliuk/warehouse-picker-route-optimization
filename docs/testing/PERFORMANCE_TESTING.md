# Performance Testing

## 1. Purpose

Performance testing evaluates the response time
of the Warehouse Picker Route Optimization Platform.

The evaluation focuses on two non-functional
requirements defined during Business Analysis.

| Requirement | Acceptance Target |
|---|---|
| NFR-01 | At least 95% of route calculations within 5 seconds for scenarios with up to 50 picking locations |
| NFR-02 | At least 95% of standard API requests within 2 seconds under a simulated load of 10 concurrent users |

## 2. Testing Approach

A dedicated Java performance testing utility
was developed using standard Java components.

The utility is located in:

[PerformanceCheck.java](../../backend/tools/PerformanceCheck.java)

| Component | Purpose |
|---|---|
| HttpClient | HTTP request execution |
| ExecutorService | Concurrent client simulation |
| CountDownLatch | Coordinated workload start |
| System.nanoTime | Request duration measurement |
| CSV | Storage of raw measurement results |

No additional Maven dependencies are required.

The utility runs separately from the automated
JUnit test suite.

## 3. Test Environment

| Property | Value |
|---|---|
| Verification date | December 2, 2026 |
| Operating system | Windows |
| Java version | 21 |
| Backend | Locally running Spring Boot application |
| Database | PostgreSQL |
| Authentication | HTTP Basic |
| Server | http://localhost:8080 |
| Measurement unit | Milliseconds |

The measurements include HTTP communication,
authentication, backend processing and response
body retrieval.

They represent end-to-end API response times
rather than isolated algorithm execution times.

The results were obtained in the development
environment, not on the AWS production server.

## 4. Evaluation Metrics

The following metrics are recorded:

- Number of executed requests.
- Number of successful and failed requests.
- Minimum response time.
- Average response time.
- 95th percentile response time (P95).
- Maximum response time.
- Percentage of requests within the acceptance limit.

P95 is calculated using the nearest-rank method.

The recorded durations are sorted and the value
at position ceil(0.95 * n) is selected, using
one-based indexing.

Failed requests are not counted as successful
requests within the acceptance limit.

## 5. Route Calculation Performance

### Methodology

The route calculation endpoint was tested using
four configured scenarios.

| Scenario | Task ID | Measured Requests |
|---|---:|---:|
| 5 picking points | 16 | 20 |
| 10 picking points | 17 | 20 |
| 25 picking points | 18 | 20 |
| 50 picking points | 19 | 20 |
| Total | | 80 |

Two warm-up requests were executed before
each measured scenario.

Warm-up requests are not included in the
reported statistics.

Endpoint:

`POST /api/routes/calculate/{taskId}`

An authenticated manager account was used.

### Results

All durations are expressed in milliseconds.

| Scenario | Requests | Minimum | Average | P95 | Maximum |
|---|---:|---:|---:|---:|---:|
| 5 points | 20 | 863.23 | 1004.08 | 1102.84 | 1104.90 |
| 10 points | 20 | 854.97 | 971.69 | 1075.76 | 1076.18 |
| 25 points | 20 | 866.17 | 937.08 | 995.00 | 1038.28 |
| 50 points | 20 | 908.25 | 1024.48 | 1162.17 | 1494.43 |
| **Overall** | **80** | **854.97** | **984.33** | **1104.90** | **1494.43** |

| Acceptance Metric | Result |
|---|---:|
| Successful requests | 80 / 80 |
| Failed requests | 0 |
| Success rate | 100% |
| Requests within 5000 ms | 100% |

All measured route calculation requests
completed within the required time limit.

The observed overall P95 was 1.105 seconds.

The NFR-01 response-time target was met for
the recorded test scenarios.

## 6. Concurrent API Performance

### Methodology

Ten concurrent HTTP clients were simulated.

Each client executed 20 requests, producing
200 measured requests in total.

All clients used the same manager account.

The test focused on standard read operations.
Route calculation was excluded from this workload.

| Endpoint | Total Requests |
|---|---:|
| GET /api/warehouses | 50 |
| GET /api/catalog/products?warehouseId=1 | 50 |
| GET /api/catalog/warehouses/1/inventory | 50 |
| GET /api/auth/me | 50 |
| Total | 200 |

### Results

All durations are expressed in milliseconds.

| Operation | Requests | Minimum | Average | P95 | Maximum |
|---|---:|---:|---:|---:|---:|
| Warehouses | 50 | 304.70 | 450.59 | 723.17 | 732.14 |
| Products | 50 | 459.34 | 596.95 | 696.13 | 925.38 |
| Inventory | 50 | 484.60 | 635.26 | 708.97 | 740.14 |
| Current user | 50 | 143.03 | 278.48 | 402.48 | 418.03 |
| **Overall** | **200** | **143.03** | **490.32** | **697.26** | **925.38** |

| Acceptance Metric | Result |
|---|---:|
| Concurrent clients | 10 |
| Successful requests | 200 / 200 |
| Failed requests | 0 |
| Success rate | 100% |
| Requests within 2000 ms | 100% |

All measured API requests completed within
the required time limit.

The observed overall P95 was 0.697 seconds.

The NFR-02 response-time target was met under
the simulated read-only workload.

## 7. Results Summary

| Requirement | Requests | Required Limit | Measured P95 | Within Limit |
|---|---:|---:|---:|---:|
| NFR-01 | 80 | 5000 ms | 1104.90 ms | 100% |
| NFR-02 | 200 | 2000 ms | 697.26 ms | 100% |

A total of 280 measured requests were executed.

All requests returned HTTP 200.

No failed requests occurred during the recorded
successful test runs.

## 8. Reproducing the Tests

The backend must be running before executing
the performance utility.

Java 21 is required.

From the backend directory, run the route test:

```powershell
java .\tools\PerformanceCheck.java route 5:16 10:17 25:18 50:19
```

Replace the task identifiers with suitable
existing picking tasks.

The number before each colon describes
the intended scenario size.

Use an existing manager account.

To reproduce the concurrent API test:

```powershell
java .\tools\PerformanceCheck.java api 1
```

Replace 1 with an existing warehouse identifier
when necessary.

The utility prompts for authentication credentials.

A separate mode supports testing with ten
different accounts:

```powershell
java .\tools\PerformanceCheck.java api 1 distinct
```

The distinct-account mode was not used for
the recorded results.

## 9. Measurement Evidence

Raw measurements are available in:

- [Route Performance Results](performance/performance-route.csv)
- [Concurrent API Results](performance/performance-api.csv)

Each record contains the scenario, endpoint,
HTTP status and request duration.

The CSV files can be used to reproduce
the reported statistics.

## 10. Limitations

The route test uses a limited number of
preconfigured picking tasks.

Scenario sizes are supplied as command-line
labels. The actual number of picking locations
must be checked independently.

The concurrent workload uses ten clients
sharing one authenticated manager account.

It does not represent ten separate authenticated
browser sessions with different user roles.

Only selected read operations were included
in the concurrent API workload.

The measurements were conducted in a development
environment and may differ from production results.

The recorded results do not establish maximum
system capacity or long-term scalability.

Performance testing evaluates execution time.
Route quality and KPI improvements require
separate algorithm evaluation experiments.

## 11. Conclusion

The measured API response times remained below
the defined acceptance limits for the recorded
test workloads.

The results demonstrate that the application
can process the selected route calculations
and concurrent read operations within the
performance targets of the academic prototype.

Further testing would be required to evaluate
larger workloads, different authentication sessions
and production infrastructure.
