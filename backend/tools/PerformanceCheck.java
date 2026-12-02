import java.io.Console;
import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Base64;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;

public class PerformanceCheck {

    private static final String BASE_URL = "http://localhost:8080";

    private static final int ROUTE_RUNS = 20;
    private static final int USERS = 10;
    private static final int REQUESTS_PER_USER = 20;

    record Account(String username, String authorization, String role) {
    }

    record Measurement(
            String scenario,
            String endpoint,
            int status,
            double milliseconds
    ) {
        boolean successful() {
            return status >= 200 && status < 300;
        }
    }

    public static void main(String[] args) throws Exception {
        Locale.setDefault(Locale.US);

        if (args.length < 2) {
            System.out.println("Usage:");
            System.out.println("route 5:16 10:17 25:18 50:19");
            System.out.println("api 1");
            System.out.println("api 1 distinct");
            return;
        }

        switch (args[0]) {
            case "route" -> testRoutes(args);
            case "api" -> testApi(args);
            default -> throw new IllegalArgumentException(
                    "Unknown test type"
            );
        }
    }

    private static Account readAccount(String role) {
        Console console = System.console();

        if (console == null) {
            throw new IllegalStateException(
                    "Run this program in a PowerShell terminal."
            );
        }

        String username = console.readLine("Username: ");
        char[] password = console.readPassword("Password: ");

        if (password == null) {
            throw new IllegalArgumentException("Password is required");
        }

        String value = username + ":" + new String(password);

        String encoded = Base64.getEncoder().encodeToString(
                value.getBytes(StandardCharsets.UTF_8)
        );

        Arrays.fill(password, '\0');

        return new Account(
                username,
                "Basic " + encoded,
                role
        );
    }

    private static HttpClient createClient() {
        return HttpClient.newBuilder()
                .version(HttpClient.Version.HTTP_1_1)
                .connectTimeout(Duration.ofSeconds(10))
                .build();
    }

    private static Measurement measure(
            HttpClient client,
            Account account,
            String scenario,
            String method,
            String endpoint
    ) throws InterruptedException {

        HttpRequest request = HttpRequest.newBuilder()
                .uri(URI.create(BASE_URL + endpoint))
                .header("Authorization", account.authorization())
                .header("Accept", "application/json")
                .timeout(Duration.ofSeconds(30))
                .method(method, HttpRequest.BodyPublishers.noBody())
                .build();

        long started = System.nanoTime();
        int status;

        try {
            HttpResponse<String> response = client.send(
                    request,
                    HttpResponse.BodyHandlers.ofString()
            );

            status = response.statusCode();

        } catch (IOException ex) {
            status = -1;
        }

        double elapsed =
                (System.nanoTime() - started) / 1_000_000.0;

        return new Measurement(
                scenario,
                endpoint,
                status,
                elapsed
        );
    }

    private static void testRoutes(String[] args) throws Exception {
        System.out.println("\nNFR-01: Route performance");

        Account account = readAccount("MANAGER");

        List<Measurement> results = new ArrayList<>();

        try (HttpClient client = createClient()) {

            for (int i = 1; i < args.length; i++) {
                String[] parts = args[i].split(":");

                if (parts.length != 2) {
                    throw new IllegalArgumentException(
                            "Expected pickingPoints:taskId"
                    );
                }

                int points = Integer.parseInt(parts[0]);
                long taskId = Long.parseLong(parts[1]);

                String scenario = points + " picking points";
                String endpoint = "/api/routes/calculate/" + taskId;

                System.out.println("\nTesting: " + scenario);

                for (int warmup = 0; warmup < 2; warmup++) {
                    Measurement result = measure(
                            client,
                            account,
                            scenario,
                            "POST",
                            endpoint
                    );

                    if (!result.successful()) {
                        throw new IllegalStateException(
                                "Warm-up failed. HTTP status: "
                                        + result.status()
                                        + ", task: " + taskId
                        );
                    }
                }

                List<Measurement> measurements = new ArrayList<>();

                for (int run = 0; run < ROUTE_RUNS; run++) {
                    measurements.add(
                            measure(
                                    client,
                                    account,
                                    scenario,
                                    "POST",
                                    endpoint
                            )
                    );
                }

                results.addAll(measurements);

                printStatistics(
                        scenario,
                        measurements,
                        5000
                );
            }
        }

        printStatistics("All route requests", results, 5000);

        saveResults("performance-route.csv", results);
    }

    private static void testApi(String[] args) throws Exception {
        long warehouseId = Long.parseLong(args[1]);

        boolean distinct = args.length > 2
                && "distinct".equals(args[2]);

        List<Account> accounts = new ArrayList<>();

        System.out.println("\nNFR-02: Concurrent API performance");

        if (distinct) {
            Set<String> usernames = new HashSet<>();

            for (int i = 0; i < USERS; i++) {
                System.out.println("\nAccount " + (i + 1));

                String role = System.console()
                        .readLine("Role (MANAGER/PICKER): ")
                        .strip()
                        .toUpperCase(Locale.ROOT);

                if (!Set.of("MANAGER", "PICKER").contains(role)) {
                    throw new IllegalArgumentException("Invalid role");
                }

                Account account = readAccount(role);

                if (!usernames.add(account.username())) {
                    throw new IllegalArgumentException(
                            "Accounts must be different"
                    );
                }

                accounts.add(account);
            }

        } else {
            Account account = readAccount("MANAGER");

            for (int i = 0; i < USERS; i++) {
                accounts.add(account);
            }
        }

        CountDownLatch ready = new CountDownLatch(USERS);
        CountDownLatch start = new CountDownLatch(1);

        List<Measurement> results = new ArrayList<>();
        List<Future<List<Measurement>>> futures = new ArrayList<>();

        try (var executor = Executors.newFixedThreadPool(USERS)) {

            for (int i = 0; i < USERS; i++) {
                int userNumber = i + 1;
                Account account = accounts.get(i);

                futures.add(executor.submit(() -> {
                    List<Measurement> measurements = new ArrayList<>();

                    List<String> endpoints;

                    if ("PICKER".equals(account.role())) {
                        endpoints = List.of(
                                "/api/auth/me",
                                "/api/tasks/my"
                        );
                    } else {
                        endpoints = List.of(
                                "/api/warehouses",
                                "/api/catalog/products?warehouseId="
                                        + warehouseId,
                                "/api/catalog/warehouses/"
                                        + warehouseId + "/inventory",
                                "/api/auth/me"
                        );
                    }

                    ready.countDown();
                    start.await();

                    try (HttpClient client = createClient()) {
                        for (int j = 0; j < REQUESTS_PER_USER; j++) {
                            String endpoint = endpoints.get(
                                    j % endpoints.size()
                            );

                            measurements.add(
                                    measure(
                                            client,
                                            account,
                                            "User " + userNumber,
                                            "GET",
                                            endpoint
                                    )
                            );
                        }
                    }

                    return measurements;
                }));
            }

            ready.await();

            System.out.println("Starting 10 concurrent clients...");

            start.countDown();

            for (Future<List<Measurement>> future : futures) {
                results.addAll(future.get());
            }
        }

        printStatistics(
                "10 concurrent clients",
                results,
                2000
        );

        List<String> endpoints = results.stream()
                .map(Measurement::endpoint)
                .distinct()
                .toList();

        for (String endpoint : endpoints) {
            List<Measurement> measurements = results.stream()
                    .filter(result -> result.endpoint().equals(endpoint))
                    .toList();

            printStatistics(endpoint, measurements, 2000);
        }

        saveResults("performance-api.csv", results);
    }

    private static void printStatistics(
            String title,
            List<Measurement> results,
            double limit
    ) {
        double[] times = results.stream()
                .mapToDouble(Measurement::milliseconds)
                .sorted()
                .toArray();

        int total = times.length;

        long successful = results.stream()
                .filter(Measurement::successful)
                .count();

        long withinLimit = results.stream()
                .filter(Measurement::successful)
                .filter(result -> result.milliseconds() <= limit)
                .count();

        double average = Arrays.stream(times)
                .average()
                .orElseThrow();

        int index = (int) Math.ceil(total * 0.95) - 1;

        double p95 = times[index];

        double successRate = successful * 100.0 / total;
        double withinRate = withinLimit * 100.0 / total;

        boolean passed = successful == total && withinRate >= 95;

        System.out.println("\n" + title);
        System.out.println("------------------------------");

        System.out.println("Requests: " + total);
        System.out.println("Successful: " + successful);
        System.out.println("Failed: " + (total - successful));

        System.out.printf("Minimum: %.2f ms%n", times[0]);
        System.out.printf("Average: %.2f ms%n", average);
        System.out.printf("P95: %.2f ms%n", p95);
        System.out.printf("Maximum: %.2f ms%n", times[total - 1]);

        System.out.printf("Success rate: %.2f%%%n", successRate);
        System.out.printf("Within limit: %.2f%%%n", withinRate);

        System.out.println(
                "Result: " + (passed ? "PASSED" : "FAILED")
        );
    }

    private static void saveResults(
            String filename,
            List<Measurement> results
    ) throws IOException {

        List<String> lines = new ArrayList<>();

        lines.add("scenario,endpoint,status,duration_ms");

        for (Measurement result : results) {
            lines.add(String.format(
                    Locale.US,
                    "%s,%s,%d,%.3f",
                    result.scenario(),
                    result.endpoint(),
                    result.status(),
                    result.milliseconds()
            ));
        }

        Files.write(
                Path.of(filename),
                lines,
                StandardCharsets.UTF_8
        );

        System.out.println(
                "\nResults saved: "
                        + Path.of(filename).toAbsolutePath()
        );
    }
}
