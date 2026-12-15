import { chromium } from "playwright";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
const base = process.env.TEST_URL;
const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.CHROME_PATH || "/usr/bin/google-chrome",
  args: ["--no-sandbox"],
});
const hospital = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
  }),
  donor = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
const h = await hospital.newPage(),
  d = await donor.newPage();
const errors = [];
for (const p of [h, d])
  p.on("pageerror", (e) => {
    errors.push(e.message);
    console.error(e.message);
  });
async function login(p, email) {
  await p.goto(base);
  await p.getByLabel("Email", { exact: true }).fill(email);
  await p.getByLabel("Password", { exact: true }).fill("LifeLink-demo-2026!");
  await p.getByRole("button", { name: "Sign in", exact: true }).click();
  await p
    .getByRole("button", { name: "Sign out", exact: true })
    .first()
    .waitFor();
}
try {
  await mkdir("artifacts", { recursive: true });
  await login(h, "h1@lifelink.test");
  await login(d, "d1@lifelink.test");
  await h.screenshot({ path: "artifacts/hospital-auth.png", fullPage: true });
  await d.screenshot({ path: "artifacts/donor-auth.png", fullPage: true });
  await h
    .getByRole("button", { name: "Create blood request", exact: true })
    .click();
  const form = h.getByRole("dialog");
  await form.locator("select[name=bloodGroup]").selectOption("O+");
  await form.locator("input[name=units]").fill("1");
  await form.locator("input[type=checkbox]").check();
  await form.getByRole("button", { name: "Create & notify donors" }).click();
  await form.waitFor({ state: "hidden" });
  await d
    .getByRole("button", { name: "I can help", exact: true })
    .first()
    .click();
  await h.getByRole("button", { name: "Appointments", exact: true }).click();
  await h
    .getByRole("button", { name: "Schedule appointment" })
    .first()
    .waitFor();
  await h
    .locator("input[type=datetime-local]")
    .first()
    .fill("2026-10-08T10:00");
  await h.getByRole("button", { name: "Schedule appointment" }).first().click();
  await h.getByRole("button", { name: "Confirm attendance" }).first().click();
  await h.getByRole("button", { name: "Confirm collection" }).first().click();
  await h.getByText("1 confirmed units", { exact: true }).waitFor();
  await h.screenshot({
    path: "artifacts/confirmed-collection.png",
    fullPage: true,
  });
  await d.reload();
  await d.getByText("Your saved inbox", { exact: true }).waitFor();
  await d
    .getByRole("button", { name: "Mark seen", exact: true })
    .first()
    .click();
  await d.screenshot({ path: "artifacts/persisted-inbox.png", fullPage: true });
  await d.setViewportSize({ width: 390, height: 844 });
  await d.screenshot({ path: "artifacts/donor-mobile.png", fullPage: true });
  assert.equal(
    await d.evaluate(() => document.documentElement.scrollWidth > innerWidth),
    false,
  );
  assert.deepEqual(errors, []);
  console.log(
    "UI verified authenticated request, donor acceptance, confirmed collection, persisted inbox and mobile",
  );
} finally {
  await browser.close();
}
