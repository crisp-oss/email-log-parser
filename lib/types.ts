/*
 * This file is part of email-log-parser
 *
 * Copyright (c) 2026 Crisp IM SAS
 * All rights belong to Crisp IM SAS
 */

/**************************************************************************
 * TYPES
 ***************************************************************************/

// Notice: values of "status=" (as logged by Postfix)
export type EmailLogStatus = (
  "sent" | "deferred" | "bounced" | "expired" | "softbounce" |
    "deliverable" | "undeliverable"
);

export type EmailLogEvent = (
  // Delivery attempt with a final status (eg. "to=<...>, status=sent (...)")
  "delivery" |
  // Intermediate delivery failure (eg. "host x[1.2.3.4] said: 421 ...")
  "delivery_attempt" |
  // Message queued (eg. "from=<...>, size=123, nrcpt=1 (queue active)")
  "queued" |
  // Message identifier assigned (eg. "message-id=<...>")
  "message_id" |
  // Client submitting a message (eg. "client=host[1.2.3.4]")
  "client" |
  // Message removed from queue (by "qmgr" or "postsuper")
  "removed" |
  // Messages deleted from queue (eg. "Deleted: 12 messages")
  "deleted" |
  // Non-delivery notification sent (eg. "sender non-delivery notification")
  "notification" |
  // Header or body check, or access restriction (eg. "filter: header ...")
  "check" |
  // Inbound connection (eg. "connect from host[1.2.3.4]")
  "connect" |
  // Inbound disconnection (eg. "disconnect from host[1.2.3.4] ehlo=1 ...")
  "disconnect" |
  // Lost inbound connection (eg. "lost connection after CONNECT from ...")
  "lost_connection" |
  // Outbound connection failure (eg. "connect to host[1.2.3.4]:25: ...")
  "connection_error" |
  // TLS failure (eg. "SSL_connect error to host[1.2.3.4]:25: -1")
  "tls_error" |
  // Warning (eg. "warning: no MX host for acme.com has a valid address")
  "warning" |
  // Statistics (eg. "statistics: domain lookup hits=0 miss=14")
  "statistics" |
  // Daemon started (eg. "daemon started -- version 3.11.7")
  "daemon_started" |
  // Informational message (eg. "enabling PIX workarounds: ...")
  "info" |
  // Unrecognized message
  "unknown"
);

export type EmailLogErrorType = (
  "no_such_recipient" |
  "recipient_disabled" |
  "mailbox_full" |
  "recipient_rate_limited" |
  "rate_limited" |
  "reputation" |
  "spam_content" |
  "blocked_by_recipient" |
  "relay_denied" |
  "greylisted" |
  "policy" |
  "authentication_failure" |
  "sender_rejected" |
  "too_many_recipients" |
  "message_too_large" |
  "server_unknown" |
  "connection_timeout" |
  "connection_refused" |
  "connection_lost" |
  "tls_failure" |
  "server_error" |
  "unsupported" |
  "expired" |
  "unknown"
);

// Notice: coarse groups of error types, meaningful to end users (eg. as a \
//   reason why a message could not be delivered)
export type EmailLogErrorGroup = (
  // Recipient address does not exist, or is disabled
  "recipient_invalid" |
  // Recipient domain has no mail server, or does not accept mail for it
  "domain_invalid" |
  // Recipient mailbox is full
  "mailbox_full" |
  // Message content is considered as spam
  "rejected_spam" |
  // Sender has a bad reputation (IP or domain), or sends too much
  "sender_reputation" |
  // Sender is blocked, or rejected by a recipient policy
  "rejected_policy" |
  // Message is not acceptable (eg. too large, too many recipients)
  "rejected_message" |
  // Recipient server is unreachable, or temporarily unavailable
  "server_unavailable" |
  // Message expired in queue, after retries
  "expired" |
  // Unclassified error
  "unknown"
);

/**************************************************************************
 * INTERFACES
 ***************************************************************************/

export interface EmailLogLine {
  date: string | null;
  host: string | null;
  program: string | null;
  service: string | null;
  pid: number | null;
  queue_id: string | null;
  message: string;
}

export interface EmailLogServer {
  hostname: string | null;
  ip: string | null;
  port: number | null;
}

export interface EmailLogDelays {
  before_queue: number | null;
  in_queue: number | null;
  connection: number | null;
  transmission: number | null;
}

export interface EmailLogResponse {
  code: {
    basic: string | null;
    enhanced: string | null;
  };

  // Remote server that answered (eg. "host x[1.2.3.4] said: ...")
  server: EmailLogServer;

  // SMTP command answered (eg. "RCPT TO")
  command: string | null;

  // Raw response
  text: string;

  // Response without server, codes and command (eg. "User unknown")
  label: string;

  // Whether delivery to the destination is suspended (eg. after errors)
  suspended: boolean;
}

export interface EmailLogError {
  type: EmailLogErrorType;
  group: EmailLogErrorGroup;

  temporary: boolean;
  permanent: boolean;

  blocked: boolean;
  spam: boolean;
}

export interface EmailLogCheck {
  // Action (eg. "reject", "filter", "warning", "hold")
  action: string;

  // What was checked (eg. "header", "body", "RCPT")
  target: string;

  // Checked content or response (eg. "X-Mailer: Acme")
  text: string;

  // Action argument (eg. "smtp:[relay.acme.com]")
  argument: string | null;
}

export interface EmailLogData {
  sender: string | null;
  recipient: string | null;
  original_recipient: string | null;
  message_id: string | null;

  // Related queue ID (eg. non-delivery notification queue ID)
  related_queue_id: string | null;

  client: EmailLogServer;
  relay: EmailLogServer;

  size: number | null;
  nrcpt: number | null;

  delay: number | null;
  delays: EmailLogDelays;

  dsn: string | null;
  status: EmailLogStatus | string | null;

  response: EmailLogResponse | null;
  error: EmailLogError | null;
  check: EmailLogCheck | null;

  // All "key=value" fields, as logged
  fields: Record<string, string>;
}

export interface EmailLogResponseResult {
  response: EmailLogResponse | null;
  error: EmailLogError | null;
}

export interface EmailLogResult {
  log: boolean;

  event: EmailLogEvent | null;

  line: EmailLogLine | null;
  data: EmailLogData | null;
}
