const RESULT_COLUMNS = [
  "Place",
  "Name",
  "Sex",
  "BirthDate",
  "Age",
  "State",
  "Equipment",
  "Division",
  "BodyweightLbs",
  "WeightClassLbs",
  "Squat1Lbs",
  "Squat2Lbs",
  "Squat3Lbs",
  "Best3SquatLbs",
  "Bench1Lbs",
  "Bench2Lbs",
  "Bench3Lbs",
  "Bench4Lbs",
  "Best3BenchLbs",
  "Deadlift1Lbs",
  "Deadlift2Lbs",
  "Deadlift3Lbs",
  "Deadlift4Lbs",
  "Best3DeadliftLbs",
  "TotalLbs",
  "Event",
];

const MEET_COLUMNS = ["Federation", "Date", "MeetCountry", "MeetState", "MeetTown", "MeetName"];
const ATTEMPT_COLUMNS = RESULT_COLUMNS.filter((column) => /Squat|Bench|Deadlift/.test(column));
const LBS_COLUMNS = RESULT_COLUMNS.filter((column) => column.endsWith("Lbs"));
const BODYWEIGHT_CLASSES = [97, 105, 114, 123, 132, 148, 165, 181, 198, 220, 242, 275, 308];

const state = {
  files: [],
  results: [],
  meets: [],
  globalWarnings: [],
  edited: new Set(),
  activeTab: "results",
};

const els = {
  fileInput: document.getElementById("fileInput"),
  dropZone: document.getElementById("dropZone"),
  fileCount: document.getElementById("fileCount"),
  rowCount: document.getElementById("rowCount"),
  meetCount: document.getElementById("meetCount"),
  warningCount: document.getElementById("warningCount"),
  resultsTable: document.getElementById("resultsTable"),
  meetTable: document.getElementById("meetTable"),
  emptyState: document.getElementById("emptyState"),
  downloadResults: document.getElementById("downloadResults"),
  downloadMeet: document.getElementById("downloadMeet"),
  searchInput: document.getElementById("searchInput"),
  tabs: Array.from(document.querySelectorAll(".tab")),
  panes: {
    results: document.getElementById("resultsPane"),
    meet: document.getElementById("meetPane"),
  },
};

els.fileInput.addEventListener("change", () => loadFile(Array.from(els.fileInput.files || [])));

["dragenter", "dragover"].forEach((eventName) => {
  els.dropZone.addEventListener(eventName, (event) => {
    event.preventDefault();
    els.dropZone.classList.add("dragging");
  });
});

["dragleave", "drop"].forEach((eventName) => {
  els.dropZone.addEventListener(eventName, (event) => {
    event.preventDefault();
    els.dropZone.classList.remove("dragging");
  });
});

els.dropZone.addEventListener("drop", (event) => {
  const files = Array.from(event.dataTransfer.files || []);
  if (files.length) {
    loadFile(files);
  }
});

els.downloadResults.addEventListener("click", () => {
  downloadCsv(RESULT_COLUMNS, state.results, makeFileName("lifter-data"));
});

els.downloadMeet.addEventListener("click", () => {
  downloadCsv(MEET_COLUMNS, state.meets, makeFileName("meet-data"));
});

els.searchInput.addEventListener("input", applySearch);

els.tabs.forEach((tab) => {
  tab.addEventListener("click", () => setActiveTab(tab.dataset.tab));
});

async function loadFile(files) {
  const readableFiles = files.filter((file) => /\.(csv|txt)$/i.test(file.name));
  if (!readableFiles.length) {
    setGlobalWarning("No CSV or TXT files were selected.", "Choose an OpenLifter `.opl.csv` file and try again.");
    return;
  }

  resetState();
  const fileResult = await readFileAndConvert(readableFiles[0]);
  state.files.push(fileResult.name);
  state.results.push(...fileResult.results);
  state.meets.push(...fileResult.meets);
  state.globalWarnings.push(...fileResult.globalWarnings);

  addDuplicateNameWarnings();
  renderAll();
}

function readFileAndConvert(file) {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(convertCsvFile(String(reader.result || ""), file.name));
    reader.readAsText(file);
  });
}

function convertCsvFile(text, fileName) {
  const rows = parseCsv(text.replace(/^\uFEFF/, ""));
  const headerIndex = rows.findIndex((row) => row.some((cell) => clean(cell) !== ""));
  const header = headerIndex >= 0 ? rows[headerIndex].map(clean) : [];

  if (headerMatches(header, RESULT_COLUMNS)) {
    return convertSavedResultsFile(rows, headerIndex, fileName);
  }

  if (headerMatches(header, MEET_COLUMNS)) {
    return convertSavedMeetFile(rows, headerIndex, fileName);
  }

  return convertOpenLifterFile(text, fileName);
}

function headerMatches(header, columns) {
  return columns.every((column, index) => header[index] === column);
}

function convertSavedResultsFile(rows, headerIndex, fileName) {
  const results = rows
    .slice(headerIndex + 1)
    .filter((row) => row.some((cell) => clean(cell) !== ""))
    .map((row) => {
      const result = recordFromRow(RESULT_COLUMNS, row);
      RESULT_COLUMNS.forEach((column) => {
        result[column] = clean(result[column]);
      });
      addSavedResultWarnings(result);
      return result;
    });

  return {
    name: fileName,
    results,
    meets: [],
    globalWarnings: results.length ? [] : [`${fileName}: No lifter data rows were found.`],
  };
}

function convertSavedMeetFile(rows, headerIndex, fileName) {
  const meets = rows
    .slice(headerIndex + 1)
    .filter((row) => row.some((cell) => clean(cell) !== ""))
    .map((row) => {
      const meet = recordFromRow(MEET_COLUMNS, row);
      MEET_COLUMNS.forEach((column) => {
        meet[column] = clean(meet[column]);
      });
      return meet;
    });

  return {
    name: fileName,
    results: [],
    meets,
    globalWarnings: meets.length ? [] : [`${fileName}: No meet data rows were found.`],
  };
}

function convertOpenLifterFile(text, fileName) {
  const rows = parseCsv(text.replace(/^\uFEFF/, ""));
  const globalWarnings = [];
  const meetHeaderIndex = rows.findIndex((row) => clean(row[0]) === "Federation");
  const resultHeaderIndex = rows.findIndex((row) => clean(row[0]) === "Place");

  if (meetHeaderIndex === -1 || resultHeaderIndex === -1) {
    return {
      name: fileName,
      meets: [],
      results: [],
      globalWarnings: [`${fileName}: This does not look like an OpenLifter OPL Format v1 file.`],
    };
  }

  const meetHeader = rows[meetHeaderIndex].map(clean);
  const meetData = nextDataRow(rows, meetHeaderIndex + 1, resultHeaderIndex);
  const meetRaw = recordFromRow(meetHeader, meetData || []);
  const meet = convertMeet(meetRaw);

  if (!meetData) {
    globalWarnings.push(`${fileName}: The meet data section was found, but its data row is missing.`);
    MEET_COLUMNS.forEach((column) => addCellWarning(meet, column, "The meet data row is missing in the source file."));
  }

  const sourceColumns = rows[resultHeaderIndex].map(clean);
  const dataRows = rows.slice(resultHeaderIndex + 1).filter((row) => row.some((cell) => clean(cell) !== ""));
  const results = dataRows.map((row, index) => {
    const raw = recordFromRow(sourceColumns, row);
    return convertResult(raw, meet, fileName, index + 1);
  });

  return { name: fileName, meets: [meet], results, globalWarnings };
}

function convertMeet(raw) {
  const meet = emptyRecord(MEET_COLUMNS);
  meet.Federation = normalizeFederation(raw.Federation);
  meet.Date = stripLeadingApostrophe(raw.Date);
  meet.MeetCountry = normalizeCountry(raw.MeetCountry);
  meet.MeetState = clean(raw.MeetState);
  meet.MeetTown = clean(raw.MeetTown);
  meet.MeetName = normalizeMeetName(raw.MeetName);
  return meet;
}

function convertResult(raw, meet, fileName, sourceRow) {
  const result = emptyRecord(RESULT_COLUMNS);

  RESULT_COLUMNS.forEach((column) => {
    if (column !== "TotalLbs") {
      result[column] = clean(raw[column]);
    }
  });

  result.BirthDate = stripLeadingApostrophe(raw.BirthDate);
  result.Age = normalizeAge(raw.Age, result.BirthDate, meet.Date, result);
  result.Equipment = normalizeEquipment(raw.Equipment, raw.Event);
  result.Division = normalizeDivision(raw.Division, raw.Sex);
  result.BodyweightLbs = normalizeBodyweight(raw.BodyweightLbs);
  result.WeightClassLbs = normalizeWeightClass(raw.WeightClassLbs, result.BodyweightLbs);

  ATTEMPT_COLUMNS.forEach((column) => {
    result[column] = normalizeLiftValue(raw[column]);
  });

  result.TotalLbs = normalizeTotal(raw.TotalLbs);
  result.Event = clean(raw.Event);

  if (!result.BodyweightLbs) {
    addCellWarning(result, "BodyweightLbs", "Bodyweight is blank in the source file.");
    addCellWarning(result, "WeightClassLbs", "Weight class may need review because bodyweight is blank.");
  }

  return result;
}

function addSavedResultWarnings(result) {
  if (!result.BodyweightLbs) {
    addCellWarning(result, "BodyweightLbs", "Bodyweight is blank.");
    addCellWarning(result, "WeightClassLbs", "Weight class may need review because bodyweight is blank.");
  }
}

function normalizeAge(rawAge, birthDate, meetDate, result) {
  const cleanedAge = clean(rawAge);
  const computed = calculateAge(birthDate, meetDate);
  if (computed === "") {
    return cleanedAge;
  }

  if (cleanedAge !== "" && Number(cleanedAge) !== computed) {
    addCellWarning(result, "Age", `Age was changed from ${cleanedAge} to ${computed} based on birth date and meet date.`);
  }

  return String(computed);
}

function calculateAge(birthDate, meetDate) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(birthDate) || !/^\d{4}-\d{2}-\d{2}$/.test(meetDate)) {
    return "";
  }

  const birthParts = birthDate.split("-").map(Number);
  const meetParts = meetDate.split("-").map(Number);
  let age = meetParts[0] - birthParts[0];
  if (meetParts[1] < birthParts[1] || (meetParts[1] === birthParts[1] && meetParts[2] < birthParts[2])) {
    age -= 1;
  }
  return age >= 0 && age < 120 ? age : "";
}

function normalizeFederation(value) {
  const cleaned = clean(value);
  const known = {
    "Southern Powerlifting Federation": "SPF",
  };
  if (known[cleaned]) {
    return known[cleaned];
  }
  const words = cleaned.match(/[A-Za-z]+/g) || [];
  return words.length > 1 ? words.map((word) => word[0]).join("").toUpperCase() : cleaned;
}

function normalizeCountry(value) {
  const cleaned = clean(value);
  const known = {
    "United States": "USA",
    "United States of America": "USA",
  };
  return known[cleaned] || cleaned;
}

function normalizeMeetName(value) {
  let name = clean(value);
  name = name.replace(/\b\d{4}\b/g, " ");
  name = name.replace(/\bSPF\b/gi, " ");
  name = name.replace(/\bDrug[- ]?tested\b/gi, " ");
  name = name.replace(/\bUntested\b/gi, " ");
  name = name.replace(/\bTested\b/gi, " ");
  name = name.replace(/\bPlatform\s*\d+\b/gi, " ");
  name = name.replace(/\s+/g, " ").trim();
  return name || clean(value);
}

function normalizeEquipment(value, event) {
  const cleaned = clean(value);
  const normalizedEvent = clean(event).toUpperCase();
  if ((normalizedEvent === "B" || normalizedEvent === "BD") && /^(Sleeves|Wraps)$/i.test(cleaned)) {
    return "Bare";
  }
  return capitalizeKnown(cleaned, {
    bare: "Bare",
    sleeves: "Sleeves",
    wraps: "Wraps",
    "single-ply": "Single-ply",
    "multi-ply": "Multi-ply",
    unlimited: "Unlimited",
  });
}

function normalizeDivision(value, sex) {
  const cleaned = clean(value);
  if (/^adaptive$/i.test(cleaned)) {
    return "Adaptive";
  }
  if (/^G\d+\+$/i.test(cleaned)) {
    return `${clean(sex).toUpperCase() === "F" ? "F" : "M"}${cleaned.slice(1)}`;
  }
  return cleaned;
}

function normalizeBodyweight(value) {
  const cleaned = clean(value);
  if (cleaned === "") {
    return "";
  }
  const number = Number(cleaned);
  return Number.isFinite(number) ? String(Math.round(number)) : cleaned;
}

function normalizeWeightClass(sourceClass, bodyweight) {
  const body = Number(bodyweight);
  if (Number.isFinite(body) && body > 0) {
    const found = BODYWEIGHT_CLASSES.find((weightClass) => body <= weightClass);
    return found ? String(found) : "308+";
  }

  const cleaned = clean(sourceClass);
  return cleaned === "242+" ? "308+" : cleaned;
}

function normalizeLiftValue(value) {
  const cleaned = clean(value);
  if (cleaned === "") {
    return "";
  }

  const number = Number(cleaned);
  if (!Number.isFinite(number)) {
    return cleaned;
  }

  return String(Math.round(number));
}

function normalizeTotal(value) {
  const cleaned = clean(value);
  if (cleaned === "") {
    return "";
  }

  const number = Number(cleaned);
  return Number.isFinite(number) ? String(Math.round(number)) : cleaned;
}

function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = "";
  let inQuotes = false;

  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    const next = text[index + 1];

    if (char === '"') {
      if (inQuotes && next === '"') {
        field += '"';
        index += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (char === "," && !inQuotes) {
      row.push(field);
      field = "";
    } else if ((char === "\n" || char === "\r") && !inQuotes) {
      if (char === "\r" && next === "\n") {
        index += 1;
      }
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else {
      field += char;
    }
  }

  if (field !== "" || row.length) {
    row.push(field);
    rows.push(row);
  }

  return rows;
}

function formatCsv(columns, rows) {
  const activeRows = rows.filter((row) => !row.__removed);
  return [columns, ...activeRows.map((row) => columns.map((column) => row[column] ?? ""))]
    .map((row) => row.map(escapeCsvCell).join(","))
    .join("\r\n");
}

function escapeCsvCell(value) {
  const text = String(value ?? "");
  if (/[",\r\n]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

function recordFromRow(columns, row) {
  return columns.reduce((record, column, index) => {
    record[column] = row[index] ?? "";
    return record;
  }, {});
}

function nextDataRow(rows, start, end) {
  for (let index = start; index < end; index += 1) {
    if (rows[index].some((cell) => clean(cell) !== "")) {
      return rows[index];
    }
  }
  return null;
}

function emptyRecord(columns) {
  return columns.reduce((record, column) => {
    record[column] = "";
    return record;
  }, {});
}

function clean(value) {
  return String(value ?? "").trim();
}

function stripLeadingApostrophe(value) {
  return clean(value).replace(/^'/, "");
}

function capitalizeKnown(value, map) {
  return map[value.toLowerCase()] || value;
}

function addCellWarning(row, column, detail) {
  if (!row.__warnings) {
    Object.defineProperty(row, "__warnings", {
      value: {},
      enumerable: false,
      writable: true,
    });
  }

  if (!row.__warnings[column]) {
    row.__warnings[column] = [];
  }

  if (!row.__warnings[column].includes(detail)) {
    row.__warnings[column].push(detail);
  }
}

function addDuplicateNameWarnings() {
  const rowsByName = state.results.reduce((acc, row) => {
    const name = clean(row.Name).replace(/\s+#\d+$/, "");
    if (name) {
      if (!acc.has(name)) {
        acc.set(name, []);
      }
      acc.get(name).push(row);
    }
    return acc;
  }, new Map());

  rowsByName.forEach((rows, name) => {
    const rowsByEntry = rows.reduce((acc, row) => {
      const entryKey = duplicateEntryKey(row);
      if (!acc.has(entryKey)) {
        acc.set(entryKey, []);
      }
      acc.get(entryKey).push(row);
      return acc;
    }, new Map());

    rowsByEntry.forEach((matchingRows) => {
      if (matchingRows.length > 1) {
        matchingRows.forEach((row) => {
          addCellWarning(row, "Name", `${matchingRows.length} rows use this name with the same entry details. Confirm whether each one should have the same numbered suffix.`);
        });
      }
    });
  });
}

function duplicateEntryKey(row) {
  return [
    "Sex",
    "BirthDate",
    "Age",
    "State",
    "Equipment",
    "Division",
    "BodyweightLbs",
    "WeightClassLbs",
    "Event",
  ]
    .map((column) => clean(row[column]).toLowerCase())
    .join("|");
}

function setGlobalWarning(title, detail) {
  resetState();
  state.globalWarnings.push(`${title} ${detail}`);
  renderAll();
}

function resetState() {
  state.files = [];
  state.results = [];
  state.meets = [];
  state.globalWarnings = [];
  state.edited = new Set();
  els.searchInput.value = "";
}

function renderAll() {
  renderMetrics();
  renderTable(els.resultsTable, RESULT_COLUMNS, state.results, "results");
  renderTable(els.meetTable, MEET_COLUMNS, state.meets, "meets");
  applySearch();

  els.emptyState.querySelector("h2").textContent = "No file loaded yet";
  els.emptyState.querySelector("p").textContent = "Start by choosing an OpenLifter CSV. The converted result will appear here before anything is saved.";
  const hasData = state.results.length > 0 || state.meets.length > 0;
  els.emptyState.hidden = hasData || state.globalWarnings.length > 0;
  els.emptyState.classList.toggle("is-hidden", els.emptyState.hidden);
  if (!hasData && state.globalWarnings.length > 0) {
    els.emptyState.hidden = false;
    els.emptyState.classList.remove("is-hidden");
    els.emptyState.querySelector("h2").textContent = "Could not load that file";
    els.emptyState.querySelector("p").textContent = state.globalWarnings.join(" ");
  }
  els.downloadResults.disabled = activeRows(state.results).length === 0;
  els.downloadMeet.disabled = activeRows(state.meets).length === 0;
}

function renderMetrics() {
  els.fileCount.textContent = String(state.files.length);
  els.rowCount.textContent = String(activeRows(state.results).length);
  els.meetCount.textContent = String(activeRows(state.meets).length);
  els.warningCount.textContent = String(countCellWarnings() + state.globalWarnings.length);
}

function countCellWarnings() {
  return [...state.results, ...state.meets].reduce((total, row) => {
    if (row.__removed || !row.__warnings) {
      return total;
    }
    return total + Object.values(row.__warnings).reduce((sum, warnings) => sum + warnings.length, 0);
  }, 0);
}

function activeRows(rows) {
  return rows.filter((row) => !row.__removed);
}

function renderTable(table, columns, rows, collectionName) {
  table.innerHTML = "";
  if (!rows.length) {
    return;
  }

  const thead = document.createElement("thead");
  const headRow = document.createElement("tr");
  ["#", "Remove", ...columns].forEach((column) => {
    const th = document.createElement("th");
    th.textContent = column;
    headRow.append(th);
  });
  thead.append(headRow);

  const tbody = document.createElement("tbody");
  rows.forEach((row, rowIndex) => {
    const tr = document.createElement("tr");
    tr.classList.toggle("removed-row", Boolean(row.__removed));
    tr.dataset.search = columns.map((column) => row[column]).join(" ").toLowerCase();

    const numberCell = document.createElement("td");
    numberCell.textContent = String(rowIndex + 1);
    tr.append(numberCell);

    const removeCell = document.createElement("td");
    removeCell.className = "row-action-cell";
    const removeButton = document.createElement("button");
    removeButton.type = "button";
    removeButton.className = row.__removed ? "restore-row" : "remove-row";
    removeButton.textContent = row.__removed ? "Restore" : "Remove";
    removeButton.setAttribute("aria-label", `${row.__removed ? "Restore" : "Remove"} row ${rowIndex + 1}`);
    removeButton.addEventListener("click", () => toggleRowRemoved(collectionName, rowIndex));
    removeCell.append(removeButton);
    tr.append(removeCell);

    columns.forEach((column) => {
      const td = document.createElement("td");
      td.textContent = row[column] ?? "";
      td.contentEditable = row.__removed ? "false" : "true";
      td.spellcheck = false;
      td.dataset.collection = collectionName;
      td.dataset.row = String(rowIndex);
      td.dataset.column = column;
      applyCellStatus(td, row, column);
      td.addEventListener("input", handleCellEdit);
      tr.append(td);
    });

    tbody.append(tr);
  });

  table.append(thead, tbody);
}

function toggleRowRemoved(collectionName, rowIndex) {
  const rows = collectionName === "meets" ? state.meets : state.results;
  const row = rows[rowIndex];
  if (!row) {
    return;
  }

  row.__removed = !row.__removed;
  renderAll();
}

function handleCellEdit(event) {
  const cell = event.currentTarget;
  const collection = cell.dataset.collection === "meets" ? state.meets : state.results;
  const row = collection[Number(cell.dataset.row)];
  const column = cell.dataset.column;
  row[column] = cell.textContent.trim();
  cell.classList.add("changed");
  state.edited.add(`${cell.dataset.collection}:${cell.dataset.row}:${column}`);
  if (row.__warnings?.[column]) {
    delete row.__warnings[column];
    renderMetrics();
  }
  applyCellStatus(cell, row, column);

  const tr = cell.closest("tr");
  if (tr) {
    const columns = cell.dataset.collection === "meets" ? MEET_COLUMNS : RESULT_COLUMNS;
    tr.dataset.search = columns.map((columnName) => row[columnName]).join(" ").toLowerCase();
  }
}

function applyCellStatus(cell, row, column) {
  const messages = [];
  cell.classList.remove("warning-cell");
  cell.classList.remove("failed-lift-cell");
  cell.removeAttribute("title");
  cell.removeAttribute("data-status");
  cell.removeAttribute("data-warning");
  cell.removeAttribute("data-failed-lift");
  cell.removeAttribute("aria-label");

  if (row.__warnings?.[column]?.length) {
    const warningText = row.__warnings[column].join(" ");
    messages.push(warningText);
    cell.classList.add("warning-cell");
    cell.dataset.warning = warningText;
  }

  if (isFailedLiftValue(column, row[column])) {
    const failedText = "Failed lift";
    messages.push(failedText);
    cell.classList.add("failed-lift-cell");
    cell.dataset.failedLift = failedText;
  }

  if (messages.length) {
    const label = messages.join(" ");
    cell.title = label;
    cell.dataset.status = label;
    cell.setAttribute("aria-label", `${column}: ${label}`);
  }
}

function isFailedLiftValue(column, value) {
  if (!LBS_COLUMNS.includes(column)) {
    return false;
  }

  const number = Number(value);
  return Number.isFinite(number) && number < 0;
}

function setActiveTab(tabName) {
  state.activeTab = tabName;
  els.tabs.forEach((tab) => {
    const isActive = tab.dataset.tab === tabName;
    tab.classList.toggle("active", isActive);
    tab.setAttribute("aria-selected", String(isActive));
  });

  Object.entries(els.panes).forEach(([name, pane]) => {
    const isActive = name === tabName;
    pane.hidden = !isActive;
    pane.classList.toggle("active", isActive);
  });
}

function applySearch() {
  const query = els.searchInput.value.trim().toLowerCase();
  [els.resultsTable, els.meetTable].forEach((table) => {
    table.querySelectorAll("tbody tr").forEach((row) => {
      row.classList.toggle("hidden", query !== "" && !row.dataset.search.includes(query));
    });
  });
}

function downloadCsv(columns, rows, fileName) {
  const csv = formatCsv(columns, rows);
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

function makeFileName(kind) {
  const firstMeet = state.meets[0] || {};
  const date = (firstMeet.Date || "converted").replace(/[^\d-]/g, "");
  const name = (firstMeet.MeetName || "openlifter").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return `${date}-${name || "openlifter"}-${kind}.csv`;
}
