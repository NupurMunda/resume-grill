/**
 * Removes personal details before any text reaches a model.
 * Best effort: pattern matching cannot promise to catch every address or name.
 */

const SECTION_HEADING =
  /^\s*(?:(?:professional|career)\s+)?(?:summary|objective|profile|about(?:\s+me)?|education|(?:work\s+|professional\s+|relevant\s+)?experience|employment(?:\s+history)?|internships?|(?:technical\s+|core\s+|key\s+)?skills?(?:\s+summary)?|(?:academic\s+|personal\s+|key\s+|selected\s+)?projects?|achievements?|certifications?|coursework|publications?)\s*(?::.*|[\-–—|]?\s*)$/i;

/** A header is short. A first heading further down means we missed an earlier one. */
const MAX_HEADER_LINES = 12;

const EMAIL = /[\w.+-]+\s?@\s?[\w-]+(?:\.[\w-]+)+/g;
const SCHEME_URL = /\b(?:https?:\/\/|www\.)\S+/gi;
// domain.tld/path, e.g. linkedin.com/in/someone
const PATH_URL = /\b(?:[a-z0-9-]+\.)+[a-z]{2,}\/[^\s|,]*/gi;
// Bare domains only for endings that aren't also tech names (Node.js, Socket.io, ASP.NET).
const BARE_DOMAIN = /\b(?:[a-z0-9-]+\.)+(?:com|org|edu|co\.in|ac\.in)\b/gi;
const PHONE_CANDIDATE = /(?<![\w.])\+?\(?\d[\d\s().-]{8,}\d(?![\w%])/g;
const ADDRESS_LINE =
  /^.*(?:\b(?:address|flat no|house no|h\.no|plot no|apartment|street|road|nagar|colony|sector[\s-]?\d+)\b.*\b\d{3}\s?\d{3}\b|^\s*address\s*[:\-]).*$/gim;

function redactPatterns(text: string): string {
  return text
    .replace(ADDRESS_LINE, "[address removed]")
    .replace(EMAIL, "[email removed]")
    .replace(SCHEME_URL, "[link removed]")
    .replace(PATH_URL, "[link removed]")
    .replace(BARE_DOMAIN, "[link removed]")
    .replace(PHONE_CANDIDATE, (match) => {
      const digits = match.replace(/\D/g, "").length;
      const isYearList = /^\s*(?:(?:19|20)\d\d[\s().-]*)+$/.test(match);
      return digits >= 10 && digits <= 15 && !isYearList ? "[phone removed]" : match;
    });
}

const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export function redact(raw: string): string {
  const lines = raw.replace(/\r\n?/g, "\n").split("\n");
  const firstHeading = lines.findIndex((line) => SECTION_HEADING.test(line));
  const firstText = lines.findIndex((line) => line.trim() !== "");

  // The header above the first section holds name, address and contacts: drop it whole.
  // Without a recognisable heading near the top, drop only the first line, normally the name.
  const hasHeader = firstHeading >= 0 && firstHeading - firstText <= MAX_HEADER_LINES;
  const bodyStart = hasHeader ? firstHeading : firstHeading === firstText ? firstText : firstText + 1;
  let text = redactPatterns(lines.slice(bodyStart).join("\n"));

  // The name often reappears in footers or project links.
  const name = (lines[firstText] ?? "").split(/[|,•·]/)[0].trim();
  if (firstHeading !== firstText && /^[\p{L}.' -]{3,60}$/u.test(name)) {
    text = text.replace(new RegExp(`(?<![\\p{L}])${escapeRegExp(name)}(?![\\p{L}])`, "giu"), "[name removed]");
  }

  return text.replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
}
