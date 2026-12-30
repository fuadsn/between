import { readFileSync } from "node:fs";
import { test as base, expect } from "@playwright/test";

const index = new URL("../dist/index.html", import.meta.url).href;
const { sha256ByLength } = JSON.parse(readFileSync(new URL("../data/oracle.json", import.meta.url), "utf8"));

const test = base.extend({
  method: async ({ context, page }, use) => {
    const network = [];
    context.on("request", request => {
      if (/^https?:/i.test(request.url())) network.push(request.resourceType());
    });
    page.on("websocket", () => network.push("websocket"));
    await page.goto(index);
    await page.locator("button#method-open").click();
    const dialog = page.locator("dialog#method");
    await expect(dialog).toBeVisible();
    await use(dialog);
    expect(network).toEqual([]);
  },
});

test("replays all histories locally and shows both digests for each length", async ({ method }) => {
  const run = method.locator("#run-checks");
  const digests = method.locator("#digests");
  await expect(method.locator("#check-result")).toBeEmpty();
  await expect(digests).toBeHidden();
  await run.click();
  await expect(method.locator("#check-result")).toContainText(
    "29,523 histories replayed. All nine JavaScript digests match Python’s.", { timeout: 15_000 },
  );
  await expect(run).toBeEnabled();
  await digests.locator("summary").click();
  const rows = digests.locator("li");
  await expect(rows).toHaveCount(9);
  for (let length = 1; length <= 9; length++) {
    const row = rows.nth(length - 1);
    const digest = sha256ByLength[length];
    await expect(row).toContainText(`Length ${length} · ${(3 ** length).toLocaleString("en-US")} histories · Match`);
    await expect(row.locator("code")).toHaveText(`JS ${digest} Python ${digest}`);
  }
});

test("rejects a truncated ZIP locally and resets on dialog close", async ({ page, method }) => {
  const recount = method.locator("#recount");
  const input = recount.locator("input[type=file]");
  const start = recount.locator("#start-recount");
  await recount.locator("summary").click();
  await expect(start).toBeDisabled();
  await input.setInputFiles({ name: "short.zip", mimeType: "application/zip", buffer: Buffer.from("PK") });
  await expect(recount.locator("#zip-result")).toContainText("Wrong size.");
  await expect(input).toHaveValue("");
  await expect(start).toBeDisabled();
  await expect(recount.locator("progress")).toBeHidden();
  await page.keyboard.press("Escape");
  await expect(method).toBeHidden();
  await page.locator("button#method-open").click();
  await expect(recount).toHaveJSProperty("open", false);
  await recount.locator("summary").click();
  await expect(recount.locator("#zip-result")).toBeEmpty();
  await expect(start).toBeDisabled();
});

test.describe("original archive", () => {
  test.skip(!process.env.BETWEEN_ZIP, "Set BETWEEN_ZIP to the local snapshot ZIP");
  test.setTimeout(300_000);

  test("waits for Start, cancels, then recounts the same selection", async ({ page, method }) => {
    const recount = method.locator("#recount");
    const input = recount.locator("input[type=file]");
    const start = recount.locator("#start-recount");
    const cancel = recount.locator("#cancel-recount");
    const progress = recount.locator("progress");
    const result = recount.locator("#zip-result");
    await recount.locator("summary").click();

    // The worker performs both reads. Observe dispatch synchronously, even on WebKit.
    await page.evaluate(() => {
      window.archiveDispatches = 0;
      const post = Worker.prototype.postMessage;
      Worker.prototype.postMessage = function (...args) {
        if (args[0] instanceof File) window.archiveDispatches++;
        return post.apply(this, args);
      };
    });
    await input.setInputFiles(process.env.BETWEEN_ZIP);
    await expect(result).toHaveText("Size matches. Ready to recount.");
    await expect(start).toBeEnabled();
    await expect(progress).toBeHidden();
    expect(await page.evaluate(() => window.archiveDispatches)).toBe(0);

    await start.click();
    await expect(input).toBeDisabled();
    await expect(progress).toBeVisible();
    expect(await page.evaluate(() => window.archiveDispatches)).toBe(1);
    await cancel.click();
    await expect(result).toHaveText("Recount cancelled.");
    await expect(progress).toBeHidden();
    await expect(input).toBeEnabled();
    await expect(start).toBeEnabled();

    await start.click();
    await expect(cancel).toBeHidden({ timeout: 270_000 });
    await expect(result).toHaveText(
      "SHA-256, 3,701,126 archive rows and all seven September counts match, including 1,332 later changes.",
    );
    await expect(progress).toBeHidden();
    await expect(start).toBeEnabled();
    await page.keyboard.press("Escape");
    await expect(method).toBeHidden();
    await expect(input).toHaveValue("");
    await expect(start).toBeDisabled();
  });
});
