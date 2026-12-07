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
import Classifier from "./classifier.js";
import REGEXES from "./regex.js";
import {
  EmailLogLine,
  EmailLogEvent,
  EmailLogData,
  EmailLogServer,
  EmailLogDelays,
  EmailLogResponse,
  EmailLogError,
  EmailLogCheck
} from "./types.js";

/**************************************************************************
 * CONSTANTS
 ***************************************************************************/

const QUEUE_ID_NONE = "NOQUEUE";

const STATUSES_SUCCESS = ["sent", "deliverable"];

const STATUSES_FAILURE = [
  "deferred", "bounced", "expired", "softbounce", "undeliverable"
];

const CODE_SUCCESS_PREFIX = "2";

// Notice: separates the check from its "key=value" fields (eg. \
//   "filter: header X-Mailer: Acme from host[1.2.3.4]; from=<...> ...")
const CHECK_FIELDS_SEPARATOR = "; from=";
const CHECK_ARGUMENT_SEPARATOR = ">: ";
const CHECK_CLIENT_SEPARATOR = " from ";

// Notice: the remainder of a status (eg. "status=expired, returned to sender")
const STATUS_DETAIL_SEPARATOR = ", ";

const LABEL_LOST_CONNECTION = "Lost connection ";

// Notice: check actions that refuse a message (eg. "reject: RCPT from ...")
const CHECK_ACTIONS_ERROR = ["reject", "defer", "defer_if_permit"];

/**************************************************************************
 * INTERFACES
 ***************************************************************************/

interface ParsedEvent {
  event: EmailLogEvent;

  // Text holding the "key=value" fields
  fields: string;

  // Text holding the response (if any)
  response: string | null;

  status: string | null;
  check: EmailLogCheck | null;

  // Server not logged as a field (eg. "connect from host[1.2.3.4]")
  server: EmailLogServer | null;

  related_queue_id: string | null;
}

/**
 * Parser
 */
class Parser {
  // Notice: exposed for tests, so that every regex can be checked for \
  //   linear runtime
  public readonly __regexes = REGEXES;

  private readonly classifier = new Classifier();

  /**
   * Parse the syslog header and queue ID of a log line
   */
  public parseLine(text: string): EmailLogLine | null {
    // Only parse first line
    const terminator = text.search(REGEXES.line_terminator);

    if (terminator >= 0) {
      text = text.substring(0, terminator);
    }

    const header = text.match(REGEXES.header);

    if (header === null) {
      return null;
    }

    const program = header[3];
    const slash = program.lastIndexOf("/");

    const line: EmailLogLine = {
      date: header[1],
      host: header[2],
      program: program,
      service: (slash >= 0) ? program.substring(slash + 1) : null,
      pid: this.toInteger(header[4]),
      queue_id: null,
      message: header[5]
    };

    // Extract queue ID? (eg. "4ABC123DEF: to=<...>")
    const queue = line.message.match(REGEXES.queue_id);

    if (queue !== null) {
      line.queue_id = (queue[1] !== QUEUE_ID_NONE) ? queue[1] : null;
      line.message = queue[2];
    }

    return line;
  }

  /**
   * Parse the event and data of a log line
   */
  public parseData(
    line: EmailLogLine
  ): { event: EmailLogEvent, data: EmailLogData } {
    const parsed = this.parseEvent(line);
    const fields = this.parseFields(parsed.fields);

    if (parsed.status !== null) {
      fields.status = parsed.status;
    }

    const status = (fields.status) ? fields.status.toLowerCase() : null;
    const dsn = fields.dsn || null;

    const response = (parsed.response !== null) ?
      this.parseResponse(parsed.response) : null;

    const data: EmailLogData = {
      sender: this.parseAddress(fields.from),
      recipient: this.parseAddress(fields.to),
      original_recipient: this.parseAddress(fields.orig_to),
      message_id: this.parseAddress(
        fields["message-id"] || fields["resent-message-id"]
      ),

      related_queue_id: parsed.related_queue_id,

      client: parsed.server || this.parseServer(fields.client),
      relay: this.parseServer(fields.relay),

      size: this.toInteger(fields.size),
      nrcpt: this.toInteger(fields.nrcpt),

      delay: this.toNumber(fields.delay),
      delays: this.parseDelays(fields.delays),

      dsn: dsn,
      status: status,

      response: response,
      error: null,
      check: parsed.check,

      fields: fields
    };

    // Outbound connection? (server is the remote one)
    if (parsed.event === "connection_error" ||
          (parsed.event === "tls_error" && response !== null)) {
      data.relay = parsed.server || data.relay;
      data.client = this.parseServer();
    }

    // Classify error?
    if (this.isError(parsed.event, status, response) === true) {
      data.error = this.classifier.classify(status, response, dsn);
    }

    return {
      event: parsed.event,
      data: data
    };
  }

  /**
   * Parse a delivery response alone, with its status (eg. as extracted from \
   *   "status=bounced (host x[1.2.3.4] said: 550 5.1.1 ...)")
   */
  public parseReason(
    reason: string | null, status: string | null
  ): { response: EmailLogResponse | null, error: EmailLogError | null } {
    const text = (reason || "").trim();
    const state = (status || "").trim().toLowerCase() || null;

    const response = text ? this.parseResponse(text) : null;

    let failed = false;

    if (state !== null && STATUSES_FAILURE.includes(state) === true) {
      failed = true;
    } else if (state === null || STATUSES_SUCCESS.includes(state) === false) {
      // Notice: unknown status, rely on the response (if any)
      failed = (
        response !== null &&
          (response.code.basic || "").startsWith(CODE_SUCCESS_PREFIX) === false
      );
    }

    return {
      response: response,

      error: (failed === true) ?
        this.classifier.classify(state, response, null) : null
    };
  }

  /**
   * Parse the event of a log line message
   */
  private parseEvent(line: EmailLogLine): ParsedEvent {
    const message = line.message;
    const events = REGEXES.events;

    const parsed: ParsedEvent = {
      event: "unknown",
      fields: "",
      response: null,
      status: null,
      check: null,
      server: null,
      related_queue_id: null
    };

    // Delivery? (eg. "to=<...>, status=sent (250 OK)")
    const status = message.match(events.status);

    if (status !== null) {
      const end = (status.index || 0) + status[0].length;

      parsed.event = "delivery";
      parsed.fields = message.substring(0, status.index);
      parsed.status = status[1];
      parsed.response = this.extractResponse(message.substring(end));

      return parsed;
    }

    // Fields only? (eg. "message-id=<...>", "client=host[...]")
    for (const event of ["message_id", "client", "queued"] as const) {
      if (events[event].test(message) === true) {
        parsed.event = event;
        parsed.fields = message;

        return parsed;
      }
    }

    if (events.removed.test(message) === true) {
      parsed.event = "removed";

      return parsed;
    }

    const deleted = message.match(events.deleted);

    if (deleted !== null) {
      parsed.event = "deleted";
      parsed.fields = `count=${deleted[1]}`;

      return parsed;
    }

    const notification = message.match(events.notification);

    if (notification !== null) {
      parsed.event = "notification";
      parsed.related_queue_id = notification[1];

      return parsed;
    }

    // Check? (eg. "filter: header ...; from=<...> to=<...>")
    const check = this.parseCheck(message);

    if (check !== null) {
      parsed.event = "check";
      parsed.check = check.check;
      parsed.fields = check.fields;
      parsed.server = check.server;

      // Rejection? (eg. "reject: RCPT from host[...]: 554 5.7.1 ...")
      if (CHECK_ACTIONS_ERROR.includes(check.check.action) === true) {
        parsed.response = check.check.text;
      }

      return parsed;
    }

    // Inbound connection? (eg. "connect from host[1.2.3.4]")
    for (const event of ["connect", "disconnect", "lost_connection"] as const) {
      const match = message.match(events[event]);

      if (match !== null) {
        parsed.event = event;
        parsed.server = this.toServer(match);

        // Notice: disconnections list commands (eg. "ehlo=1 commands=5")
        parsed.fields = message.substring((match.index || 0) + match[0].length);

        return parsed;
      }
    }

    for (const regex of events.tls_error) {
      const match = message.match(regex);

      if (match !== null) {
        parsed.event = "tls_error";
        parsed.server = (match.length > 1) ? this.toServer(match) : null;

        // Notice: outbound TLS errors are delivery errors
        if (message.startsWith("SSL_connect") === true) {
          parsed.response = message;
        }

        return parsed;
      }
    }

    // Delivery attempt or outbound connection error? (eg. "host x said: ...")
    if (REGEXES.response.server.test(message) === true ||
          message.startsWith("Cannot start TLS:") === true ||
          message.startsWith("message requires SMTPUTF8") === true) {
      // Notice: some informational messages look like responses
      if (events.info.some((regex) => {return regex.test(message);}) === false) {
        const server = message.match(REGEXES.response.server);

        parsed.event = (line.queue_id !== null) ?
          "delivery_attempt" : "connection_error";
        parsed.response = message;
        parsed.server = (server !== null) ? this.toServer(server) : null;

        return parsed;
      }
    }

    // Other events
    if (events.warning.test(message) === true) {
      parsed.event = "warning";
    } else if (events.statistics.test(message) === true) {
      parsed.event = "statistics";
      parsed.fields = message;
    } else if (events.info.some((regex) => {return regex.test(message);}) === true) {
      parsed.event = "info";
    } else {
      const daemon = message.match(events.daemon_started);

      if (daemon !== null) {
        parsed.event = "daemon_started";
        parsed.fields = `version=${daemon[1]}`;
      }
    }

    return parsed;
  }

  /**
   * Extract the response following a status (eg. " (250 OK)")
   */
  private extractResponse(text: string): string | null {
    // Skip status detail (eg. ", returned to sender")
    if (text.startsWith(STATUS_DETAIL_SEPARATOR) === true) {
      const start = text.indexOf(" (");

      text = (start >= 0) ? text.substring(start) : "";
    }

    if (text.startsWith(" (") === true && text.endsWith(")") === true) {
      return text.substring(2, text.length - 1);
    }

    return null;
  }

  /**
   * Parse a check (eg. "filter: header X-Mailer: Acme from host[...]; ...")
   */
  private parseCheck(
    message: string
  ): { check: EmailLogCheck, fields: string, server: EmailLogServer } | null {
    const match = message.match(REGEXES.events.check);
    const separator = message.lastIndexOf(CHECK_FIELDS_SEPARATOR);

    if (match === null || separator < 0) {
      return null;
    }

    let content = message.substring(match[0].length, separator);
    let fields = message.substring(separator + 2);
    let argument: string | null = null;

    // Extract client (eg. "... from host[1.2.3.4]" or "from host[...]: ...")
    let client = "";

    if (content.startsWith("from ") === true) {
      const end = content.indexOf(": ");

      client = (end >= 0) ? content.substring(5, end) : content.substring(5);
      content = (end >= 0) ? content.substring(end + 2) : "";
    } else {
      const start = content.lastIndexOf(CHECK_CLIENT_SEPARATOR);

      if (start >= 0) {
        client = content.substring(start + CHECK_CLIENT_SEPARATOR.length);
        content = content.substring(0, start);
      }
    }

    // Extract argument (eg. "helo=<acme.com>: smtp:[relay.acme.com]")
    const end = fields.lastIndexOf(CHECK_ARGUMENT_SEPARATOR);

    if (end >= 0) {
      argument = fields.substring(end + CHECK_ARGUMENT_SEPARATOR.length);
      fields = fields.substring(0, end + 1);
    }

    return {
      check: {
        action: match[1],
        target: match[2],
        text: content,
        argument: argument || null
      },

      fields: fields,
      server: this.parseServer(client)
    };
  }

  /**
   * Parse a response (eg. "host x[1.2.3.4] said: 550 5.1.1 ...")
   */
  private parseResponse(text: string): EmailLogResponse {
    const response: EmailLogResponse = {
      code: {
        basic: null,
        enhanced: null
      },

      server: this.parseServer(),
      command: null,
      text: text,
      label: text,
      suspended: false
    };

    let label = text;

    // Delivery suspended? (eg. "delivery temporarily suspended: ...")
    const suspended = label.match(REGEXES.response.suspended);

    if (suspended !== null) {
      response.suspended = true;

      label = label.substring(suspended[0].length);
    }

    // Extract server (eg. "host x[1.2.3.4] said: ")
    const server = label.match(REGEXES.response.server);

    if (server !== null) {
      response.server = this.toServer(server);

      // Notice: keep meaning of lost connections (eg. "while sending DATA")
      label = (
        (REGEXES.response.lost_connection.test(label) === true) ?
          LABEL_LOST_CONNECTION : ""
      ) + label.substring(server[0].length);
    }

    // Extract command (eg. "(in reply to RCPT TO command)")
    const reply = label.match(REGEXES.response.command_reply);

    if (reply !== null) {
      response.command = reply[1].trim();

      label = label.substring(0, reply.index);
    } else {
      const sending = label.match(REGEXES.response.command_while);

      if (sending !== null) {
        response.command = sending[1].toUpperCase();
      }
    }

    // Extract codes (eg. "550 5.1.1 ...")
    const code = (
      label.match(REGEXES.response.code) ||
        label.match(REGEXES.response.code_anywhere)
    );

    if (code !== null) {
      response.code.basic = code[1];
      response.code.enhanced = code[2] || null;

      // Remove codes (also repeated ones, in multi-line responses)
      label = label.replace(REGEXES.response.code_repeat, " ");
    }

    response.label = label.replace(REGEXES.response.whitespace, " ").trim();

    return response;
  }

  /**
   * Parse "key=value" fields
   */
  private parseFields(text: string): Record<string, string> {
    const fields: Record<string, string> = {};

    if (text) {
      for (const match of text.matchAll(REGEXES.field)) {
        // Keep first value only (eg. when a key is repeated)
        if (fields[match[1]] === undefined) {
          fields[match[1]] = match[2];
        }
      }
    }

    return fields;
  }

  /**
   * Parse an address (eg. "<john@acme.com>")
   */
  private parseAddress(value?: string): string | null {
    if (!value) {
      return null;
    }

    const match = value.match(REGEXES.address);

    if (match === null) {
      return value;
    }

    // Notice: "<>" is the null sender (eg. bounces)
    return match[1] || null;
  }

  /**
   * Parse a server (eg. "mx.acme.com[1.2.3.4]:25")
   */
  private parseServer(value?: string): EmailLogServer {
    if (value) {
      const match = value.match(REGEXES.server);

      if (match !== null) {
        return this.toServer(match);
      }

      // Notice: relay can be "none", "local", "dovecot", etc.
      return {
        hostname: value,
        ip: null,
        port: null
      };
    }

    return {
      hostname: null,
      ip: null,
      port: null
    };
  }

  /**
   * Convert a server match (hostname, IP, port) to a server
   */
  private toServer(match: RegExpMatchArray): EmailLogServer {
    return {
      hostname: match[1] || null,
      ip: match[2] || null,
      port: this.toInteger(match[3])
    };
  }

  /**
   * Parse delays (eg. "0.1/0/0.5/0.6")
   */
  private parseDelays(value?: string): EmailLogDelays {
    const parts = (value || "").split("/");

    return {
      before_queue: this.toNumber(parts[0]),
      in_queue: this.toNumber(parts[1]),
      connection: this.toNumber(parts[2]),
      transmission: this.toNumber(parts[3])
    };
  }

  /**
   * Whether an event is an error
   */
  private isError(
    event: EmailLogEvent, status: string | null,
    response: EmailLogResponse | null
  ): boolean {
    switch (event) {
      case "delivery": {
        return status !== null && STATUSES_SUCCESS.includes(status) === false;
      }

      case "delivery_attempt":
      case "connection_error": {
        return true;
      }

      // Notice: outbound TLS errors and check rejections have a response
      case "tls_error":
      case "check": {
        return response !== null;
      }

      default: {
        return false;
      }
    }
  }

  /**
   * Convert a value to an integer
   */
  private toInteger(value?: string): number | null {
    const number = parseInt(value || "", 10);

    return isNaN(number) ? null : number;
  }

  /**
   * Convert a value to a number
   */
  private toNumber(value?: string): number | null {
    const number = parseFloat(value || "");

    return isNaN(number) ? null : number;
  }
}

/**************************************************************************
 * EXPORTS
 ***************************************************************************/

export default Parser;
