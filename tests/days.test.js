import assert from "node:assert/strict";
import test from "node:test";
import cohort from "../data/cohort.json" with { type: "json" };
import { ceiling, clocks, dayReading, drawDays, sameColor } from "../src/days.js";

test("all 852 daily readings agree with their creation dates, clock totals and denominators", () => {
  let checked = 0;
  for (const { month, days } of cohort.months) {
    const [year, m] = month.split("-").map(Number);
    for (const day of days) {
      const when = new Date(Date.UTC(year, m - 1, day.day)).toLocaleDateString("en-US", {
        month: "long", day: "numeric", timeZone: "UTC",
      });
      for (const [key, n, caption] of [
        ["latest", 0, "had a later decision"],
        ["change", day.laterChange, "changed later"],
        ["score", day.bothHelpful, "were scored again"],
      ]) {
        assert.deepEqual(dayReading(month, day, clocks[key]), {
          when, count: `${n} of ${day.bothHelpful} ${caption}`, share: `${(n / day.bothHelpful * 100).toFixed(1)}%`,
        });
        checked++;
      }
    }
  }
  assert.equal(checked, 2_556);
});

test("each plot paints one mark per note in its own day, with the right clock and selection", () => {
  assert.equal(ceiling, 450);
  let marks = 0;
  const width = 1393, height = 405;
  for (const { days } of cohort.months) {
    const cell = width / days.length;
    for (const [key, clock] of Object.entries(clocks)) {
      const counts = days.map(() => ({ later: 0, total: 0 }));
      const selected = [];
      const ctx = {
        fillRect(x, y, w, h) {
          const i = Math.floor((x + w / 2) / cell);
          if (h === height) {
            assert.equal(w, cell);
            selected.push(i + 1);
            return;
          }
          assert.ok(x > i * cell && x + w < (i + 1) * cell);
          assert.ok(y > 0 && y + h < height);
          const bin = counts[i];
          if (this.fillStyle === clock.color) bin.later++;
          else assert.equal(this.fillStyle, sameColor);
          bin.total++;
          marks++;
        },
      };
      drawDays(ctx, width, height, days, clock, days.length);
      assert.deepEqual(selected, [days.length]);
      assert.deepEqual(counts, days.map(d => ({
        total: d.bothHelpful, later: key === "change" ? d.laterChange : key === "score" ? d.bothHelpful : 0,
      })));
    }
  }
  assert.equal(marks, 608_127);
});
