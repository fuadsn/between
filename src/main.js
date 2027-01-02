import { bindChecks } from "./checks.js";
import { bindStory } from "./story.js";
import { readLink, writeLink } from "./link.js";
import { bindData } from "./data.js";
import { bindCompare } from "./compare.js";
import { bindExtra } from "./extra.js";
import { bindLab } from "./lab.js";
import { comparisonPrint, dayPrint, departurePrint, extraPrint, monthPrint } from "./print.js";
import { save } from "./download.js";

const get = id => document.getElementById(id);

// Text-only zoom can enlarge the type without changing the viewport.
// Observe a sample that never changes the surrounding layout.
const measure = document.querySelector(".type-measure");
function fitText() {
  const root = document.documentElement;
  const large = measure.getBoundingClientRect().height > 12.5;
  root.toggleAttribute("data-large", large);
  if (large) root.style.setProperty("--text-scale", parseFloat(getComputedStyle(measure).fontSize) / 12);
  else root.style.removeProperty("--text-scale");
}
fitText();
new ResizeObserver(fitText).observe(measure);

const clearShare = new Map();

// WebKit rejects frequent replaceState calls, including a held arrow key
// across the 19,683 histories. Allow a burst of ordinary edits, then write
// at most once per interval. The drawings, downloads and Copy use live state.
const interval = 400, burst = 15 * interval;
let nextWrite = -burst;
let pending, timer;
function flushLink() {
  clearTimeout(timer);
  const edit = pending;
  pending = undefined;
  if (!edit || edit.from !== location.hash || edit.hash === edit.from) return;
  try {
    history.replaceState(null, "", edit.hash);
    nextWrite = Math.max(nextWrite, performance.now() - burst) + interval;
  } catch {
    // Some local file viewers prohibit changing a URL. Copy link still works.
  }
}

// Replace the current entry when a reader changes a selection. Back still
// returns to the preceding section, even after trying many different paths.
function remember(state) {
  if (state.section === "lab" || state.section === "extra") mapHistory();
  clearShare.get(state.section)?.();
  pending = { from: location.hash, hash: writeLink(state) };
  clearTimeout(timer);
  const wait = nextWrite - performance.now();
  if (wait > 0) timer = setTimeout(flushLink, Math.min(interval, wait));
  else flushLink();
}

const method = get("method");
// The same source notes work as a native disclosure in the script-free edition.
const notes = get("method-notes");
method.append(notes.querySelector(".method-body"));
notes.remove();
bindChecks(get("checks"));
for (const opener of document.querySelectorAll("[data-method]")) {
  opener.addEventListener("click", () => {
    opener.focus({ preventScroll: true });
    method.showModal();
    method.scrollTop = 0;
    if (opener.dataset.method === "verify") {
      get("run-checks").focus({ preventScroll: true });
      get("checks-heading").scrollIntoView({ block: "start", behavior: "instant" });
    }
  });
}
get("close-method").onclick = () => method.close();
get("extra-score").onclick = () => method.close();
method.addEventListener("click", e => {
  if (e.target !== method) return;
  const r = method.getBoundingClientRect();
  if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) method.close();
});

const story = bindStory();
const data = bindData(remember);
const compare = bindCompare(remember);
const lab = bindLab(remember);
const extra = bindExtra(remember);
const experiments = { data, compare, lab, extra };
const printMedia = matchMedia("print");
let printFocus;

// The maps contain only complete nine-step histories. Let readers reach
// an exact dot from the editor without changing the field being tested.
function mapHistory() {
  const link = get("map-history");
  const { a, step } = lab.state();
  link.hidden = step !== 9;
  if (!link.hidden) link.href = writeLink({ section: "extra", field: extra.state().field, trace: a });
}

// Tab may expose a sliver of a radio or leave the ZIP chooser behind the
// sticky header. After native focus scrolling, reveal the visible choice and
// its reading. Keep the scroll inside the dialog while it's open.
function revealControl({ target }) {
  if (target === printFocus) return; // Returning from print restores the exact scroll position.
  // WebKit drops :focus-visible when an arrow moves to a sibling radio.
  // A longer reading can then push the selected clock below the viewport.
  if (!target.matches(":is(a,button,summary,input,select):focus-visible, :is(.clocks, #replay-steps, #compare-views, #extra-options) input:focus")) return;
  requestAnimationFrame(() => {
    if (target !== document.activeElement) return;
    if (target.id === "dot-index") return extra.reveal();
    // Native Tab scrolling may leave a heading behind the pinned month
    // or a row behind the pinned headings. Honor both scroll offsets.
    if (target.matches("#month-table :is(button, a)")) {
      target.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "instant" });
    }
    const dialog = target.closest("dialog");
    const header = dialog?.querySelector("header").getBoundingClientRect().bottom ?? 0;
    const group = target.closest(".clocks, [role=radiogroup], .plot, .zip-actions label") ?? target;
    const reading = target.id === "day" ? get("day-result") : target.id === "arch" ? get("arch-count")
      : target.name === "extra" ? document.querySelector(".experiment-result")
      : group.id === "replay-steps" ? get("verdict") : group;
    let top = group.getBoundingClientRect().top - header - 8;
    let bottom = reading.getBoundingClientRect().bottom - innerHeight + 8;
    // With text zoom the choices can wrap onto several rows. Prioritize
    // the focused choice if its group and the explanation cannot both fit.
    if (bottom > top && (group.matches("[role=radiogroup], .clocks") || target.name === "extra")) {
      const choice = target.labels[0].getBoundingClientRect();
      top = choice.top - header - 8;
      if (bottom > top) bottom = choice.bottom - innerHeight + 8;
    }
    if (bottom > 0 || top < 0) {
      (dialog ?? window).scrollBy({ top: bottom > 0 ? bottom : top, behavior: "instant" });
    }
  });
}
for (const region of [get("data"), get("lab"), method.querySelector(".method-body")]) {
  region.addEventListener("focusin", revealControl);
}

const site = document.querySelector('link[rel="canonical"]').href;
function shareUrl(section) {
  const state = experiments[section].state();
  return site + writeLink({ section, ...state });
}

function printLinks() {
  for (const section of Object.keys(experiments)) {
    const link = get(`print-${section}`);
    link.href = shareUrl(section);
    link.textContent = link.href.slice("https://".length);
  }
}

// The print layout is shorter. Browsers can clamp scrollY to the last print
// page before the media change fires. Remember the last *painted* screen
// position; Chromium can dispatch that clamp's scroll event upon returning.
let readingPosition = scrollY;
let inPrintLayout = false;
function rememberPosition() {
  // On entry, .matches can flip before the change listener. On exit it
  // can flip back while scrollY still belongs to the shorter print page.
  if (!inPrintLayout && !printMedia.matches) readingPosition = scrollY;
}
window.addEventListener("beforeprint", () => {
  rememberPosition();
  printLinks();
});
window.addEventListener("scroll", () => {
  requestAnimationFrame(rememberPosition);
}, { passive: true });
// Hidden controls can lose focus either before or after the media change
// event, depending on the engine. Capture the actual loss in print mode.
document.addEventListener("focusout", ({ target }) => {
  if (printMedia.matches) printFocus = target;
});
// Keep this listener separate from the synchronous checks above. Reading
// .matches during a scroll or blur can suppress change on that query in Chromium.
matchMedia("print").addEventListener("change", ({ matches }) => {
  inPrintLayout = matches;
  if (matches) return printLinks();
  if (document.activeElement === document.body) printFocus?.focus({ preventScroll: true });
  printFocus = undefined;
  scrollTo({ top: readingPosition, behavior: "instant" });
});

function bindPrint(button, snapshot) {
  const label = button.querySelector("span");
  const initial = label.textContent;
  button.addEventListener("click", async () => {
    if (button.hasAttribute("aria-busy")) return;
    button.setAttribute("aria-busy", "true");
    try {
      // Capture the file name and image inputs together, before loading fonts.
      const { name, image } = snapshot();
      save(await image, `between-${name}.png`);
      label.textContent = initial;
    } catch {
      label.textContent = "Couldn’t save PNG. Try again";
    } finally {
      button.removeAttribute("aria-busy");
    }
  });
}
if (!document.createElement("canvas").getContext("2d")) {
  for (const id of ["save-print", "save-day", "save-months", "save-extra"]) get(id).hidden = true;
}
bindPrint(get("save-day"), () => {
  const state = data.state();
  const date = `${state.month}-${String(state.day).padStart(2, "0")}`;
  return { name: `${date}-${state.clock}`, image: dayPrint(state) };
});
bindPrint(get("save-print"), () => {
  const { a, b, step } = lab.state();
  const suffix = step === a.length ? "" : `-step-${step}`;
  return { name: `${a}-${b}${suffix}`, image: comparisonPrint(a, b, step) };
});
bindPrint(get("save-months"), () => {
  const [a, b] = compare.rows();
  if (compare.state().view === "departures") {
    return { name: `${a.month}-${b.month}-departures`, image: departurePrint(a, b) };
  }
  return { name: `${a.month}-${b.month}`, image: monthPrint(a, b) };
});
bindPrint(get("save-extra"), () => {
  const result = extra.result();
  const name = writeLink({ section: "extra", ...extra.state() }).slice(1).replaceAll("/", "-");
  return { name, image: extraPrint(result) };
});

function follow() {
  clearTimeout(timer);
  pending = undefined;
  for (const reset of clearShare.values()) reset();
  // The departures paragraph has its own native anchor, beyond the three
  // numbered record views. Center it between the same fixed endpoints.
  const target = location.hash === "#out" ? { section: "record", step: 3 } : readLink(location.hash);
  if (!target) return;
  if (target.section === "record") {
    // Each beat now occupies a screen. Start the tab order at this heading,
    // so Tab at #record/2 goes to the clocks instead of back to the lead.
    const heading = get("record").querySelectorAll(".beat :is(h1, h2)")[target.step];
    heading.tabIndex = -1;
    heading.focus({ preventScroll: true });
    story.go(target.step);
    rememberPosition();
    return;
  }
  if (target.section === "lab") {
    lab.set(target.a, target.b, target.step);
    mapHistory();
    if (target.step) {
      const heading = get("saved-heading");
      heading.focus({ preventScroll: true });
      const start = get("view-fields").offsetWidth ? heading : document.querySelector(".bench");
      start.scrollIntoView({ block: "start", behavior: "instant" });
      rememberPosition();
      return;
    }
  }
  if (target.section === "data") data.set(target.month, target.clock, target.day);
  if (target.section === "compare") compare.set(target.left, target.right, target.view);
  if (target.section === "extra") {
    extra.set(target.field, target.trace);
    mapHistory();
  }
  // A shared day or clock should land on that selection, past the month overview.
  const el = get(target.section === "data" ? "calendar" : target.section === "extra" ? "extra-heading" : target.section);
  el.focus({ preventScroll: true });
  const start = target.section === "lab" ? get("lab-heading") : el;
  start.scrollIntoView({ block: "start", behavior: "instant" });
  rememberPosition();
}
window.addEventListener("hashchange", follow);
document.fonts.ready.then(follow);
// A link to an already active experiment should restore it even after editing.
document.addEventListener("click", event => {
  if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  const anchor = event.target.closest("a");
  if (!anchor) return;
  flushLink(); // Back should restore the last edit, even during a burst.
  if (anchor.hash === location.hash && (anchor.hash === "#out" || readLink(anchor.hash))) follow();
});
document.addEventListener("visibilitychange", () => { if (document.hidden) flushLink(); });

for (const button of document.querySelectorAll("[data-share]")) {
  const section = button.dataset.share;
  const name = button.querySelector("span");
  const initial = name.textContent;
  let timer, fallback, version = 0;
  // A delayed clipboard prompt must not put an old link back after a new edit.
  function reset() {
    version++;
    clearTimeout(timer);
    fallback?.remove();
    if (name.textContent !== initial) name.textContent = initial;
  }
  clearShare.set(section, reset);
  button.addEventListener("click", async () => {
    reset();
    const attempt = version;
    const url = shareUrl(section);
    try {
      await navigator.clipboard.writeText(url);
      if (attempt !== version) return;
      name.textContent = "Link copied";
      timer = setTimeout(() => { name.textContent = initial; }, 2500);
    } catch {
      if (attempt !== version) return;
      const label = fallback = document.createElement("label");
      label.className = "share-fallback";
      label.textContent = "Copy this link:";
      const input = document.createElement("input");
      input.readOnly = true;
      input.value = url;
      label.append(input);
      button.parentElement.after(label);
      input.focus();
      input.select();
      input.onkeydown = event => {
        if (event.key === "Escape") {
          button.focus();
          label.remove();
        }
      };
    }
  });
}
