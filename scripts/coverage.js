/*
 * This file is part of email-log-parser
 *
 * Copyright (c) 2026 Crisp IM SAS
 * All rights belong to Crisp IM SAS
 */

// Measures parser coverage over raw log files, and lists what is not covered
// Usage: npm run build && node scripts/coverage.js [--top=N] <file|dir> [...]
// Notice: output contains raw log samples, never commit it

/**************************************************************************
 * IMPORTS
 ***************************************************************************/

// NODE
import fs from "fs";
import path from "path";
import readline from "readline";

// PROJECT: LIB
import EmailLogParser from "../dist/emaillogparser.js";

/**************************************************************************
 * CONFIGURATION
 ***************************************************************************/

const parser = new EmailLogParser();

const args = process.argv.slice(2);

const top = parseInt(
  (args.find((arg) => arg.startsWith("--top=")) || "--top=25").substring(6), 10
);

const inputs = args.filter((arg) => !arg.startsWith("--"));

/**************************************************************************
 * HELPERS
 ***************************************************************************/

// Groups similar texts, by masking variable parts (addresses, IPs, numbers)
function normalize(text) {
  return text
    .replace(/<[^<>\s]{0,320}>/g, "<X>")
    .replace(/[\w.+\-=]{1,64}@[\w.\-]{1,255}/g, "EMAIL")
    .replace(/\[[^\]]{0,64}\]/g, "[X]")
    .replace(/https?:\/\/\S+/g, "URL")
    .replace(/\b[\w\-.]*\d[\w\-.]*\b/g, "N")
    .replace(/\s+/g, " ")
    .slice(0, 140);
}

function listFiles(input) {
  if (fs.statSync(input).isDirectory()) {
    return fs.readdirSync(input).sort().flatMap((entry) => {
      return listFiles(path.join(input, entry));
    });
  }

  return [input];
}

function count(map, key, sample) {
  const entry = map.get(key) || { count: 0, sample: sample };

  entry.count++;

  map.set(key, entry);
}

function percent(value, total) {
  return ((total > 0) ? (100 * value / total) : 0).toFixed(2) + "%";
}

function printTop(title, map) {
  const entries = [...map].sort((a, b) => b[1].count - a[1].count);

  console.log(`\n${title} (${entries.length} groups)`);

  entries.slice(0, top).forEach(([key, entry]) => {
    console.log(`${String(entry.count).padStart(9)}  ${key}`);

    if (entry.sample) {
      console.log(`           ${entry.sample.slice(0, 300)}`);
    }
  });
}

/**************************************************************************
 * MAIN
 ***************************************************************************/

const stats = {
  lines: 0,
  parsed: 0,
  errors: 0,
  errors_unknown: 0,
  events: new Map(),
  error_types: new Map(),
  unparsed: new Map(),
  unknown_events: new Map(),
  unknown_errors: new Map()
};

for (const file of inputs.flatMap(listFiles)) {
  const lines = readline.createInterface({ input: fs.createReadStream(file) });

  for await (const line of lines) {
    if (!line.trim()) {
      continue;
    }

    stats.lines++;

    const result = parser.read(line);

    if (result.log !== true) {
      count(stats.unparsed, normalize(line), line);

      continue;
    }

    stats.parsed++;

    count(stats.events, result.event);

    if (result.event === "unknown") {
      count(
        stats.unknown_events,
        `${result.line.program} | ${normalize(result.line.message)}`,
        line
      );
    }

    if (result.data.error !== null) {
      stats.errors++;

      count(stats.error_types, result.data.error.type);

      if (result.data.error.type === "unknown") {
        stats.errors_unknown++;

        count(
          stats.unknown_errors,
          normalize(result.data.response?.label || result.line.message),
          line
        );
      }
    }
  }
}

console.log(`Lines:  ${stats.lines}`);
console.log(`Parsed: ${stats.parsed} (${percent(stats.parsed, stats.lines)})`);

const unknown = stats.events.get("unknown")?.count || 0;

console.log(
  `Events: ${stats.parsed - unknown} known (${percent(stats.parsed - unknown, stats.parsed)})`
);

console.log(
  `Errors: ${stats.errors - stats.errors_unknown} / ${stats.errors} classified ` +
    `(${percent(stats.errors - stats.errors_unknown, stats.errors)})`
);

console.log("\nEvents");

[...stats.events].sort((a, b) => b[1].count - a[1].count).forEach(([key, entry]) => {
  console.log(`${String(entry.count).padStart(9)}  ${key}`);
});

console.log("\nError types");

[...stats.error_types].sort((a, b) => b[1].count - a[1].count).forEach(([key, entry]) => {
  console.log(`${String(entry.count).padStart(9)}  ${key}`);
});

printTop("Unparsed lines", stats.unparsed);
printTop("Unknown events", stats.unknown_events);
printTop("Unknown errors", stats.unknown_errors);
