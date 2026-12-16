import { chromium } from "playwright";
import { mkdir } from "node:fs/promises";
import assert from "node:assert/strict";
import { serve } from "./server.mjs";

// A separate, local-only software context exercises ETC even on desktop GPUs
// whose native ANGLE backend only advertises S3TC or BPTC.
const server = await serve();
const address = "http://127.0.0.1:" + server.address().port;
const browser = await chromium.launch({
  channel: "chromium",
  args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
});
try {
  const page = await browser.newPage({
    viewport: { width: 720, height: 620 },
    hasTouch: true,
    reducedMotion: "reduce",
  });
  const errors = [],
    requested = [];
  await page.route("**/*", (route) =>
    route
      .request()
      .url()
      .startsWith(address + "/")
      ? route.continue()
      : route.abort(),
  );
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  page.on("response", (response) => {
    if (response.url().endsWith(".etc") && response.ok()) requested.push(response.url());
  });
  await mkdir("test-results/etc", { recursive: true });
  await page.goto(address);
  await page.waitForSelector("[data-f=boot]", { state: "hidden" });
  await page.selectOption("[data-f=speed]", "0");
  for (const id of [301, 699, 599, 499, 10]) {
    await page.selectOption("[data-f=body]", String(id));
    if (![301, 10].includes(id)) {
      await page.waitForTimeout(500);
      await page.locator("[data-f=map]").click({ force: true });
    }
    const canvas = page.locator('[data-f=space][data-body="' + id + '"]');
    await canvas.waitFor();
    await page.screenshot({ path: "test-results/etc/" + id + ".png" });
    assert.equal(await canvas.evaluate((el) => el.getContext("webgl2").getError()), 0);
    assert.ok(requested.some((url) => url.endsWith("/" + id + "-2048.etc")));
    assert.deepEqual(errors, []);
    console.log("ETC2", id, "OK");
  }
} finally {
  await browser.close();
  server.close();
}
