import { expect, test } from "@playwright/test";

test("첫 주소는 비교 화면으로 이동한다", async ({ page }) => {
  await page.route("**/api/compare/account", (route) =>
    route.fulfill({
      status: 401,
      json: { error: "unauthenticated" },
    }),
  );
  await page.goto("/");
  await expect(page).toHaveURL(/\/compare$/);
  await expect(
    page.getByRole("heading", { level: 1, name: /예전에 써 둔 지침/ }),
  ).toBeVisible();
});
