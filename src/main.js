import { bindChecks } from "./checks.js";
import { bindStory } from "./story.js";
import { readLink, writeLink } from "./link.js";
import { bindData } from "./data.js";
import { bindLab } from "./lab.js";
import { comparisonPrint } from "./print.js";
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

// Replace the current entry when a reader changes a selection. Back still
// returns to the preceding section, even after trying many different paths.
function remember(state) {
  const hash = writeLink(state);
  clearShare.get(state.section)?.();
  if (hash === location.hash) return;
  try {
    history.replaceState(null, "", hash);
  } catch {
    // Some local file viewers prohibit changing a URL. Copy link still works.
  }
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
const lab = bindLab(remember);

// Tab may expose a sliver of a radio or leave the ZIP chooser behind the
// sticky header. After native focus scrolling, reveal the visible choice and
// its reading. Keep the scroll inside the dialog while it's open.
function revealControl({ target }) {
  if (!target.matches(":is(a,button,summary,input,select):focus-visible")) return;
  requestAnimationFrame(() => {
    if (target !== document.activeElement) return;
    const dialog = target.closest("dialog");
    const header = dialog?.querySelector("header").getBoundingClientRect().bottom ?? 0;
    const group = target.closest(".clocks, [role=radiogroup], .plot, .zip-actions label") ?? target;
    const reading = target.id === "day" ? get("day-result") : target.id === "arch" ? get("skyline").querySelector(".peek") : group;
    const top = group.getBoundingClientRect().top - header - 8;
    const bottom = reading.getBoundingClientRect().bottom - innerHeight + 8;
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
  const state = (section === "lab" ? lab : data).state();
  return site + writeLink({ section, ...state });
}

function printLinks() {
  for (const section of ["lab", "data"]) {
    const link = get(`print-${section}`);
    link.href = shareUrl(section);
    link.textContent = link.href.slice("https://".length);
  }
}

// The print layout is shorter. Browsers can clamp scrollY to the last print
// page before the media change fires. Remember the last *painted* screen
// position; Chromium can dispatch that clamp's scroll event upon returning.
const printMedia = matchMedia("print");
let readingPosition = scrollY;
function rememberPosition() {
  if (!printMedia.matches) readingPosition = scrollY;
}
window.addEventListener("beforeprint", () => {
  rememberPosition();
  printLinks();
});
window.addEventListener("scroll", () => {
  requestAnimationFrame(rememberPosition);
}, { passive: true });
printMedia.addEventListener("change", () => {
  if (printMedia.matches) printLinks();
  else scrollTo({ top: readingPosition, behavior: "instant" });
});

const printButton = get("save-print");
printButton.addEventListener("click", async () => {
  if (printButton.hasAttribute("aria-busy")) return;
  const { a, b } = lab.state();
  printButton.setAttribute("aria-busy", "true");
  const label = printButton.querySelector("span");
  try {
    save(await comparisonPrint(a, b), `between-${a}-${b}.png`);
    label.textContent = "Save as PNG";
  } catch {
    label.textContent = "Couldn’t save PNG. Try again";
  } finally {
    printButton.removeAttribute("aria-busy");
  }
});

function follow() {
  for (const reset of clearShare.values()) reset();
  const target = readLink(location.hash);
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
  if (target.section === "lab") lab.set(target.a, target.b);
  if (target.section === "data") data.set(target.month, target.clock, target.day);
  // A shared day or clock should land on that selection, past the month overview.
  const el = get(target.section === "data" ? "calendar" : target.section);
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
  if (anchor && anchor.hash === location.hash && readLink(anchor.hash)) follow();
});

for (const button of document.querySelectorAll("[data-share]")) {
  const section = button.dataset.share;
  const chapter = get(section);
  const name = button.querySelector("span");
  const initial = name.textContent;
  let timer, version = 0;
  // A delayed clipboard prompt must not put an old link back after a new edit.
  function reset() {
    version++;
    clearTimeout(timer);
    chapter.querySelector(".share-fallback")?.remove();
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
      const label = document.createElement("label");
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
