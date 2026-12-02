import { test, expect } from "@playwright/test";

test("picker JWT survives reload and is revoked on disconnect", async ({ page }) => {
    const username = process.env.E2E_PICKER_USERNAME;
    const password = process.env.E2E_PICKER_PASSWORD;
    if (!username || !password) {
        throw new Error("Missing E2E picker credentials");
    }

    await page.goto("/");
    await page.getByLabel("Username", { exact: true }).fill(username);
    await page.getByLabel("Password", { exact: true }).fill(password);
    await page.getByRole("button", { name: /sign in/i }).click();

    const navigation = page.getByRole("navigation", { name: "Main navigation" });
    await expect(navigation).toBeVisible({ timeout: 15000 });
    await expect(navigation.getByRole("button", { name: /user management/i })).toHaveCount(0);

    const cookie = (await page.context().cookies()).find((item) => item.name === "PICKER_ACCESS");
    expect(cookie).toBeDefined();
    expect(cookie?.httpOnly).toBe(true);
    expect(cookie?.sameSite).toBe("Strict");

    await page.reload();
    await expect(navigation).toBeVisible({ timeout: 15000 });
    await expect(page.getByRole("heading", { name: "Sign in to your account" })).toHaveCount(0);

    const me = await page.request.get("/api/auth/me");
    expect(me.status()).toBe(200);
    expect(await me.json()).toMatchObject({ username, role: "PICKER" });

    await page.getByRole("button", { name: "Disconnect", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Sign in to your account" })).toBeVisible();
    expect((await page.request.get("/api/auth/me")).status()).toBe(401);

    await page.reload();
    await expect(page.getByRole("heading", { name: "Sign in to your account" })).toBeVisible();
});
