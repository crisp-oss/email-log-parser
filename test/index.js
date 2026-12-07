/*
 * This file is part of email-log-parser
 *
 * Copyright (c) 2026 Crisp IM SAS
 * All rights belong to Crisp IM SAS
 */

/**************************************************************************
 * IMPORTS
 ***************************************************************************/

// NODE
import fs from "fs";
import vm from "vm";
import { fileURLToPath } from "url";
import { dirname } from "path";

// PROJECT: LIB
import EmailLogParser from "../dist/emaillogparser.js";

/**************************************************************************
 * CONFIGURATION
 ***************************************************************************/

const __dirname = dirname(fileURLToPath(import.meta.url));

const parser = new EmailLogParser();

const T = "temporary";
const P = "permanent";

// Fixtures, as found in "./fixtures/" (anonymized real-world logs, with \
//   full expected results in "./fixtures/expected/")
// Notice: each fixture also lists its key expectations, reviewed by hand: \
//   [event, status, error type, error severity, basic code, enhanced code]
const FIXTURES = {
  default: {
    empty: null,
    not_postfix: null,
    date_rfc3339: ["delivery", "deferred", "reputation", T, "421", "4.7.28"]
  },

  events: {
    event_queued: ["queued", null, null, null, null, null],
    event_queued_null_sender: ["queued", null, null, null, null, null],
    event_message_id: ["message_id", null, null, null, null, null],
    event_removed: ["removed", null, null, null, null, null],
    event_removed_postsuper: ["removed", null, null, null, null, null],
    event_deleted: ["deleted", null, null, null, null, null],
    event_deleted_single: ["deleted", null, null, null, null, null],
    event_client: ["client", null, null, null, null, null],
    event_connect: ["connect", null, null, null, null, null],
    event_connect_localhost: ["connect", null, null, null, null, null],
    event_disconnect: ["disconnect", null, null, null, null, null],
    event_disconnect_no_command: ["disconnect", null, null, null, null, null],
    event_lost_connection: ["lost_connection", null, null, null, null, null],
    event_tls_error_inbound: ["tls_error", null, null, null, null, null],
    event_tls_error_library: ["tls_error", null, null, null, null, null],
    event_check_filter: ["check", null, null, null, null, null],
    event_check_reject: ["check", null, "relay_denied", P, "554", "5.7.1"],
    event_notification: ["notification", null, null, null, null, null],
    event_warning: ["warning", null, null, null, null, null],
    event_warning_no_mx: ["warning", null, null, null, null, null],
    event_statistics_interval: ["statistics", null, null, null, null, null],
    event_statistics_lookup: ["statistics", null, null, null, null, null],
    event_daemon_started: ["daemon_started", null, null, null, null, null],
    event_info_pix: ["info", null, null, null, null, null],
    event_info_smtputf8: ["info", null, null, null, null, null]
  },

  sent: {
    sent_gmail: ["delivery", "sent", null, null, "250", "2.0.0"],
    sent_outlook: ["delivery", "sent", null, null, "250", "2.6.0"]
  },

  deferred: {
    deferred_reputation_gmail: ["delivery", "deferred", "reputation", T, "421", "4.7.28"],
    deferred_reputation_outlook: ["delivery", "deferred", "reputation", T, "451", "4.7.650"],
    deferred_rate_limited: ["delivery", "deferred", "rate_limited", T, "450", "4.7.1"],
    deferred_rate_limited_suspended: ["delivery", "deferred", "rate_limited", T, "451", null],
    deferred_rate_limited_orange: ["delivery", "deferred", "rate_limited", T, "421", "4.2.0"],
    deferred_mailbox_full_gmail: ["delivery", "deferred", "mailbox_full", T, "452", "4.2.2"],
    deferred_recipient_rate_limited_gmail: ["delivery", "deferred", "recipient_rate_limited", T, "450", "4.2.1"],
    deferred_recipient_rate_limited_yandex: ["delivery", "deferred", "recipient_rate_limited", T, "450", "4.2.1"],
    deferred_relay_denied: ["delivery", "deferred", "relay_denied", T, "454", "4.7.1"],
    deferred_relay_denied_outlook_tenant: ["delivery", "deferred", "relay_denied", T, "451", "4.4.4"],
    deferred_greylisted: ["delivery", "deferred", "greylisted", T, "451", "4.7.1"],
    deferred_greylisted_postgrey: ["delivery", "deferred", "greylisted", T, "450", "4.2.0"],
    deferred_recipient_disabled: ["delivery", "deferred", "recipient_disabled", T, "450", "4.2.1"],
    deferred_no_such_recipient_unverified: ["delivery", "deferred", "no_such_recipient", T, "450", "4.1.1"],
    deferred_sender_rejected: ["delivery", "deferred", "sender_rejected", T, "450", "4.1.8"],
    deferred_server_error: ["delivery", "deferred", "server_error", T, "451", null],
    deferred_server_unknown: ["delivery", "deferred", "server_unknown", T, null, null],
    deferred_connection_timeout: ["delivery", "deferred", "connection_timeout", T, null, null],
    deferred_connection_timeout_suspended: ["delivery", "deferred", "connection_timeout", T, null, null],
    deferred_connection_refused: ["delivery", "deferred", "connection_refused", T, null, null],
    deferred_connection_lost: ["delivery", "deferred", "connection_lost", T, null, null],
    deferred_tls_failure: ["delivery", "deferred", "tls_failure", T, null, null],
    deferred_too_many_recipients: ["delivery", "deferred", "too_many_recipients", T, "452", "4.5.3"]
  },

  bounced: {
    bounced_no_such_recipient: ["delivery", "bounced", "no_such_recipient", P, "550", "5.1.1"],
    bounced_no_such_recipient_gmail: ["delivery", "bounced", "no_such_recipient", P, "550", "5.1.1"],
    bounced_no_such_recipient_outlook: ["delivery", "bounced", "no_such_recipient", P, "550", "5.4.1"],
    bounced_recipient_disabled_gmail: ["delivery", "bounced", "recipient_disabled", P, "550", "5.2.1"],
    bounced_recipient_disabled_yahoo: ["delivery", "bounced", "recipient_disabled", P, "554", null],
    bounced_mailbox_full: ["delivery", "bounced", "mailbox_full", P, "550", null],
    bounced_spam_content_gmail: ["delivery", "bounced", "spam_content", P, "550", "5.7.1"],
    bounced_spam_content_security: ["delivery", "bounced", "spam_content", P, "552", "5.7.0"],
    bounced_blocked_by_recipient: ["delivery", "bounced", "blocked_by_recipient", P, "550", "5.7.1"],
    bounced_blocked_by_recipient_mimecast: ["delivery", "bounced", "blocked_by_recipient", P, "550", null],
    bounced_policy_antispam_url: ["delivery", "bounced", "policy", P, "550", "5.7.1"],
    bounced_policy_blocked: ["delivery", "bounced", "policy", P, "550", null],
    bounced_policy_mimecast: ["delivery", "bounced", "policy", P, "550", null],
    bounced_policy_orange: ["delivery", "bounced", "policy", P, "550", "5.2.0"],
    bounced_authentication_failure_gmail: ["delivery", "bounced", "authentication_failure", P, "550", "5.7.26"],
    bounced_authentication_failure_orange: ["delivery", "bounced", "authentication_failure", P, "501", "5.1.0"],
    bounced_sender_rejected: ["delivery", "bounced", "sender_rejected", P, "550", "5.1.1"],
    bounced_server_unknown_nullmx: ["delivery", "bounced", "server_unknown", P, null, null],
    bounced_server_unknown_loop: ["delivery", "bounced", "server_unknown", P, null, null],
    bounced_too_many_recipients: ["delivery", "bounced", "too_many_recipients", P, "550", null],
    bounced_unsupported: ["delivery", "bounced", "unsupported", P, null, null],
    bounced_unknown: ["delivery", "bounced", "unknown", P, "550", null]
  },

  expired: {
    expired: ["delivery", "expired", "expired", P, null, null]
  },

  attempts: {
    attempt_reputation: ["delivery_attempt", null, "reputation", P, "554", null],
    attempt_reputation_gmail: ["delivery_attempt", null, "reputation", T, "421", "4.7.28"],
    attempt_mailbox_full_gmail: ["delivery_attempt", null, "mailbox_full", T, "452", "4.2.2"],
    attempt_connection_lost: ["delivery_attempt", null, "connection_lost", T, null, null],
    attempt_connection_lost_greeting: ["delivery_attempt", null, "connection_lost", T, null, null],
    attempt_connection_timeout: ["delivery_attempt", null, "connection_timeout", T, null, null],
    attempt_server_error: ["delivery_attempt", null, "server_error", T, "451", "4.3.2"],
    attempt_tls_failure: ["delivery_attempt", null, "tls_failure", T, null, null],
    attempt_unsupported: ["delivery_attempt", null, "unsupported", null, null, null]
  },

  connection_errors: {
    connection_error_timeout: ["connection_error", null, "connection_timeout", T, null, null],
    connection_error_refused: ["connection_error", null, "connection_refused", T, null, null],
    connection_error_no_route: ["connection_error", null, "server_unknown", T, null, null],
    connection_error_tls: ["tls_error", null, "tls_failure", T, null, null]
  }
};

// Beginnings of the patterns, so that hostile inputs reach every pattern
const HOSTILE_PREFIXES = [
  "", "Dec  7 12:00:00 ", "Dec  7 12:00:00 host ", "Dec  7 12:00:00 host postfix/smtp[1]: ",
  "2026-12-07T12:00:00 host postfix/smtp: ", "4ABC123DEF: ", "NOQUEUE: ", "to=", "to=<",
  "relay=", "relay=a[", "status=sent (", ", status=sent (", "said: ", "said: 550 ",
  "250 2.0.0 ", "421-4.7.28 ", "(in reply to ", "(in reply to end of ", "host a[1.1.1.1] said: ",
  "host a[", "connect to a[1.1.1.1]:25: ", "lost connection with ", "conversation with a[",
  "delivery temporarily suspended: ", "filter: header ", "reject: RCPT from ", "; from=",
  "sender non-delivery notification: ", "Deleted: ", "SSL_connect error to ",
  "lost connection after CONNECT from ", "disconnect from a[", "daemon started -- version ",
  "user ", "recipient ", "domain ", "SPF ", "account ", "exceeded ", "doesn't have a ",
  "your mail from ", "https://", "www.", "not ", "too many "
];

// Characters repeated after the beginnings, to break patterns that are not linear
const HOSTILE_UNITS = [
  " ", "\n", " \n", "x", "x ", "1", "12", "5.1.1 ", "<", "<a", ">", "(", "()", ")", "[", "]",
  ":", ": ", "=", "a=", ", ", ", a=", ", a=<", "status=", "\r\n", "\r", "\u2028", "A", "AB ",
  "-", "421-", "4.7.28 ", " from ", "; from=", ">: ", "a[1.1.1.1]", "@a "
];

/**************************************************************************
 * HELPERS
 ***************************************************************************/

// Inputs that open a pattern and never complete it, repeated on one line and on many lines
function hostileInputs() {
  const size = 32000;
  const inputs = [];

  HOSTILE_PREFIXES.forEach((prefix) => {
    HOSTILE_UNITS.forEach((unit) => {
      inputs.push(prefix + unit.repeat(Math.ceil(size / unit.length)));
      inputs.push((prefix + unit).repeat(Math.ceil(size / (prefix + unit).length)));
    });
  });

  return inputs;
}

function elapsed(run) {
  const start = performance.now();

  run();

  return performance.now() - start;
}

function flattenRegexes(entry) {
  if (entry instanceof RegExp) {
    return [entry];
  }

  return Object.values(entry).flatMap(flattenRegexes);
}

function readLog(name) {
  return fs.readFileSync(`${__dirname}/fixtures/${name}.txt`, "utf-8");
}

function readExpected(name) {
  return JSON.parse(
    fs.readFileSync(`${__dirname}/fixtures/expected/${name}.json`, "utf-8")
  );
}

function listFixtures() {
  return Object.values(FIXTURES).flatMap((group) => Object.keys(group));
}

function testFixtures(test, group) {
  Object.entries(group).forEach(([name, expectation]) => {
    const result = parser.read(readLog(name));

    // Full result (notice: round-trip through JSON, as stored)
    test.deepEqual(
      JSON.parse(JSON.stringify(result)), readExpected(name),
      `Fixture mismatch: ${name}`
    );

    // Key expectations
    if (expectation === null) {
      test.strictEqual(result.log, false, `Log: ${name}`);

      return;
    }

    const [event, status, type, severity, basic, enhanced] = expectation;
    const { data } = result;

    test.strictEqual(result.log, true, `Log: ${name}`);
    test.strictEqual(result.event, event, `Event: ${name}`);
    test.strictEqual(data.status, status, `Status: ${name}`);
    test.strictEqual(data.error?.type || null, type, `Error type: ${name}`);

    test.strictEqual(
      data.error?.temporary || false, severity === T, `Temporary: ${name}`
    );
    test.strictEqual(
      data.error?.permanent || false, severity === P, `Permanent: ${name}`
    );

    test.strictEqual(data.response?.code.basic || null, basic, `Basic code: ${name}`);
    test.strictEqual(data.response?.code.enhanced || null, enhanced, `Enhanced code: ${name}`);
  });
}

/**************************************************************************
 * TESTS
 ***************************************************************************/

export function testDefault(test) {
  testFixtures(test, FIXTURES.default);

  test.done();
}

export function testEvents(test) {
  testFixtures(test, FIXTURES.events);

  test.done();
}

export function testSent(test) {
  testFixtures(test, FIXTURES.sent);

  test.done();
}

export function testDeferred(test) {
  testFixtures(test, FIXTURES.deferred);

  test.done();
}

export function testBounced(test) {
  testFixtures(test, FIXTURES.bounced);

  test.done();
}

export function testExpired(test) {
  testFixtures(test, FIXTURES.expired);

  test.done();
}

export function testAttempts(test) {
  testFixtures(test, FIXTURES.attempts);

  test.done();
}

export function testConnectionErrors(test) {
  testFixtures(test, FIXTURES.connection_errors);

  test.done();
}

export function testDetails(test) {
  // Syslog header and queue ID
  const sent = parser.read(readLog("sent_gmail"));

  test.strictEqual(sent.line.date, "Dec 03 00:00:00");
  test.strictEqual(sent.line.host, "mailer");
  test.strictEqual(sent.line.program, "postfix/smtp");
  test.strictEqual(sent.line.service, "smtp");
  test.strictEqual(sent.line.pid, 40494);
  test.strictEqual(sent.line.queue_id, "3C4D5E6F7A");
  test.strictEqual(sent.data.recipient, "john@gmail.com");
  test.deepEqual(sent.data.relay, { hostname: "gmail-smtp-in.l.google.com", ip: "198.51.100.30", port: 25 });
  test.deepEqual(sent.data.delays, { before_queue: 0.1, in_queue: 0, connection: 0.06, transmission: 0.29 });

  // Sub-service (eg. "postfix/submissions/smtpd")
  const client = parser.read(readLog("event_client"));

  test.strictEqual(client.line.service, "smtpd");
  test.deepEqual(client.data.client, { hostname: "submitter-1.acme.net", ip: "192.0.2.10", port: null });

  // Multi-line response, with repeated codes
  const gmail = parser.read(readLog("deferred_reputation_gmail"));

  test.strictEqual(gmail.data.response.command, "DATA");
  test.strictEqual(gmail.data.response.server.hostname, "alt1.gmail-smtp-in.l.google.com");
  test.ok(gmail.data.response.label.startsWith("Gmail has detected an unusual rate of mail originating from your SPF domain"));
  test.ok(gmail.data.response.label.includes("421") === false);
  test.strictEqual(gmail.data.error.spam, true);

  // Suspended delivery
  const suspended = parser.read(readLog("deferred_connection_timeout_suspended"));

  test.strictEqual(suspended.data.response.suspended, true);
  test.strictEqual(suspended.data.response.server.hostname, "phone.acme.com");
  test.strictEqual(suspended.data.response.label, "Connection timed out");

  // Lost connection keeps its meaning
  const lost = parser.read(readLog("attempt_connection_lost"));

  test.strictEqual(lost.data.response.label, "Lost connection while sending RCPT TO");
  test.strictEqual(lost.data.response.command, "RCPT TO");

  // Expired message, with status detail
  const expired = parser.read(readLog("expired"));

  test.strictEqual(expired.data.sender, "bounces+0a1b2c3d4e5f6000@support.acme.com");
  test.strictEqual(expired.data.response, null);

  // Null sender
  test.strictEqual(parser.read(readLog("event_queued_null_sender")).data.sender, null);

  // Check (header filter)
  const filter = parser.read(readLog("event_check_filter"));

  test.deepEqual(filter.data.check, {
    action: "filter", target: "header", text: "X-Mailer-Host: 1", argument: "relay:"
  });
  test.strictEqual(filter.data.sender, "bounces+0a1b2c3d4e5f6000@support.acme.com");
  test.strictEqual(filter.data.recipient, "john@gmail.com");
  test.strictEqual(filter.data.client.hostname, "submitter-1.acme.net");
  test.strictEqual(filter.data.fields.helo, "<outbound-1.acme.net>");

  // Check (rejection)
  const reject = parser.read(readLog("event_check_reject"));

  test.strictEqual(reject.data.check.action, "reject");
  test.strictEqual(reject.data.check.target, "RCPT");
  test.strictEqual(reject.data.client.ip, "198.51.100.7");
  test.strictEqual(reject.data.response.label, "<spam@acme.com>: Relay access denied");

  // Notification
  test.strictEqual(parser.read(readLog("event_notification")).data.related_queue_id, "7A8B9C0D1E");

  // Disconnection commands
  const disconnect = parser.read(readLog("event_disconnect"));

  test.strictEqual(disconnect.data.fields.commands, "5");
  test.strictEqual(disconnect.data.client.ip, "192.0.2.10");

  // Outbound connection error (remote server is the relay)
  const refused = parser.read(readLog("connection_error_refused"));

  test.deepEqual(refused.data.relay, { hostname: "mx.acme.be", ip: "198.51.100.48", port: 25 });
  test.strictEqual(refused.data.client.hostname, null);

  // RFC 3339 date and long queue ID
  const rfc = parser.read(readLog("date_rfc3339"));

  test.strictEqual(rfc.line.date, "2026-12-07T12:00:02.123456+00:00");
  test.strictEqual(rfc.line.queue_id, "4dLkvq2kJlz1xyz");

  test.done();
}

export function testErrorGroups(test) {
  // Expected group of each error type (notice: groups are public reasons)
  const GROUPS = {
    deferred_reputation_gmail: "sender_reputation",
    deferred_reputation_outlook: "sender_reputation",
    deferred_rate_limited: "sender_reputation",
    deferred_rate_limited_orange: "sender_reputation",
    bounced_no_such_recipient: "recipient_invalid",
    bounced_no_such_recipient_outlook: "recipient_invalid",
    bounced_recipient_disabled_gmail: "recipient_invalid",
    deferred_relay_denied: "domain_invalid",
    deferred_relay_denied_outlook_tenant: "domain_invalid",
    bounced_server_unknown_nullmx: "domain_invalid",
    deferred_mailbox_full_gmail: "mailbox_full",
    bounced_spam_content_gmail: "rejected_spam",
    bounced_authentication_failure_gmail: "rejected_policy",
    bounced_authentication_failure_orange: "rejected_policy",
    bounced_blocked_by_recipient: "rejected_policy",
    bounced_policy_mimecast: "rejected_policy",
    bounced_too_many_recipients: "rejected_message",
    bounced_unsupported: "rejected_message",
    deferred_greylisted: "server_unavailable",
    deferred_connection_timeout: "server_unavailable",
    deferred_recipient_rate_limited_gmail: "server_unavailable",
    deferred_tls_failure: "server_unavailable",
    expired: "expired",
    bounced_unknown: "unknown"
  };

  Object.entries(GROUPS).forEach(([name, group]) => {
    test.strictEqual(parser.read(readLog(name)).data.error.group, group, `Group: ${name}`);
  });

  // Every error has a group
  listFixtures().forEach((name) => {
    const error = parser.read(readLog(name)).data?.error;

    if (error) {
      test.ok(typeof error.group === "string", `Missing group: ${name}`);
    }
  });

  test.done();
}

export function testReadResponse(test) {
  // Same results as full lines, from the status and reason alone (eg. as \
  //   extracted by a log shipper: "status=bounced (<reason>)")
  listFixtures().forEach((name) => {
    const line = readLog(name).trim();
    const full = parser.read(line);

    if (full.event !== "delivery") {
      return;
    }

    const reason = line.match(/ status=[A-Za-z]+ \((.*)\)$/);
    const result = parser.readResponse(reason ? reason[1] : "", full.data.status);

    test.deepEqual(result.response, full.data.response, `Response: ${name}`);
    test.deepEqual(result.error, full.data.error, `Error: ${name}`);
  });

  // Expired, without reason
  const expired = parser.readResponse("", "expired");

  test.strictEqual(expired.response, null);
  test.strictEqual(expired.error.type, "expired");
  test.strictEqual(expired.error.permanent, true);

  // Success, and unknown statuses without reason (eg. "done")
  test.strictEqual(parser.readResponse("250 2.0.0 OK", "sent").error, null);
  test.strictEqual(parser.readResponse("", "done").error, null);
  test.deepEqual(parser.readResponse(null, null), { response: null, error: null });

  // Statuses are case-insensitive
  test.strictEqual(parser.readResponse("", "SOFTBOUNCE").error.temporary, true);

  // No status, failure response
  const nostatus = parser.readResponse(
    "host mx.acme.com[198.51.100.1] said: 550 5.1.1 <john@acme.com>: User unknown (in reply to RCPT TO command)"
  );

  test.strictEqual(nostatus.error.type, "no_such_recipient");
  test.strictEqual(nostatus.error.permanent, true);

  // Unknown response prefix (codes are still found)
  const unknown = parser.readResponse(
    "remote mx.acme.com[198.51.100.1] answered: 550 5.1.1 This recipient cannot be located", "bounced"
  );

  test.strictEqual(unknown.response.code.basic, "550");
  test.strictEqual(unknown.response.code.enhanced, "5.1.1");
  test.strictEqual(unknown.error.type, "no_such_recipient");

  test.done();
}

export function testReadAll(test) {
  const names = listFixtures().filter((name) => !["empty", "not_postfix"].includes(name));
  const text = names.map(readLog).join("\n") + "\n\n";
  const results = parser.readAll(text);

  test.equal(results.length, names.length);

  results.forEach((result) => {
    test.equal(result.log, true);
  });

  test.done();
}

export function testFixturesAreListed(test) {
  // Every fixture must be tested, and have an expected result
  const listed = listFixtures().sort();

  const found = fs.readdirSync(`${__dirname}/fixtures`)
    .filter((file) => file.endsWith(".txt"))
    .map((file) => file.slice(0, -4))
    .sort();

  test.deepEqual(found, listed);

  listed.forEach((name) => {
    test.ok(
      fs.existsSync(`${__dirname}/fixtures/expected/${name}.json`),
      `Missing expected result: ${name}`
    );
  });

  test.done();
}

export function testFixturesAreAnonymized(test) {
  // Only documentation IPs (RFC 5737) and localhost are allowed in fixtures
  const allowed = /^(?:192\.0\.2|198\.51\.100|203\.0\.113)\.\d{1,3}$|^127\.0\.0\.1$/;

  listFixtures().forEach((name) => {
    const ips = readLog(name).match(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g) || [];

    ips.forEach((ip) => {
      test.ok(allowed.test(ip), `Non-anonymized IP in ${name}: ${ip}`);
    });
  });

  test.done();
}

export function testRegexesStayLinear(test) {
  // Linear patterns take ~1ms on these inputs; backtracking ones take seconds or never end
  const inputs = hostileInputs();
  const context = vm.createContext({});

  flattenRegexes(parser.parser.__regexes).forEach((regex) => {
    const worst = Math.max(...inputs.map((text) => {
      Object.assign(context, { source: regex.source, flags: regex.flags, text });

      // The vm timeout interrupts a regex stuck in backtracking, so the test fails instead of hanging
      try {
        return elapsed(() => {
          vm.runInContext(
            "[...text.matchAll(new RegExp(source, flags.includes('g') ? flags : flags + 'g'))]",
            context,
            { timeout: 1000 }
          );
        });
      } catch (error) {
        return Infinity;
      }
    }));

    test.ok(worst < 100, `${worst.toFixed(0)}ms for ${regex.source}`);
  });

  test.done();
}

export function testParserStaysLinear(test) {
  hostileInputs().forEach((text) => {
    const duration = elapsed(() => parser.readAll(text));

    test.ok(duration < 1000, `${duration.toFixed(0)}ms on ${JSON.stringify(text.slice(0, 40))}`);
  });

  test.done();
}
