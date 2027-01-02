// Shared by the build (the script-free figure), the live comparison and the
// daily chart. The dates are creation months in UTC, even west of Greenwich.
export const number = n => n.toLocaleString("en-US");
export const percent = (n, total) => `${(n / total * 100).toFixed(1)}%`;
const names = size => new Intl.DateTimeFormat("en-US", { month: size, year: "numeric", timeZone: "UTC" });
const full = names("long"), short = names("short");
export const monthName = (month, size = "long") =>
  (size === "short" ? short : full).format(new Date(`${month}-01T00:00:00Z`));

function reading({ month }, n, total) {
  return {
    month: monthName(month), n, total, rate: n / total,
    share: percent(n, total), count: `${number(n)} of ${number(total)}`,
  };
}

function pair([left, right], heading, group) {
  // A small real difference can disappear when both percentages are
  // rounded to tenths. Never subtract the printed values or imply a tie.
  const difference = 100 * Math.abs(right.rate - left.rate);
  const rounded = difference.toFixed(1);
  const gap = difference === 0 ? "Equal shares"
    : difference < .1 ? "Less than 0.1 percentage point apart"
    : `${rounded} percentage ${rounded === "1.0" ? "point" : "points"} apart`;
  return { left, right, difference, gap, heading, group };
}

export function compareMonths(a, b) {
  return {
    end: pair([a, b].map(m => reading(m, m.bothHelpful, m.firstHelpful)),
      "Ended Helpful", "Of notes first rated Helpful"),
    return: pair([a, b].map(m => reading(m, m.laterChange, m.bothHelpful)),
      "Inferred returns", "Of those with Helpful at both ends"),
  };
}

// Ending elsewhere and returning to a Helpful endpoint are disjoint. A note
// may have made many trips, but it contributes at most once to the bound.
export function departures({ firstHelpful, bothHelpful, laterChange }) {
  return firstHelpful - bothHelpful + laterChange;
}

export function compareDepartures(a, b) {
  return pair([a, b].map(m => {
    const out = m.firstHelpful - m.bothHelpful;
    const back = m.laterChange;
    const same = m.bothHelpful - back;
    return { ...reading(m, departures(m), m.firstHelpful), out, back, same };
  }), "Left at least once", "Minimum share of all notes first rated Helpful");
}

// Show the fractions behind the chart. Four places distinguish even the
// closest pair in this export. The gap still uses the original fractions.
function calculation({ heading, left, right, difference }, kind) {
  function share({ month, n, total, rate }) {
    return `<div><dt>${month}</dt><dd><span>${number(n)} ÷ ${number(total)}</span> <b>${(100 * rate).toFixed(4)}%</b></dd></div>`;
  }
  const gap = difference.toFixed(4);
  return `<div class="calculation" data-measure="${kind}">
    <h4>${heading}</h4>
    <dl>${share(left)}${share(right)}
      <div><dt>Difference</dt><dd><b>${gap}</b> percentage ${gap === "1.0000" ? "point" : "points"}</dd></div>
    </dl>
  </div>`;
}

// Keep the drawing and its workings on the same readings, including in the
// script-free edition that shows both questions at once.
export function comparisonView(a, b, view) {
  if (view === "departures") {
    const measure = compareDepartures(a, b);
    return { chart: departureFigure(a, b, measure), math: calculation(measure, "departures") };
  }
  const pair = compareMonths(a, b);
  return { chart: monthFigure(pair), math: calculation(pair.end, "end") + calculation(pair.return, "returns") };
}

// The same column order drives the plain HTML and the interactive table.
// Sort on the underlying ratios, even when the displayed tenths coincide.
export const columns = [
  { label: "Written", value: m => m.month },
  { label: "Return %", rate: true, value: m => m.laterChange / m.bothHelpful,
    description: "Share with an inferred return among notes with Helpful at both ends." },
  { label: "Min. left %", rate: true, value: m => departures(m) / m.firstHelpful,
    description: "Minimum share that left Helpful among notes first rated Helpful." },
  { label: "Returned", value: m => m.laterChange, description: "Inferred returns with Helpful at both ends." },
  { label: "Min. left", value: departures, description: "Minimum number of notes that left Helpful at least once." },
  { label: "Both Helpful", value: m => m.bothHelpful },
  { label: "First Helpful", value: m => m.firstHelpful },
  { label: "All notes", value: m => m.total },
];

function measureCopy({ heading, group, gap }, hint = "") {
  return `<div class="measure-copy">
    <h4>${heading}</h4>
    <p>${group}</p>
    <b>${gap}</b>${hint}
  </div>`;
}

/** Only formatted dates and numbers from the embedded aggregates enter this markup. */
function monthFigure(pair) {
  function measure(key) {
    const { left, right } = pair[key];
    // Both lines use one scale from 0% to 100%. The top half holds the
    // endpoint shares, the lower half the inferred returns.
    const y = d => 100 * ((key === "end" ? 2 : 1) - 2 * d.rate);
    function reading(d) {
      return `<p class="pair-value" style="--y:${y(d)}%"><span class="visually-hidden">${d.month}: </span><strong>${d.share}</strong> <span>${d.count}</span></p>`;
    }
    return `<div class="measure measure-${key}">
      ${measureCopy(pair[key])}
      <div class="slope">
        ${reading(left)}
        <svg aria-hidden="true"><line x1="0" x2="100%" y1="${y(left)}%" y2="${y(right)}%"/></svg>
        ${reading(right)}
      </div>
    </div>`;
  }
  return measure("end") + measure("return");
}

export const outcomes = {
  out: "Ended on another status",
  back: "Returned and ended Helpful",
  same: "No later change detected",
};

// The three widths along the base are exact proportions. The curves joining
// them to the common starting point are texture, not individual histories.
export function bands({ out, n, total }) {
  const ends = [0, 1000 * out / total, 1000 * n / total, 1000];
  return Object.keys(outcomes).map((key, i) => {
    const start = ends[i], end = ends[i + 1];
    const curve = x => `M500 0C500 126 ${x} 96 ${x} 280`;
    const ribs = Math.round((end - start) / 7);
    const paths = ["", ""];
    for (let j = 0; j < ribs; j++) paths[j % 2] += curve(Math.round(start + (end - start) * (j + .5) / ribs));
    return { key, start, end, paths };
  });
}

function fan(d) {
  return `<div class="departure-value">
    <span class="visually-hidden">${d.month}: </span><strong>${d.share}</strong> <span>${d.count}</span>
    <svg aria-hidden="true" viewBox="0 0 1000 300" preserveAspectRatio="none">
      ${bands(d).map(({ key, start, end, paths }) =>
        `<g class="${key}"><path d="${paths[0]}"/><path class="detail" d="${paths[1]}"/><path class="base" d="M${start} 290H${end}"/></g>`).join("")}
      <circle cx="500" cy="0" r="8"/>
    </svg>
  </div>`;
}

function departureFigure(a, b, measure) {
  const { left, right } = measure;
  const row = (key, label) => `<tr class="${key}"><th scope="row">${label}</th>
    <td>${number(left[key])}</td><td>${number(right[key])}</td></tr>`;
  return `<div class="departures">
    <div class="measure">${measureCopy(measure, '<p class="width-note">The width at the base shows each group’s share.</p>')}
      <div class="twins">${fan(left)}${fan(right)}</div>
    </div>
    <table class="outcomes">
      <caption class="visually-hidden">Notes first rated Helpful, counted once each</caption>
      <colgroup><col><col><col></colgroup>
      <thead><tr><th scope="col">First rated Helpful</th>
        <th scope="col">${monthName(a.month, "short")}</th><th scope="col">${monthName(b.month, "short")}</th>
      </tr></thead>
      <tbody>${row("out", outcomes.out)}${row("back", outcomes.back)}
        ${row("n", "At least this many left")}${row("same", outcomes.same)}</tbody>
    </table>
    <p class="outcome-note">Add the first two groups. A note that ended on Needs More Ratings or Not Helpful counts once, even if it returned earlier.</p>
  </div>`;
}
