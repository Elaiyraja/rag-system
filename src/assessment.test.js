import test from "node:test";
import assert from "node:assert/strict";
import {summarizePatientReportedSymptoms} from "./assessment.js";

test("summarizes only symptoms explicitly reported by the patient", () => {
  const result = summarizePatientReportedSymptoms({
    abdominal:true,
    leg:false,
    headache:true,
    sleep:false,
    fatigue:false,
    irregular:false,
    periodPain:true,
    severe:"yes",
    breathing:"yes",
    pain:10
  });

  assert.deepEqual(result, [
    "Abdominal / stomach pain",
    "Headache",
    "Period-related pain"
  ]);
});
