import assert from "node:assert/strict";
import { test } from "node:test";
import { formatCm, measurementGuide, parseMeasurementTenths } from "../../src/lib/size-chart.mjs";
import { sizeAdvice } from "../../src/lib/server/size-advice.mjs";

test("FR-09 · accepts both decimal separators and includes the two centimetre limits", () => {
  for (const [input, expected] of [["40", 400], ["40.0", 400], ["95,5", 955], [" 95.5 ", 955],
    ["199,9", 1999], ["200", 2000], ["200,0", 2000]]) {
    assert.equal(parseMeasurementTenths(input), expected, input);
  }
  assert.equal(formatCm(parseMeasurementTenths("95.5") / 10), "95,5");
  for (const input of ["", " ", "abc", "39", "39.9", "200,1", "95.50", "95,55", "95,", "9 5", "1e2",
    "95 cm", "+95", "95,5.2", null, ["95"]]) {
    assert.equal(parseMeasurementTenths(input), null, String(input));
  }
});

test("FR-09 · uses the instruction of the assigned chart and supplies guidance for older charts", () => {
  assert.deepEqual(measurementGuide({ measureType: "WAIST", instruction: " Cách đo riêng của mẫu quần. " }), {
    label: "Vòng eo", instruction: "Cách đo riêng của mẫu quần.",
  });
  assert.match(measurementGuide({ measureType: "CHEST" }).instruction, /ngực/);
  assert.match(measurementGuide({ measureType: "WAIST", instruction: " " }).instruction, /eo/);
});

test("FR-10 · intervals with decimal boundaries exclude each upper endpoint except the last", () => {
  const rows = [{ size: "XS", minCm: 73.1, maxCm: 78.3 }, { size: "S", minCm: 78.3, maxCm: 83.6 },
    { size: "L", minCm: 87.1, maxCm: 94.7 }];
  const product = { sizeChart: { rows }, variants: [] };
  for (const [measurement, size] of [["73", null], ["73.1", "XS"], ["78.2", "XS"], ["78,3", "S"],
    ["83.6", null], ["87", null], ["87.1", "L"], ["94.7", "L"], ["94.8", null]]) {
    assert.equal(sizeAdvice(product, parseMeasurementTenths(measurement)).size, size, measurement);
  }
});

test("FR-10 · an empty or ambiguous chart cannot produce a recommendation", () => {
  const m = { size: "M", minCm: 90, maxCm: 96 };
  for (const rows of [[], [m, { size: "L", minCm: 95, maxCm: 102 }], [m, { ...m, minCm: 96, maxCm: 102 }]]) {
    assert.equal(sizeAdvice({ sizeChart: { rows }, variants: [] }, 920).status, "CHART_UNAVAILABLE");
  }
});
