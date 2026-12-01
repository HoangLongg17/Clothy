import assert from "node:assert/strict";
import { test } from "node:test";
import { formatCm, measurementGuide, parseMeasurementTenths } from "../../src/lib/size-chart.mjs";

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
