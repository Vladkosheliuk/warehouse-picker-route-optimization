import { test, expect } from "@playwright/test";
import type { Page } from "@playwright/test";

type Role = "MANAGER" | "PICKER";

function credentials(role: Role) {
    const username = process.env[`E2E_${role}_USERNAME`];
    const password = process.env[`E2E_${role}_PASSWORD`];

    if (!username || !password) {
        throw new Error(`Missing E2E_${role} credentials`);
    }

    return { username, password };
}

async function login(page: Page, role: Role) {
    const account = credentials(role);

    await page.goto("/");

    const form = page.locator("form").first();

    await form
        .locator('input:not([type="password"])')
        .first()
        .fill(account.username);

    await form
        .locator('input[type="password"]')
        .fill(account.password);

    await form.locator("button").last().click();

    const navigation = page.getByRole("navigation", {
        name: "Main navigation",
    });

    await expect(
        navigation,
        `Login failed for ${role}. Check credentials and Backend.`
    ).toBeVisible({ timeout: 15000 });

    return navigation;
}

test("manager can access tasks and calculate a route", async ({
                                                                  page,
                                                              }) => {
    const navigation = await login(page, "MANAGER");

    // Verify that the authenticated account is a manager.
    await expect(
        navigation.getByRole("button", {
            name: /User Management/i,
        })
    ).toBeVisible();

    // Open picking tasks.
    const tasksButton = navigation.getByRole("button", {
        name: /Picking Tasks/i,
    });

    await tasksButton.click();
    await expect(tasksButton).toHaveClass(/active/);

    // Open route planner.
    await navigation
        .getByRole("button", {
            name: /Route Planner/i,
        })
        .click();

    await expect(
        page.getByRole("heading", {
            name: /Route Planner/i,
        })
    ).toBeVisible();

    // Select an existing active picking order.
    const firstOrder = page.locator(".rp-order").first();

    await expect(firstOrder).toBeVisible();
    await firstOrder.click();

    // Calculate and verify the route.
    await page
        .getByRole("button", {
            name: /Calculate .*route/i,
        })
        .click();

    await expect(
        page.getByRole("heading", {
            name: /Route comparison/i,
        })
    ).toBeVisible();
});

test("employee form displays English validation without sending invalid requests", async ({ page }) => {
    const navigation = await login(page, "MANAGER");
    let requests = 0;

    await page.route(
        (url) => url.pathname === "/api/users",
        async (route) => {
            if (route.request().method() === "POST") {
                requests++;
                await route.fulfill({ status: 400, json: { detail: "Unexpected request" } });
            } else {
                await route.continue();
            }
        }
    );

    await navigation.getByRole("button", { name: /User Management/i }).click();
    const submit = page.getByRole("button", { name: "Create employee account" });
    await expect(submit).toBeEnabled();

    await submit.click();
    await expect(page.getByText("Full name is required.", { exact: true })).toBeVisible();
    await expect(page.getByText("Username is required.", { exact: true })).toBeVisible();
    await expect(page.getByText("Password is required.", { exact: true })).toBeVisible();

    await page.getByLabel("Full name", { exact: true }).fill("Test Employee");
    await page.getByLabel("Username", { exact: true }).fill("test@user");
    await page.getByLabel("Temporary password", { exact: true }).fill("short");
    await submit.click();

    await expect(page.getByText("Full name is required.", { exact: true })).toHaveCount(0);
    await expect(page.getByText(/Username must be 3–100 characters/)).toBeVisible();
    await expect(page.getByText("Password must contain 12–72 characters.", { exact: true })).toBeVisible();
    expect(requests).toBe(0);
});

test("picker can access assigned tasks without manager controls", async ({
                                                                             page,
                                                                         }) => {
    const navigation = await login(page, "PICKER");

    // Manager-only controls must not be visible.
    await expect(
        navigation.getByRole("button", {
            name: /User Management/i,
        })
    ).toHaveCount(0);

    await expect(
        navigation.getByRole("button", {
            name: /Warehouses/i,
        })
    ).toHaveCount(0);

    // The picker opens their own tasks.
    const myTasksButton = navigation.getByRole("button", {
        name: /My Picking Tasks/i,
    });

    await expect(myTasksButton).toBeVisible();
    await myTasksButton.click();

    await expect(myTasksButton).toHaveClass(/active/);

    await expect(
        page.getByText("Access denied.")
    ).toHaveCount(0);
});

test("warehouse change clears previous products and prevents premature submission", async ({ page }) => {
    const navigation = await login(page, "MANAGER");

    await page.route(
        (url) => url.pathname === "/api/warehouses",
        async (route) => {
            await route.fulfill({
                json: [
                    { id: 101, name: "Warehouse A", description: "" },
                    { id: 102, name: "Warehouse B", description: "" },
                ],
            });
        }
    );

    let taskRequests = 0;
    await page.route(
        (url) => url.pathname === "/api/tasks",
        async (route) => {
            if (route.request().method() === "POST") {
                taskRequests++;
                await route.fulfill({ status: 400, json: { detail: "Unexpected request" } });
            } else {
                await route.continue();
            }
        }
    );

    let releaseProducts!: () => void;

    const delayedProducts = new Promise<void>((resolve) => {
        releaseProducts = resolve;
    });

    await page.route(
        (url) => url.pathname === "/api/catalog/products",
        async (route) => {
            const url = new URL(route.request().url());
            const warehouseId = url.searchParams.get("warehouseId");

            if (warehouseId === "102") {
                await delayedProducts;

                await route.fulfill({
                    json: [
                        {
                            id: 202,
                            sku: "B-001",
                            name: "Product B",
                            weightKg: 2,
                            availableQuantity: 10,
                        },
                    ],
                });
                return;
            }

            await route.fulfill({
                json: [
                    {
                        id: 201,
                        sku: "A-001",
                        name: "Product A",
                        weightKg: 1,
                        availableQuantity: 10,
                    },
                ],
            });
        }
    );

    try {
        await navigation
            .getByRole("button", { name: /Picking Tasks/i })
            .click();

        const warehouse = page.locator("#task-warehouse");
        const product = page.getByLabel("Product 1", { exact: true });

        const submit = page.getByRole("button", {
            name: "Create picking task",
            exact: true,
        });

        await expect(warehouse).toHaveValue("101");
        await expect(product.locator('option[value="201"]')).toHaveCount(1);

        await product.selectOption("201");

        await warehouse.selectOption("102");

        await expect(product).toBeDisabled();
        await expect(submit).toBeDisabled();
        await expect(product).toHaveValue("");
        await expect(product.locator('option[value="201"]')).toHaveCount(0);

        await expect(
            page.getByText("Loading warehouse products...")
        ).toBeVisible();

        releaseProducts();

        await expect(product).toBeEnabled();
        await expect(product.locator('option[value="202"]')).toHaveCount(1);
        await expect(product.locator('option[value="201"]')).toHaveCount(0);

        await expect(submit).toBeEnabled();
        await submit.click();
        await expect(page.getByText("Select a product for line 1.", { exact: true })).toBeVisible();

        await product.selectOption("202");
        await page.getByLabel("Quantity 1", { exact: true }).fill("0");
        await submit.click();
        await expect(page.getByText("Enter a whole quantity between 1 and 2147483647 for line 1.", { exact: true })).toBeVisible();
        await expect(submit).toBeEnabled();
        expect(taskRequests).toBe(0);
    } finally {
        releaseProducts();
    }
});

test("picker can complete an assigned picking order", async ({ page }) => {
    test.skip(
        process.env.E2E_ALLOW_TASK_COMPLETION !== "true",
        "Requires a dedicated test database"
    );

    test.setTimeout(60000);

    const navigation = await login(page, "PICKER");

    await navigation
        .getByRole("button", { name: /My Picking Tasks/i })
        .click();

    const order = page.locator(".pw-order")
        .filter({ hasText: "ASSIGNED" })
        .first();

    await expect(order).toBeVisible();

    const orderText = await order.innerText();
    const orderId = orderText.match(/Order #(\d+)/)?.[1];

    expect(orderId).toBeDefined();

    await order.click();

    await page.getByRole("button", {
        name: "Start task",
        exact: true,
    }).click();

    const buildButton = page.getByRole("button", {
        name: "Build picking route",
        exact: true,
    });

    const confirmCollection = page.getByRole("button", {
        name: "Confirm collection",
        exact: true,
    });

    await expect(
        buildButton.or(confirmCollection)
    ).toBeVisible();

    if (await buildButton.isVisible()) {
        await buildButton.click();
    }

    await expect(confirmCollection).toBeEnabled();

    const pickingStops = await page.locator(".pw-step").count() - 1;

    expect(pickingStops).toBeGreaterThan(0);

    for (let index = 0; index < pickingStops; index++) {
        await expect(confirmCollection).toBeEnabled();
        await confirmCollection.click();
    }

    await expect(
        page.getByRole("heading", {
            name: "All products collected",
            exact: true,
        })
    ).toBeVisible();

    await expect(
        page.getByRole("heading", {
            name: "Proceed to exit",
            exact: true,
        })
    ).toBeVisible();

    await page.getByRole("button", {
        name: "Complete task",
        exact: true,
    }).click();

    await page.getByRole("dialog")
        .getByRole("button", {
            name: "Complete task",
            exact: true,
        })
        .click();

    await expect(
        page.getByText(`Task #${orderId} completed successfully.`)
    ).toBeVisible();

    const response = await page.request.get("/api/tasks/my");

    expect(response.ok()).toBe(true);

    const tasks = await response.json();

    expect(tasks).toContainEqual(
        expect.objectContaining({
            id: Number(orderId),
            status: "COMPLETED",
        })
    );

    await navigation
        .getByRole("button", { name: "Completed Orders" })
        .click();

    await expect(
        page.getByText(`Order #${orderId}`, { exact: true })
    ).toBeVisible();
});
