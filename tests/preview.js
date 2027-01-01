// Set up a temporary hover for an export. Native mouse movement, hit testing
// and drag commits are exercised in share.spec.js. WebKit can drop both
// mouse moves on a newly opened background page in a parallel test run.
export async function previewDay(page, n) {
  await page.locator("#day").evaluate((input, day) => {
    const rect = input.getBoundingClientRect();
    for (const x of [rect.left, rect.left + rect.width * (day - .5) / Number(input.max)]) {
      input.dispatchEvent(new PointerEvent("pointermove", {
        bubbles: true, pointerType: "mouse", clientX: x, clientY: rect.top + rect.height / 2,
      }));
    }
  }, n);
}
