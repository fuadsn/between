import { readFileSync } from "node:fs";
import { mkdir, rm, truncate, writeFile } from "node:fs/promises";
import { test as base, expect } from "@playwright/test";

const index = new URL("../dist/index.html", import.meta.url).href;
const { sha256ByLength } = JSON.parse(readFileSync(new URL("../data/oracle.json", import.meta.url), "utf8"));

const test = base.extend({
  method: async ({ context, page }, use) => {
    const network = [], errors = [];
    page.on("console", message => {
      if (message.type() === "error") errors.push(message.text());
    });
    page.on("pageerror", error => errors.push(error.message));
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
    expect(errors).toEqual([]);
  },
  wrongZip: async ({}, use, info) => {
    // Reach the hash check in CI with a sparse, all-zero file.
    const path = info.outputPath("wrong.zip");
    await mkdir(info.outputDir, { recursive: true });
    await writeFile(path, "");
    try {
      await truncate(path, 199_779_189);
      await use(path);
    } finally {
      await rm(path, { force: true });
    }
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

test("an offline recount reaches the checksum without a failed worker request", async ({ method, wrongZip }) => {
  await method.locator("#recount summary").click();
  await method.locator("#recount input").setInputFiles(wrongZip);
  await expect(method.locator("#zip-result")).toHaveText("Size matches. Ready to recount.");
  await method.locator("#start-recount").click();
  await expect(method.locator("#zip-result")).toContainText("The ZIP’s SHA-256 does not match.", { timeout: 20_000 });
  await expect(method.locator("#start-recount")).toBeEnabled();
});

test("cancel and dialog close abort a pending read and ignore its callbacks", async ({ page, method, wrongZip }) => {
  await page.evaluate(() => {
    window.pendingReads = [];
    window.transfers = 0;
    window.FileReader = class {
      readAsArrayBuffer() { window.pendingReads.push(this); }
      abort() { this.aborted = true; }
    };
    Worker.prototype.postMessage = () => { window.transfers++; };
  });
  await method.locator("#recount summary").click();
  await method.locator("#recount input").setInputFiles(wrongZip);
  const start = method.locator("#start-recount");
  const cancel = method.locator("#cancel-recount");
  await start.click();
  await cancel.click();
  await expect(method.locator("#zip-result")).toHaveText("Recount cancelled.");
  await start.click();
  await page.evaluate(() => {
    const [first] = window.pendingReads;
    first.onerror();
    first.onload({ target: { result: new ArrayBuffer(1) } });
  });
  await expect(cancel).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(method).toBeHidden();
  await expect.poll(() => page.evaluate(() => window.pendingReads.map(r => r.aborted))).toEqual([true, true]);
  expect(await page.evaluate(() => window.transfers)).toBe(0);
  await expect(method.locator("#recount input")).toHaveValue("");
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

    // Selection must not trigger a read. One click starts one asynchronous read.
    await page.evaluate(() => {
      window.archiveReads = 0;
      const read = FileReader.prototype.readAsArrayBuffer;
      FileReader.prototype.readAsArrayBuffer = function (file) {
        if (file instanceof File) window.archiveReads++;
        return read.call(this, file);
      };
    });
    await input.setInputFiles(process.env.BETWEEN_ZIP);
    await expect(result).toHaveText("Size matches. Ready to recount.");
    await expect(start).toBeEnabled();
    await expect(progress).toBeHidden();
    expect(await page.evaluate(() => window.archiveReads)).toBe(0);

    await start.click();
    await expect(input).toBeDisabled();
    await expect(progress).toBeVisible();
    expect(await page.evaluate(() => window.archiveReads)).toBe(1);
    await cancel.click();
    await expect(result).toHaveText("Recount cancelled.");
    await expect(progress).toBeHidden();
    await expect(input).toBeEnabled();
    await expect(start).toBeEnabled();

    await start.click();
    await expect(cancel).toBeHidden({ timeout: 270_000 });
    expect(await page.evaluate(() => window.archiveReads)).toBe(2);
    await expect(result).toHaveText(
      "SHA-256 and 3,701,126 rows verified. All 28 months and 852 days match, including 1,332 later changes in September 2024. The clock order holds for all 202,709 notes with Helpful at both ends. Of 250,362 first rated Helpful, 82,038 changed later.",
    );
    await expect(progress).toBeHidden();
    await expect(start).toBeEnabled();
    await page.keyboard.press("Escape");
    await expect(method).toBeHidden();
    await expect(input).toHaveValue("");
    await expect(start).toBeDisabled();
  });
});
