import { bindChecks } from "./checks.js";
import { bindPull } from "./pull.js";
import { readLink, writeLink } from "./link.js";
import { bindData } from "./data.js";
import { bindLab } from "./lab.js";
import { comparisonPrint } from "./print.js";
import { save } from "./download.js";

const get = id => document.getElementById(id);
const reduced = matchMedia("(prefers-reduced-motion: reduce)");

// Minimum font size and text-only zoom can enlarge the print on a ticket
// without changing the viewport. Observe a sample that never changes layout.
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

function bindRecord() {
  const opening = get("record");
  const ticket = opening.querySelector(".artifact");
  const button = get("pull");
  const grip = button.querySelector(".grip span");
  const message = get("record-answer");
  const title = opening.querySelector(".discovery strong");
  const subtitle = opening.querySelector(".discovery span");
  const labels = ["Pull or tap", "Pull or tap again", "Fold back"];
  const result = "1,332 of 6,345 have a later status change. Under X’s published rules each left Helpful and returned at least once. Time away is unknown.";
  const examples = "Two invented histories: H H H R H has one return. H R H R H has two. H means Helpful; R means Needs More Ratings. Both save the same seven fields.";
  const finding = ["1,332 left and came back.", "An inference from X’s published scoring code."];
  const alternative = ["One return or two?", "Both examples save the same seven fields."];
  let frame, position = 0, second = false;

  function paint(p) {
    const n = Math.min(2, Math.max(0, p));
    position = n;
    opening.style.setProperty("--a", Math.min(1, n));
    opening.style.setProperty("--b", Math.max(0, n - 1));
    if (second !== (n > 1.52)) {
      second = !second;
      [title.textContent, subtitle.textContent] = second ? alternative : finding;
    }
  }

  function keepInView() {
    // Only scroll after a committed pull, never while the paper is in hand.
    const box = button.getBoundingClientRect();
    const viewport = window.visualViewport?.height ?? innerHeight;
    if (box.bottom > viewport && ticket.getBoundingClientRect().top < viewport) {
      const amount = Math.min(box.bottom - viewport + 20, Math.max(0, box.top - 14));
      if (amount > 0) window.scrollBy({ top: amount, behavior: reduced.matches ? "instant" : "smooth" });
    }
  }
  function settle(step, changed) {
    cancelAnimationFrame(frame);
    const start = performance.now();
    const from = position;
    const ms = Math.min(420, 140 + Math.abs(step - from) * 170);
    const complete = () => {
      if (changed && step > 0 && !ticket.classList.contains("held")) keepInView();
    };
    if (reduced.matches || Math.abs(from - step) < .002) {
      paint(step);
      // No animation to wait for. Keep a second key press from cancelling
      // the visibility adjustment for a stamp that just moved out of view.
      complete();
      return;
    }
    function next(now) {
      const t = Math.max(0, Math.min(1, (now - start) / ms));
      paint(from + (step - from) * (1 - (1 - t) ** 4));
      if (t < 1) frame = requestAnimationFrame(next);
      else complete();
    }
    frame = requestAnimationFrame(next);
  }

  opening.dataset.step = "0";
  return bindPull(button, {
    travel: () => 2 * opening.querySelector(".clue .reveal").offsetHeight,
    preview(p) {
      cancelAnimationFrame(frame);
      if (!reduced.matches) paint(p);
      ticket.classList.add("held");
    },
    commit(step) {
      ticket.classList.remove("held");
      const changed = step !== +opening.dataset.step;
      settle(step, changed);
      if (!changed) return;
      opening.dataset.step = step;
      remember({ section: "record", step });
      grip.textContent = labels[step];
      message.textContent = step === 0 ? "Folded. First decision and last recorded status: Helpful." :
        step === 1 ? result : `${result} ${examples}`;
      const link = opening.querySelector(".colophon a");
      link.lastChild.textContent = step === 2 ? "Test both histories" : "Explore the data";
      link.href = step === 2 ? "#lab/HHHRH/HRHRH" : "#data";
    },
  });
}

const method = get("method");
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

const record = bindRecord();
const data = bindData(remember);
const lab = bindLab(remember);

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
  if (target.section === "lab") lab.set(target.a, target.b);
  if (target.section === "data") data.set(target.month, target.clock, target.day);
  const el = get(target.section);
  el.focus({ preventScroll: true });
  el.scrollIntoView({ block: "start", behavior: "instant" });
  if (target.section === "record") record.set(target.step);
}
window.addEventListener("hashchange", follow);
document.fonts.ready.then(follow);
// A link to an already active experiment should restore it even after editing.
document.addEventListener("click", event => {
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
    const state = (section === "lab" ? lab : data).state();
    const url = document.querySelector('link[rel="canonical"]').href + writeLink({ section, ...state });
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
