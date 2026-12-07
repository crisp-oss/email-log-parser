Changelog
=========

## v1.1.0

- Group error types in `error.group`, coarse reasons meaningful to end users.

## v1.0.0

- Initial release.
- Parse Postfix log lines: syslog header (BSD and RFC 3339 dates), program, PID and queue ID.
- Detect line events (delivery, delivery attempt, queued, removed, check, connection, notification, etc.).
- Parse `key=value` fields: sender, recipient, original recipient, message ID, client, relay, size, delays, DSN and status.
- Parse remote responses: server, basic and enhanced codes, SMTP command and label (including multi-line responses).
- Classify delivery errors by type, as temporary or permanent.
- Add `readResponse(reason, status)`, to parse a delivery response alone (eg. from a log shipper).
- Find SMTP codes anywhere in responses, when they do not start with them.
- Add a coverage script, to measure parsing coverage over raw logs.
- Add anonymized fixtures from real-world logs.
- Add ReDoS regression tests, running hostile inputs against every regex.
