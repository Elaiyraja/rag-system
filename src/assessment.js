const symptomLabels = [
  ["abdominal", "Abdominal / stomach pain"],
  ["leg", "Leg pain"],
  ["headache", "Headache"],
  ["sleep", "Sleep difficulty"],
  ["fatigue", "Fatigue"],
  ["irregular", "Irregular periods"],
  ["periodPain", "Period-related pain"]
];

export function summarizePatientReportedSymptoms(data) {
  return symptomLabels
    .filter(([key]) => data[key] === true)
    .map(([, label]) => label);
}
