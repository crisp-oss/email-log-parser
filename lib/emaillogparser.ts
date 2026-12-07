/*
 * This file is part of email-log-parser
 *
 * Copyright (c) 2026 Crisp IM SAS
 * All rights belong to Crisp IM SAS
 */

/**************************************************************************
 * IMPORTS
 ***************************************************************************/

// PROJECT: LIB
import Parser from "./parser.js";
import REGEXES from "./regex.js";
import { EmailLogResult, EmailLogResponseResult } from "./types.js";

/**
 * EmailLogParser
 */
class EmailLogParser {
  public readonly parser: Parser;

  /**
   * Constructor
   */
  constructor() {
    this.parser = new Parser();
  }

  /**
   * Parse a single log line
   */
  public read(text: string): EmailLogResult {
    const line = text ? this.parser.parseLine(text.trim()) : null;

    if (line === null) {
      return {
        log: false,
        event: null,
        line: null,
        data: null
      };
    }

    const parsed = this.parser.parseData(line);

    return {
      log: true,
      event: parsed.event,
      line: line,
      data: parsed.data
    };
  }

  /**
   * Parse a delivery response alone, with its status (eg. when only the \
   *   reason of "status=bounced (...)" was kept from the log line)
   */
  public readResponse(
    reason: string | null, status?: string | null
  ): EmailLogResponseResult {
    return this.parser.parseReason(reason, status || null);
  }

  /**
   * Parse multiple log lines (eg. a whole log file)
   */
  public readAll(text: string): EmailLogResult[] {
    return (text || "")
      .split(REGEXES.line_split)
      .filter((line) => {
        return line.trim().length > 0;
      })
      .map((line) => {
        return this.read(line);
      });
  }
}

/**************************************************************************
 * EXPORTS
 ***************************************************************************/

export * from "./types.js";

export default EmailLogParser;
