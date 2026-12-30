import cohort from "../data/cohort.json" with { type: "json" };
import { verifyHistory } from "./verify.js";

const september = cohort.months.find(entry => entry.month === "2024-09");
const fields = ["total", "firstHelpful", "bothHelpful", "laterChange", "samePair", "withinHour", "atLeastDay"];
const format = number => number.toLocaleString("en-US");
const bound = new WeakSet();

function comparison(counts) {
  if (counts.sha256 !== cohort.sha256) return "The ZIP’s SHA-256 does not match.";
  if (counts.rows !== cohort.rows) return "The archive row count does not match.";
  const differences = fields.filter(key => counts[key] !== september[key]);
  return differences.length
    ? `September counts differ: ${differences.join(", ")}.`
    : `SHA-256, ${format(cohort.rows)} archive rows and all seven September counts match, including ${format(september.laterChange)} later changes.`;
}

/** Mount once in the Method dialog. No verification runs on mount or file selection. */
export function bindChecks(container) {
  if (bound.has(container)) return;
  bound.add(container);
  container.innerHTML = `
    <p>Replay every H, R and N sequence of 1–9 steps in JavaScript. Compare the seven history fields with Python’s saved results using one SHA-256 digest per length.</p>
    <button type="button" id="run-checks">Run 29,523 checks</button>
    <p role="status" id="check-result"></p>
    <details id="digests" hidden>
      <summary>Digests by length</summary>
      <ol></ol>
    </details>
    <details id="recount">
      <summary>Recount the original ZIP</summary>
      <p>Use X’s full status history ZIP from 30 December 2026. Only notes created in September 2024 (UTC) are tallied. The file stays on this device.</p>
      <p><strong>Memory warning:</strong> the 200 MB ZIP needs several hundred MB of free memory to verify. Leave ample room or the tab may close.</p>
      <p><a target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer">Original ZIP on X</a> (link may expire 6 January 2027). A saved copy works offline.</p>
      <p>Expected: <span></span> bytes · SHA-256<code></code></p>
      <div class="zip-actions">
        <label>Choose ZIP<input type="file" accept=".zip,application/zip"></label>
        <button type="button" id="start-recount" disabled>Start recount</button>
        <button type="button" id="cancel-recount" hidden>Cancel</button>
      </div>
      <progress max="1" aria-label="Archive recount" hidden></progress>
      <p role="status" id="zip-result"></p>
    </details>`;
  const find = selector => container.querySelector(selector);
  const run = find("#run-checks");
  const result = find("#check-result");
  const digests = find("#digests");
  const list = find("ol");
  let controller;

  run.onclick = async () => {
    controller = new AbortController();
    const { signal } = controller;
    run.disabled = true;
    digests.hidden = true;
    digests.open = false;
    list.replaceChildren();
    result.textContent = "Replaying histories…";
    try {
      const report = await verifyHistory(({ tested, total }) => {
        result.textContent = `${format(tested)} of ${format(total)} histories replayed…`;
      }, signal);
      if (signal.aborted) return;
      for (const row of report.rows) {
        const item = document.createElement("li");
        item.textContent = `Length ${row.length} · ${format(row.count)} histories · ${row.matched ? "Match" : "Mismatch"}`;
        const hashes = document.createElement("code");
        hashes.textContent = `JS     ${row.digest}\nPython ${row.expected}`;
        item.append(hashes);
        list.append(item);
      }
      digests.hidden = false;
      result.textContent = `${format(report.tested)} histories replayed. ` + (report.matched
        ? "All nine JavaScript digests match Python’s."
        : "Digests differ. See the comparison by length.");
    } catch {
      if (!signal.aborted) result.textContent = "Checks failed. Use a secure browser context with Web Crypto.";
    } finally {
      if (!signal.aborted) {
        controller = null;
        run.disabled = false;
      }
    }
  };

  find("a").href = cohort.source;
  find("#recount span").textContent = format(cohort.bytes);
  find("#recount code").textContent = cohort.sha256;
  const input = find("input");
  const start = find("#start-recount");
  const cancel = find("#cancel-recount");
  const progress = find("progress");
  const status = find("#zip-result");
  let worker, url, reader;

  function stop(message) {
    const restoreFocus = document.activeElement === cancel;
    worker?.terminate();
    reader?.abort();
    reader = null;
    if (url) URL.revokeObjectURL(url);
    worker = url = null;
    input.disabled = false;
    start.disabled = !input.files.length;
    start.hidden = false;
    cancel.hidden = progress.hidden = true;
    progress.value = 0;
    status.textContent = message;
    if (restoreFocus && !start.disabled) start.focus();
  }

  input.onchange = () => {
    const file = input.files[0];
    if (file && file.size !== cohort.bytes) {
      input.value = "";
      stop(`Wrong size. Choose the complete ${format(cohort.bytes)}-byte ZIP.`);
    } else {
      stop(file ? "Size matches. Ready to recount." : "");
    }
  };
  cancel.onclick = () => stop("Recount cancelled.");
  start.onclick = () => {
    const file = input.files[0];
    if (worker || file?.size !== cohort.bytes) return;
    input.disabled = start.hidden = true;
    cancel.hidden = progress.hidden = false;
    cancel.focus();
    status.textContent = "Checking the ZIP’s SHA-256…";
    const failure = "Could not verify the ZIP. Check the snapshot and try a current browser with Web Crypto and raw deflate support.";
    try {
      url = URL.createObjectURL(new Blob([ARCHIVE_WORKER], { type: "text/javascript" }));
      const task = new Worker(url);
      worker = task;
      reader = new FileReader();
      reader.onerror = task.onerror = task.onmessageerror = () => {
        if (worker === task) stop(failure);
      };
      task.onmessage = ({ data }) => {
        if (worker !== task) return;
        if (data.counts) return stop(comparison(data.counts));
        if (data.error === "checksum") return stop("The ZIP’s SHA-256 does not match. Choose the original 30 December 2026 file.");
        if (data.error || !Number.isFinite(data.progress)) return stop(failure);
        progress.value = data.progress;
        if (data.progress > 0) status.textContent = `Reading archive and counting September notes… ${Math.round(data.progress * 100)}%`;
      };
      // A blob: worker on a file: page can't read a File in WebKit. Read it
      // asynchronously in the document, then move the buffer to the worker.
      reader.onload = ({ target }) => {
        if (worker !== task) return;
        reader = null;
        try {
          task.postMessage(target.result, [target.result]);
        } catch {
          stop(failure);
        }
      };
      reader.readAsArrayBuffer(file);
    } catch {
      stop(failure);
    }
  };
  container.closest("dialog").addEventListener("close", () => {
    if (controller) {
      controller.abort();
      controller = null;
      run.disabled = false;
      result.textContent = "";
    }
    input.value = "";
    stop("");
    find("#recount").open = digests.open = false;
  });
}
