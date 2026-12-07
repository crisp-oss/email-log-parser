# Email Log Parser

[![Test and Build](https://github.com/crisp-oss/email-log-parser/workflows/Test%20and%20Build/badge.svg?branch=master)](https://github.com/crisp-oss/email-log-parser/actions?query=workflow%3A%22Test+and+Build%22) [![Build and Release](https://github.com/crisp-oss/email-log-parser/workflows/Build%20and%20Release/badge.svg)](https://github.com/crisp-oss/email-log-parser/actions?query=workflow%3A%22Build+and+Release%22) [![NPM](https://img.shields.io/npm/v/email-log-parser.svg)](https://www.npmjs.com/package/email-log-parser) [![Downloads](https://img.shields.io/npm/dt/email-log-parser.svg)](https://www.npmjs.com/package/email-log-parser)

Parses email server logs (Postfix) and extracts delivery details.

**😘 Maintainer**: [@baptistejamin](https://github.com/baptistejamin)

## Who uses it?

<table>
<tr>
<td align="center"><a href="https://crisp.chat/"><img src="https://crisp.chat/favicons/favicon-256x256.png" height="64" /></a></td>
</tr>
<tr>
<td align="center">Crisp</td>
</tr>
</table>

_👋 You use this library and you want to be listed there? [Contact us](https://crisp.chat/)._

## Installation

Install the project using NPM:

```
npm install --save email-log-parser
```

## ReDoS Protection

This library has no native dependency. Its patterns are written to run in linear time on the native JavaScript `RegExp` engine, which protects against [ReDoS](https://en.wikipedia.org/wiki/ReDoS) on crafted log lines.

## Features

This library is used at [Crisp](https://crisp.chat/) to parse the logs of our Postfix mail servers. It is tested against millions of real-world log lines (see `/test/fixtures/` for anonymized examples).

- Parses syslog headers (BSD and RFC 3339 dates), programs (including sub-services like `postfix/submissions/smtpd`), PIDs and queue IDs.
- Detects the event of each line (delivery, queued, removed, connection, check, notification, etc.).
- Parses delivery fields (sender, recipient, relay, delays, DSN, status) and remote responses, including multi-line responses (eg. Gmail).
- Classifies delivery errors (eg. `no_such_recipient`, `mailbox_full`, `reputation`, `spam_content`), as temporary or permanent.

## Usage

```js
import EmailLogParser from "email-log-parser";

// Parse a single line
const result = new EmailLogParser().read(MY_LOG_LINE);

// Parse a whole log file (one result per non-empty line)
const results = new EmailLogParser().readAll(MY_LOG_FILE);
```

## API

### Parse a log line

`read(line)` parses a Postfix log line and extracts available information:

```js
import EmailLogParser from "email-log-parser";

const result = new EmailLogParser().read(
  "Dec 03 00:00:06 mailer postfix/smtp[20305]: F4A5B6C7D8: to=<john@acme.com>, relay=mail.acme.com[198.51.100.53]:25, delay=0.44, delays=0.12/0/0.25/0.07, tls=may, dsn=5.1.1, status=bounced (host mail.acme.com[198.51.100.53] said: 550 5.1.1 <john@acme.com> User unknown; rejecting (in reply to RCPT TO command))"
);

console.log(result);
// {
//   log: true,
//   event: "delivery",
//
//   line: {
//     date: "Dec 03 00:00:06",
//     host: "mailer",
//     program: "postfix/smtp",
//     service: "smtp",
//     pid: 20305,
//     queue_id: "F4A5B6C7D8",
//     message: "to=<john@acme.com>, relay=[...] (in reply to RCPT TO command))"
//   },
//
//   data: {
//     sender: null,
//     recipient: "john@acme.com",
//     original_recipient: null,
//     message_id: null,
//     related_queue_id: null,
//
//     client: { hostname: null, ip: null, port: null },
//     relay: { hostname: "mail.acme.com", ip: "198.51.100.53", port: 25 },
//
//     size: null,
//     nrcpt: null,
//
//     delay: 0.44,
//     delays: { before_queue: 0.12, in_queue: 0, connection: 0.25, transmission: 0.07 },
//
//     dsn: "5.1.1",
//     status: "bounced",
//
//     response: {
//       code: { basic: "550", enhanced: "5.1.1" },
//       server: { hostname: "mail.acme.com", ip: "198.51.100.53", port: null },
//       command: "RCPT TO",
//       text: "host mail.acme.com[198.51.100.53] said: 550 5.1.1 [...] (in reply to RCPT TO command)",
//       label: "<john@acme.com> User unknown; rejecting",
//       suspended: false
//     },
//
//     error: {
//       type: "no_such_recipient",
//       group: "recipient_invalid",
//       temporary: false,
//       permanent: true,
//       blocked: false,
//       spam: false
//     },
//
//     check: null,
//
//     fields: { to: "<john@acme.com>", relay: "mail.acme.com[198.51.100.53]:25", ... }
//   }
// }
```

Lines that are not recognized return `{ log: false, event: null, line: null, data: null }`.

### Parse a delivery response

`readResponse(reason, status)` parses a delivery response alone, when only the reason of `status=... (<reason>)` was kept from the log line (eg. by a log shipper):
* `reason` is the text between parentheses after the status (can be empty, eg. for expired messages);
* `status` is the delivery status (eg. `sent`, `deferred`, `bounced`, `expired`), optional.

It returns the same `response` and `error` as `read(line)` would in `data`:

```js
import EmailLogParser from "email-log-parser";

const result = new EmailLogParser().readResponse(
  "host mail.acme.com[198.51.100.53] said: 550 5.1.1 <john@acme.com> User unknown; rejecting (in reply to RCPT TO command)",
  "bounced"
);

console.log(result.error);
// {
//   type: "no_such_recipient",
//   group: "recipient_invalid",
//   temporary: false,
//   permanent: true,
//   blocked: false,
//   spam: false
// }
```

When `status` is missing or unknown, the error is detected from the response code (if any).

### Events

| Event | Example |
|---|---|
| `delivery` | `to=<...>, relay=..., status=sent (250 2.0.0 OK)` |
| `delivery_attempt` | `host mx.acme.com[...] said: 421 ...` (intermediate failure, before a final status) |
| `queued` | `from=<...>, size=7193, nrcpt=1 (queue active)` |
| `message_id` | `message-id=<...>` |
| `client` | `client=host.acme.com[...]` |
| `removed` | `removed` |
| `deleted` | `Deleted: 12 messages` |
| `notification` | `sender non-delivery notification: 4ABC123DEF` |
| `check` | `filter: header X-Mailer: Acme from host[...]; from=<...> ...`, `reject: RCPT from ...` |
| `connect`, `disconnect` | `connect from host.acme.com[...]` |
| `lost_connection` | `lost connection after CONNECT from host.acme.com[...]` |
| `connection_error` | `connect to mx.acme.com[...]:25: Connection timed out` |
| `tls_error` | `SSL_accept error from host.acme.com[...]: lost connection` |
| `warning`, `statistics`, `daemon_started`, `info` | Other messages |
| `unknown` | Unrecognized messages |

### Error types

`data.error` is set on failed deliveries, delivery attempts, outbound connection errors and check rejections. Its `type` is one of:

| Type | Meaning |
|---|---|
| `no_such_recipient` | Recipient does not exist |
| `recipient_disabled` | Recipient exists, but is inactive or disabled |
| `mailbox_full` | Recipient mailbox is over quota |
| `recipient_rate_limited` | Recipient receives too many messages |
| `rate_limited` | Sending server sends too many messages or connections |
| `reputation` | Sending IP or domain has a bad reputation (eg. block list) |
| `spam_content` | Message content is considered as spam |
| `blocked_by_recipient` | Recipient blocked the sender |
| `relay_denied` | Remote server refuses to relay for the recipient domain |
| `greylisted` | Remote server greylists the sender |
| `policy` | Message rejected by a remote policy |
| `authentication_failure` | SPF, DKIM or DMARC failure |
| `sender_rejected` | Sender address is rejected |
| `too_many_recipients` | Too many recipients |
| `message_too_large` | Message is too large |
| `server_unknown` | Recipient domain or server cannot be found |
| `connection_timeout`, `connection_refused`, `connection_lost` | Connection failures |
| `tls_failure` | TLS failure |
| `server_error` | Remote server temporary failure |
| `unsupported` | Message requires an unsupported extension (eg. SMTPUTF8) |
| `expired` | Message expired in queue |
| `unknown` | Unclassified error |

### Error groups

Error types are also grouped in `group`, a coarse reason meaningful to end users (eg. why a message could not be delivered):

| Group | Error types |
|---|---|
| `recipient_invalid` | `no_such_recipient`, `recipient_disabled` |
| `domain_invalid` | `server_unknown`, `relay_denied` |
| `mailbox_full` | `mailbox_full` |
| `rejected_spam` | `spam_content` |
| `sender_reputation` | `reputation`, `rate_limited` |
| `rejected_policy` | `blocked_by_recipient`, `policy`, `sender_rejected`, `authentication_failure` |
| `rejected_message` | `message_too_large`, `too_many_recipients`, `unsupported` |
| `server_unavailable` | `connection_timeout`, `connection_refused`, `connection_lost`, `tls_failure`, `server_error`, `greylisted`, `recipient_rate_limited` |
| `expired` | `expired` |
| `unknown` | `unknown` |

## Contributing

Feel free to fork this project and submit fixes. We may adapt your code to fit the codebase.

To improve coverage from real-world logs, put them in `raw-logs/` (ignored by Git, never commit them), then measure what is not covered yet:

```
npm run build && npm run coverage -- raw-logs
```

To add a log example, **anonymize it first** (only use [documentation IPs](https://www.rfc-editor.org/rfc/rfc5737) and placeholder addresses like `john@acme.com`), add it as `test/fixtures/<name>.txt`, list it with its key expectations in `test/index.js`, then generate its full expected result (and review it):

```
npm run build && npm run fixtures -- <name>
```

You can run unit tests using:

```
npm run build && npm test
```

## License

email-log-parser is released under the MIT License. See the bundled LICENSE file for details.
