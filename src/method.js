import { bindChecks } from "./checks.js";

const get = id => document.getElementById(id);

export function bindMethod(dialog) {
  // The same source notes work as a native disclosure in the script-free edition.
  const notes = get("method-notes");
  const body = notes.querySelector(".method-body");
  dialog.append(body);
  notes.remove();
  bindChecks(get("checks"));

  const bar = dialog.querySelector(".method-bar");
  const header = bar.querySelector("header");
  // With enlarged text only the title and Close stay pinned.
  const barHeight = () => bar.offsetHeight || header.offsetHeight;
  const items = [...bar.querySelectorAll("[aria-controls]")].map(button => ({
    button, heading: get(button.getAttribute("aria-controls")),
  }));
  const inset = 16;
  let active, requested;
  function markSection() {
    if (!dialog.open || !dialog.clientHeight) return;
    const edge = barHeight() + inset + 2;
    const end = dialog.scrollTop + dialog.clientHeight >= dialog.scrollHeight - 1;
    // On a tall screen two or more headings can share the final scroll
    // position. Keep the one the reader chose until they scroll away.
    if (!end) requested = undefined;
    const item = requested ?? (end && dialog.scrollTop > 0 ? items.at(-1)
      : items.findLast(({ heading }) => heading.getBoundingClientRect().top <= edge));
    const next = (item ?? items[0]).button;
    if (next === active) return;
    active?.removeAttribute("aria-current");
    next.setAttribute("aria-current", "location");
    active = next;
  }
  // A local jump must leave the chart or experiment in the address bar.
  function jump(item, focus = item.heading) {
    focus.focus({ preventScroll: true });
    requested = item;
    dialog.scrollTop += item.heading.getBoundingClientRect().top - barHeight() - inset;
    // Verify opens on its button, which can be a screen below the heading
    // with text zoom or a landscape phone.
    if (focus !== item.heading) {
      const rect = focus.getBoundingClientRect();
      dialog.scrollTop += Math.max(0, Math.min(rect.bottom - dialog.clientHeight + inset, rect.top - barHeight() - inset));
    }
    markSection();
  }
  for (const item of items) item.button.onclick = () => jump(item);
  dialog.addEventListener("scroll", markSection, { passive: true });
  const observer = new ResizeObserver(markSection);
  for (const element of [dialog, body, bar]) observer.observe(element);

  for (const opener of document.querySelectorAll("[data-method]")) {
    opener.addEventListener("click", () => {
      opener.focus({ preventScroll: true });
      dialog.showModal();
      dialog.scrollTop = 0;
      requested = undefined;
      if (opener.dataset.method === "verify") jump(items.find(item => item.heading.id === "checks-heading"), get("run-checks"));
      else markSection();
    });
  }
  get("close-method").onclick = () => dialog.close();
  get("extra-score").onclick = () => dialog.close();
  dialog.addEventListener("click", event => {
    if (event.target !== dialog) return;
    const r = dialog.getBoundingClientRect();
    if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) dialog.close();
  });
  return barHeight;
}
