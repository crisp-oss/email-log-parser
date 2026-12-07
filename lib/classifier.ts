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
import REGEXES from "./regex.js";
import {
  EmailLogError,
  EmailLogErrorGroup,
  EmailLogErrorType,
  EmailLogResponse
} from "./types.js";

/**************************************************************************
 * CONSTANTS
 ***************************************************************************/

// Notice: fallback on enhanced codes, when no error type matches the response
const ERROR_CODES: Record<string, EmailLogErrorType> = {
  "4.2.1": "recipient_rate_limited",
  "4.2.2": "mailbox_full",
  "4.4.1": "connection_timeout",
  "4.4.2": "connection_lost",
  "4.4.3": "server_unknown",
  "4.7.28": "reputation",
  "4.7.650": "reputation",
  "5.1.1": "no_such_recipient",
  "5.1.2": "server_unknown",
  "5.1.10": "no_such_recipient",
  "5.2.1": "recipient_disabled",
  "5.2.2": "mailbox_full",
  "5.3.4": "message_too_large",
  "5.4.1": "no_such_recipient",
  "5.4.4": "server_unknown",
  "5.5.3": "too_many_recipients",
  "5.7.26": "authentication_failure"
};

const ERROR_GROUPS: Record<EmailLogErrorType, EmailLogErrorGroup> = {
  no_such_recipient: "recipient_invalid",
  recipient_disabled: "recipient_invalid",

  server_unknown: "domain_invalid",
  relay_denied: "domain_invalid",

  mailbox_full: "mailbox_full",

  spam_content: "rejected_spam",

  reputation: "sender_reputation",
  rate_limited: "sender_reputation",

  blocked_by_recipient: "rejected_policy",
  policy: "rejected_policy",
  sender_rejected: "rejected_policy",
  authentication_failure: "rejected_policy",

  message_too_large: "rejected_message",
  too_many_recipients: "rejected_message",
  unsupported: "rejected_message",

  connection_timeout: "server_unavailable",
  connection_refused: "server_unavailable",
  connection_lost: "server_unavailable",
  tls_failure: "server_unavailable",
  server_error: "server_unavailable",
  greylisted: "server_unavailable",
  recipient_rate_limited: "server_unavailable",

  expired: "expired",

  unknown: "unknown"
};

const STATUSES_TEMPORARY = ["deferred", "softbounce"];
const STATUSES_PERMANENT = ["bounced", "expired", "undeliverable"];

/**
 * Classifier
 */
class Classifier {
  /**
   * Classify an error, from the delivery status and response
   */
  public classify(
    status: string | null, response: EmailLogResponse | null,
    dsn: string | null
  ): EmailLogError {
    const text = (response !== null) ?
      response.label.replace(REGEXES.url, " ") : "";

    const type = this.classifyType(
      status, text, (response?.code.enhanced || dsn)
    );

    const severity = this.classifySeverity(
      status, (response?.code.basic || null), dsn, type
    );

    return {
      type: type,
      group: ERROR_GROUPS[type],

      temporary: severity === 4,
      permanent: severity === 5,

      blocked: REGEXES.blocked.test(text),
      spam: REGEXES.spam.test(text)
    };
  }

  /**
   * Classify the error type
   */
  private classifyType(
    status: string | null, text: string, code: string | null
  ): EmailLogErrorType {
    if (text) {
      for (const [type, regexes] of Object.entries(REGEXES.error_types)) {
        for (const regex of regexes) {
          if (regex.test(text) === true) {
            return type as EmailLogErrorType;
          }
        }
      }
    }

    if (code !== null && ERROR_CODES[code] !== undefined) {
      return ERROR_CODES[code];
    }

    // Notice: expired messages have no response
    if (status === "expired") {
      return "expired";
    }

    return "unknown";
  }

  /**
   * Classify the error severity (4: temporary, 5: permanent, 0: unknown)
   */
  private classifySeverity(
    status: string | null, basic: string | null, dsn: string | null,
    type: EmailLogErrorType
  ): number {
    // Status wins, as it reflects what Postfix did
    if (status !== null) {
      if (STATUSES_TEMPORARY.includes(status) === true) {
        return 4;
      }

      if (STATUSES_PERMANENT.includes(status) === true) {
        return 5;
      }
    }

    const digit = (basic || dsn || "").charAt(0);

    if (digit === "4" || digit === "5") {
      return parseInt(digit, 10);
    }

    // Notice: Postfix retries connection and TLS failures
    if (type.startsWith("connection_") === true || type === "tls_failure" ||
          type === "server_unknown") {
      return 4;
    }

    return 0;
  }
}

/**************************************************************************
 * EXPORTS
 ***************************************************************************/

export default Classifier;
