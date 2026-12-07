/*
 * This file is part of email-log-parser
 *
 * Copyright (c) 2026 Crisp IM SAS
 * All rights belong to Crisp IM SAS
 */

/**************************************************************************
 * CONSTANTS
 ***************************************************************************/

// Notice: patterns must stay linear on backtracking engines: no nested or \
//   adjacent unbounded quantifiers, and every scan is either bounded, or \
//   stopped by a character that also starts the pattern (so that repeated \
//   starts never rescan the same text)

// "host.acme.com[1.2.3.4]" or "host.acme.com[1.2.3.4]:25"
const SERVER = "([^\\s\\[\\]]{1,255})\\[([^\\s\\[\\]]{0,64})\\](?::(\\d{1,5}))?";

const REGEXES = {
  line_split: /\r?\n/,

  // Notice: only the first line of a text is parsed
  line_terminator: /[\n\r\u2028\u2029]/,

  // "Dec  7 12:00:00" (BSD syslog) or "2026-12-07T12:00:00.123456+00:00" \
  //   (RFC 3339 syslog)
  header: new RegExp(
    "^(" +
      "[A-Z][a-z]{2} {1,2}\\d{1,2} \\d{2}:\\d{2}:\\d{2}|" +
      "\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}(?:\\.\\d{1,9})?" +
        "(?:Z|[+-]\\d{2}:?\\d{2})?" +
    ") " +
    "([^\\s\\[\\]:]{1,255}) " +
    "([^\\s\\[\\]:]{1,255})(?:\\[(\\d{1,10})\\])?: " +
    "(.*)$"
  ),

  // "4ABC123DEF" (short hex queue ID), "4dLkvq2kJlz1xyz" (long queue ID, \
  //   no vowels), or "NOQUEUE"
  queue_id: (
    /^(NOQUEUE|[0-9A-F]{5,20}|[0-9B-DF-HJ-NP-TV-Zb-df-hj-np-tv-z]{10,20}): (.*)$/
  ),

  // "to=<john@acme.com>", "relay=mx.acme.com[1.2.3.4]:25", "delay=1.2", \
  //   "commands=5" (comma or space separated)
  field: /(?:^|[\s,;])([a-z_\-]{1,32})=(<[^<>]{0,1000}>|[^,;\s]{0,1000})/g,

  address: /^<([^<>]{0,1000})>$/,

  server: new RegExp(`^${SERVER}$`),

  // Notice: events are matched on the message, once the queue ID is removed
  events: {
    // "status=sent (250 2.0.0 OK)" or "status=expired, returned to sender"
    status: /(?:^|, )status=([A-Za-z]{1,32})/,

    message_id: /^(?:resent-)?message-id=/,
    client: /^client=/,
    queued: /^from=/,
    removed: /^removed$/,
    deleted: /^Deleted: (\d{1,10}) messages?$/,

    // "sender non-delivery notification: 4ABC123DEF"
    notification: (
      /^(?:sender|postmaster) [a-z\- ]{1,40} notification: ([0-9A-Za-z]{5,20})$/
    ),

    // "filter: header X-Mailer: Acme from host[1.2.3.4]; from=<...> ..." or \
    //   "reject: RCPT from host[1.2.3.4]: 554 5.7.1 ...; from=<...> ..."
    check: /^([a-z_]{1,20}): (header|body|[A-Z][A-Z\-]{1,30}(?= from )) /,

    connect: new RegExp(`^connect from ${SERVER}`),
    disconnect: new RegExp(`^disconnect from ${SERVER}`),

    // "lost connection after CONNECT from host[1.2.3.4]"
    lost_connection: new RegExp(
      `^(?:lost connection|timeout) after [A-Z\\-]{1,30} ` +
        `(?:\\(\\d{1,20} bytes\\) )?from ${SERVER}`
    ),

    // "SSL_accept error from host[1.2.3.4]: -1"
    tls_error: [
      new RegExp(`^SSL_(?:accept|connect) error (?:from|to) ${SERVER}`),
      /^warning: TLS library problem: /
    ],

    warning: /^warning: /,
    statistics: /^statistics: /,
    daemon_started: /^daemon started -- version ([^\s,]{1,40})/,

    info: [
      /^enabling PIX workarounds: /,
      /^host \S{1,255} offers /
    ]
  },

  response: {
    // Notice: logged when delivery to a destination is put on hold
    suspended: /^delivery temporarily suspended: /,

    // "host mx.acme.com[1.2.3.4] said: ", "connect to mx.acme.com[1.2.3.4]:25: "
    server: new RegExp(
      "^(?:host|connect to|lost connection with|conversation with) " +
        `${SERVER}(?: said| refused to talk to me)?:? `
    ),

    // "lost connection with mx.acme.com[1.2.3.4] while sending RCPT TO"
    lost_connection: /^lost connection with /,

    // "550 5.1.1 User unknown" or "421-4.7.28 Rate limited"
    code: /^(\d{3})(?:[ \-]#?(\d\.\d{1,3}\.\d{1,3}))?(?=[ \-]|$)/,

    // Notice: fallback when the response does not start with codes (eg. an \
    //   unknown prefix); an enhanced code is required, to avoid matching \
    //   numbers (eg. "remote said: 550 5.1.1 User unknown")
    code_anywhere: /(?:^|\s)([245]\d{2})[ \-]#?(\d\.\d{1,3}\.\d{1,3})(?=[\s,;:.)]|$)/,

    // "(in reply to RCPT TO command)"
    command_reply: /\(in reply to (?:end of )?([A-Z ]{1,40}) command\)$/,

    // "timed out while sending MAIL FROM"
    command_while: / while sending ([A-Za-z ]{1,40})$/,

    // Notice: codes may be repeated in multi-line responses (eg. \
    //   "421-4.7.28 Gmail has detected 421-4.7.28 an unusual rate")
    code_repeat: /(?:^|\s)\d{3}[ \-]#?(?:\d\.\d{1,3}\.\d{1,3}(?=\s|$))?/g,

    whitespace: /\s+/g
  },

  dsn: /^\d\.\d{1,3}\.\d{1,3}$/,

  // Notice: URLs are not classified (eg. "https://antispam.acme.com/")
  url: /\b(?:https?:\/\/|www\.)\S{1,2000}/gi,

  // Notice: error types are matched in order, first match wins
  error_types: {
    greylisted: [
      /gr[ae]y-?list/i,
      /first contact from a new sender|not yet authorized to deliver/i
    ],

    relay_denied: [
      /relay(?:ing)? (?:access )?(?:denied|not (?:allowed|permitted))/i,
      /(?:not permitted|unable) to relay/i,
      /open relay not allowed/i,
      /incoming to a recipient domain configured in a hosted tenant/i, // Outlook
      /unauthenticated relaying|requires authentication when attempting to send to a non-local/i
    ],

    mailbox_full: [
      /out of storage|insufficient (?:system )?storage|exceeded storage/i,
      /over ?quota|quota (?:exceeded|full)|exceeded (?:\S{1,20} )?quota/i,
      /mailbox (?:is )?full|mail ?box full|inbox (?:is )?full/i,
      /inode limit|blocks limit|disk quota/i,
      /mailbox limit|account limit exceeded/i,
      /bo[iî]te (?:aux lettres )?pleine/i
    ],

    recipient_rate_limited: [
      /receiving mail at a rate/i, // Gmail
      /recipient has exceeded (?:the )?message rate/i,
      /too many messages for this (?:recipient|mailbox|user)/i
    ],

    reputation: [
      /reputation/i,
      /unusual rate of (?:unsolicited )?mail/i, // Gmail
      /\b(?:rbls?|dnsbl|uribl)\b/i,
      /black ?list|block ?list|is listed|listed (?:on|in|at|by)/i,
      /spamhaus|abusix|barracuda|spamcop|sorbs|cloudmark/i,
      /too many spams? from your ip/i,
      /user complaints/i, // Yahoo
      /bloqu[ée]e? par/i
    ],

    rate_limited: [
      /rate[ \-]?limit/i,
      /too (?:much|many) (?:mail|messages|connections|emails)/i,
      /slow down|throttl/i,
      /limit for processing requests/i,
      /maximum number of connections|too many (?:concurrent )?(?:sessions|connections)/i,
      /your mail from \S{1,64} was deferred/i, // iCloud
      /service refus|trop de connexions/i // Orange
    ],

    authentication_failure: [
      /sender is unauthenticated/i,
      /\b(?:spf|dkim|dmarc)\b[^.]{0,60}\b(?:fail\w{0,10}|not pass|reject\w{0,10}|policy)\b/i,
      /authentication (?:failed|failure|required)/i
    ],

    spam_content: [
      /spam|unsolicited|junk/i,
      /banned (?:mail-)?content|flagged for abuse|content violation/i,
      /security issue|virus|malware|phishing|suspicious/i,
      /content (?:rejected|filter)|message content/i
    ],

    blocked_by_recipient: [
      /blocked senders|blocked by (?:the )?(?:recipient|user)/i,
      /sender (?:manually )?blocked by recipient/i,
      /user (?:entry|rules)/i,
      /address has been suppressed/i
    ],

    sender_rejected: [
      /sender address rejected|sender (?:domain|address) (?:not found|unknown|invalid)/i,
      /unauthorized sender|sender verify failed|sender rejected/i
    ],

    too_many_recipients: [
      /too many recipients/i
    ],

    message_too_large: [
      /message (?:size|too (?:big|large))|size (?:limit|exceeds)/i,
      /exceeds (?:the )?(?:maximum|size)/i
    ],

    server_unknown: [
      /host or domain name not found|name service error/i,
      /does not accept mail|nullmx|loops back to myself/i,
      /no such domain|domain \S{1,255} is not hosted here|not bound to any/i,
      /domain (?:name )?(?:not found|does not exist)|host not found/i,
      /no mx host|no route to host/i
    ],

    recipient_disabled: [
      /inactive|(?<!might be )disabled|deactivated|suspended|terminated/i,
      /no longer (?:active|available|in use)/i
    ],

    no_such_recipient: [
      /do(?:es)?(?:n['’]?t| not) exist|dosn['’]?t exist/i,
      /no such (?:user|recipient|mailbox|account|address)/i,
      new RegExp(
        "(?:user|recipient|mailbox|address|account) (?:\\S{1,320} )?" +
          "(?:unknown|not found|unavailable|invalid)",
        "i"
      ),
      /unknown (?:user|recipient|mailbox|address)|invalid (?:user|recipient|mailbox|address)/i,
      /no mailbox|unverified address|undeliverable address|marked as invalid/i,
      /(?:recipient|address) rejected|recipient not found/i,
      /unable to receive email/i,
      /unrout(?:e)?able address|no such person|no longer on system/i,
      /n[aã]o existe/i,
      /recipient not known|doesn['’]?t have an? \S{1,255} account/i
    ],

    connection_timeout: [
      /timed out|timeout/i
    ],

    connection_refused: [
      /connection refused|network is unreachable|host is unreachable/i
    ],

    connection_lost: [
      /lost connection|connection reset|broken pipe/i
    ],

    tls_failure: [
      /\b(?:tls|ssl|starttls)\b|ssl_|handshake/i
    ],

    unsupported: [
      /smtputf8|8bitmime/i
    ],

    server_error: [
      /temporar(?:y|ily)|internal|local (?:problem|error)/i,
      /server (?:busy|error)|ports are busy|resources? (?:temporarily )?unavailable/i,
      /temporarily rejected|lookup failure/i,
      /try (?:again )?later/i,
      /service (?:currently )?(?:not )?(?:un)?available|system resources/i,
      /too much load|unable to process|failed to process|upstream error/i,
      /too many errors|not proxied/i
    ],

    policy: [
      /polic(?:y|ies)|pol[ií]tica|anti-?spoofing|not allowed|prohibited/i,
      /not authori[sz]ed|no est[aá]s autorizado|delivery requirements/i,
      /access denied|rejected|refused|blocked|denied/i
    ]
  },

  blocked: /is listed|blocked|block ?list|black ?list|banned|denied|dnsbl/i,
  spam: /spam|unsolicited/i
};

/**************************************************************************
 * EXPORTS
 ***************************************************************************/

export default REGEXES;
