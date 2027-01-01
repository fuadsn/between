import cohort from "../data/cohort.json" with { type: "json" };
import { departureFigure, monthFigure, monthName } from "./months.js";
import { writeLink } from "./link.js";

const { months } = cohort;
const get = id => document.getElementById(id);

export function bindCompare(edited) {
  const selectors = [...get("compare").querySelectorAll("select")];
  const [first, second] = selectors;
  const views = get("compare-views");
  let rows;
  const state = () => ({ left: first.value, right: second.value, view: views.querySelector(":checked").value });
  for (const select of selectors) {
    select.replaceChildren(...months.map(({ month }) => new Option(monthName(month), month)));
  }

  function set(left, right, view = "returns") {
    const departures = view === "departures";
    get(`view-${view}`).checked = true;
    rows = [left, right].map(key => months.find(row => row.month === key));
    selectors.forEach((select, i) => {
      const { month } = rows[i];
      select.value = month;
      for (const option of select.options) option.disabled = option.value === (i ? left : right);
      select.parentElement.querySelector(".full-name").textContent = monthName(month);
      select.parentElement.querySelector(".short-name").textContent = monthName(month, "short");
      const link = get(i ? "right-days" : "left-days");
      link.href = writeLink({ section: "data", month });
      link.textContent = `${monthName(month, "short")}${departures ? " returns" : ""} by day`;
    });
    get("month-pair").innerHTML = departures ? departureFigure(...rows) : monthFigure(...rows);
  }

  function change(left, right) {
    const { view } = state();
    set(left, right, view);
    edited({ section: "compare", left, right, view });
  }
  for (const select of selectors) select.onchange = () => change(first.value, second.value);
  views.onchange = () => change(first.value, second.value);
  get("swap-months").onclick = () => change(second.value, first.value);
  set("2024-09", "2024-12");
  return { state, set, rows: () => rows };
}
