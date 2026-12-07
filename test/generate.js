/*
 * This file is part of email-log-parser
 *
 * Copyright (c) 2026 Crisp IM SAS
 * All rights belong to Crisp IM SAS
 */

// Writes the expected result of fixtures, from the current parser output
// Usage: npm run build && node test/generate.js <fixture> [<fixture> ...]
// Notice: always review generated results before committing them

/**************************************************************************
 * IMPORTS
 ***************************************************************************/

// NODE
import fs from "fs";
import { fileURLToPath } from "url";
import { dirname } from "path";

// PROJECT: LIB
import EmailLogParser from "../dist/emaillogparser.js";

/**************************************************************************
 * MAIN
 ***************************************************************************/

const __dirname = dirname(fileURLToPath(import.meta.url));

const parser = new EmailLogParser();

process.argv.slice(2).forEach((name) => {
  const log = fs.readFileSync(`${__dirname}/fixtures/${name}.txt`, "utf-8");
  const path = `${__dirname}/fixtures/expected/${name}.json`;

  fs.writeFileSync(path, JSON.stringify(parser.read(log), null, 2) + "\n");

  console.log(`Wrote: ${path}`);
});
