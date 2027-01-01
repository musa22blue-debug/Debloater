// Refine AI 6 — readable content extraction and robots.txt rules.
// Pure helpers: no network and no state. extractReadable prefers the DOM
// when a browser document is present and falls back to a regex reader in Node.

const NOISE_TAGS = "script|style|nav|header|footer|aside|form|noscript|svg|canvas|iframe|template|button|select|textarea";

const NAMED_ENTITIES = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ",
  ndash: "–", mdash: "—", hellip: "…", rsquo: "’", lsquo: "‘",
  ldquo: "“", rdquo: "”", copy: "©", reg: "®", trade: "™",
  middot: "·", bull: "•", laquo: "«", raquo: "»", times: "×",
  divide: "÷", deg: "°", euro: "€", pound: "£", yen: "¥", cent: "¢",
  sect: "§", para: "¶", shy: "", zwnj: "", zwj: "",
};

/** Decode numeric and common named HTML entities. Unknown entities stay as-is. */
export function decodeEntities(value) {
  return String(value || "").replace(/&(#x[0-9a-f]+|#\d+|[a-z][a-z0-9]+);/gi, (match, body) => {
    const lower = body.toLowerCase();
    if (lower.startsWith("#x")) {
      const code = Number.parseInt(lower.slice(2), 16);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : match;
    }
    if (lower.startsWith("#")) {
      const code = Number.parseInt(lower.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : match;
    }
    return Object.prototype.hasOwnProperty.call(NAMED_ENTITIES, lower) ? NAMED_ENTITIES[lower] : match;
  });
}

/** Hostname without a leading www, or an empty string for an invalid URL. */
export function sourceSite(url) {
  try {
    return new URL(String(url || "")).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return "";
  }
}

function tidy(text) {
  return String(text || "")
    .replace(/\u00a0/g, " ")
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) => line.replace(/[ \t\f\v]+/g, " ").replace(/^ +| +$/g, ""))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/\s+([.,;:!?)\]])/g, "$1")
    .trim();
}

function stripTags(html) {
  return decodeEntities(String(html || "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim());
}

function normaliseDate(value) {
  const raw = String(value || "").replace(/\s+/g, " ").trim();
  if (!raw) return null;
  const parsed = Date.parse(raw);
  if (!Number.isNaN(parsed)) return new Date(parsed).toISOString();
  return raw.slice(0, 40);
}

function metaMap(html) {
  const map = new Map();
  const tags = String(html || "").match(/<meta\b[^>]*>/gi) || [];
  for (const tag of tags) {
    const keyMatch = tag.match(/\b(?:property|name|itemprop)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
    const contentMatch = tag.match(/\bcontent\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
    if (!keyMatch || !contentMatch) continue;
    const key = (keyMatch[1] || keyMatch[2] || keyMatch[3] || "").toLowerCase().trim();
    const content = decodeEntities(contentMatch[1] || contentMatch[2] || contentMatch[3] || "").trim();
    if (!key || !content) continue;
    if (!map.has(key)) map.set(key, content);
  }
  return map;
}

function readMetadata(html, url) {
  const metas = metaMap(html);
  const titleTag = String(html || "").match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
  const title = (metas.get("og:title") || metas.get("twitter:title") || (titleTag ? stripTags(titleTag[1]) : "") || "").slice(0, 300);
  const siteName = (metas.get("og:site_name") || metas.get("application-name") || sourceSite(url) || "").slice(0, 120);
  const byline = (metas.get("author") || metas.get("article:author") || metas.get("byl") || "").slice(0, 160) || null;
  const dateKeys = [
    "article:published_time", "og:published_time", "datepublished", "date", "dc.date.issued",
    "pubdate", "publishdate", "citation_publication_date", "citation_date", "dcterms.created",
  ];
  let publishedAt = null;
  for (const key of dateKeys) {
    if (metas.get(key)) { publishedAt = normaliseDate(metas.get(key)); break; }
  }
  if (!publishedAt) {
    const ld = String(html || "").match(/"datePublished"\s*:\s*"([^"]{4,60})"/i);
    if (ld) publishedAt = normaliseDate(ld[1]);
  }
  return { title, siteName, byline, publishedAt };
}

/** Extract resolved http(s) links from raw HTML. Never throws. */
export function extractLinks(html, baseUrl) {
  const out = [];
  const seen = new Set();
  try {
    const source = String(html || "");
    const pattern = /<a\b([^>]*)>([\s\S]*?)<\/a>/gi;
    let match;
    while ((match = pattern.exec(source)) && out.length < 200) {
      const attrs = match[1] || "";
      const hrefMatch = attrs.match(/\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
      if (!hrefMatch) continue;
      const rawHref = decodeEntities(hrefMatch[1] || hrefMatch[2] || hrefMatch[3] || "").trim();
      if (!rawHref || rawHref.startsWith("#")) continue;
      if (/^(?:javascript|mailto|tel|data|blob):/i.test(rawHref)) continue;
      let resolved;
      try {
        resolved = new URL(rawHref, baseUrl);
      } catch {
        continue;
      }
      if (resolved.protocol !== "http:" && resolved.protocol !== "https:") continue;
      resolved.hash = "";
      const href = resolved.href;
      if (seen.has(href)) continue;
      seen.add(href);
      const text = stripTags(match[2] || "").slice(0, 200) || href;
      out.push({ text, href });
    }
  } catch {
    /* odd markup must never break extraction */
  }
  return out;
}

/* ------------------------------ DOM reader ------------------------------ */

const BLOCK_TAGS = /^(?:p|div|section|article|main|h[1-6]|li|ul|ol|tr|table|blockquote|pre|figure|figcaption|dd|dt|dl|hr)$/;

function domText(node) {
  let out = "";
  const walk = (current) => {
    if (!current) return;
    if (current.nodeType === 3) {
      out += String(current.nodeValue || "").replace(/\s+/g, " ");
      return;
    }
    if (current.nodeType !== 1) return;
    const tag = current.tagName.toLowerCase();
    if (tag === "br") { out += "\n"; return; }
    if (tag === "td" || tag === "th") {
      for (const child of current.childNodes) walk(child);
      out += " | ";
      return;
    }
    if (tag === "tr") {
      for (const child of current.childNodes) walk(child);
      out = `${out.replace(/\s*\|\s*$/, "")}\n`;
      return;
    }
    const heading = /^h([1-6])$/.exec(tag);
    if (heading) {
      out += `\n\n${"#".repeat(Number(heading[1]))} `;
      for (const child of current.childNodes) walk(child);
      out += "\n\n";
      return;
    }
    const block = BLOCK_TAGS.test(tag);
    if (block) {
      out += "\n";
      if (tag === "li") out += "- ";
    }
    for (const child of current.childNodes) walk(child);
    if (block) out += "\n";
  };
  walk(node);
  return tidy(out);
}

function readWithDom(html, url) {
  if (typeof DOMParser === "undefined") return null;
  let doc;
  try {
    doc = new DOMParser().parseFromString(String(html || ""), "text/html");
  } catch {
    return null;
  }
  if (!doc || !doc.body) return null;
  const metadata = readMetadata(html, url);
  const headings = [];
  doc.querySelectorAll("h1, h2, h3, h4, h5, h6").forEach((node) => {
    const text = String(node.textContent || "").replace(/\s+/g, " ").trim();
    if (text) headings.push(text.slice(0, 200));
  });
  const links = [];
  const seen = new Set();
  doc.querySelectorAll("a[href]").forEach((node) => {
    if (links.length >= 200) return;
    const rawHref = String(node.getAttribute("href") || "").trim();
    if (!rawHref || rawHref.startsWith("#") || /^(?:javascript|mailto|tel|data|blob):/i.test(rawHref)) return;
    try {
      const resolved = new URL(rawHref, url);
      if (resolved.protocol !== "http:" && resolved.protocol !== "https:") return;
      resolved.hash = "";
      if (seen.has(resolved.href)) return;
      seen.add(resolved.href);
      const text = String(node.textContent || "").replace(/\s+/g, " ").trim().slice(0, 200) || resolved.href;
      links.push({ text, href: resolved.href });
    } catch {
      /* skip bad href */
    }
  });
  // Prefer the article, then main, then body. Skip a stub article or main that
  // has no readable text, so a page with an empty teaser block still works.
  const roots = [];
  const article = doc.querySelector("article");
  const main = doc.querySelector("main");
  if (article) roots.push(article);
  if (main) roots.push(main);
  roots.push(doc.body);
  let text = "";
  let best = "";
  for (const root of roots) {
    const clone = root.cloneNode(true);
    clone.querySelectorAll("script, style, nav, header, footer, aside, form, noscript, svg, canvas, iframe, template, button, select, textarea").forEach((node) => node.remove());
    const candidate = domText(clone);
    if (candidate.length > best.length) best = candidate;
    if (candidate.length >= 20) { text = candidate; break; }
  }
  if (!text) text = best;
  const title = metadata.title || headings[0] || metadata.siteName || sourceSite(url);
  return {
    title,
    siteName: metadata.siteName,
    byline: metadata.byline,
    publishedAt: metadata.publishedAt,
    text,
    headings,
    links,
    wordCount: text ? text.split(/\s+/).filter(Boolean).length : 0,
    method: "dom",
  };
}

/* ----------------------------- Regex reader ----------------------------- */

function firstBlock(html, tag) {
  const re = new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)<\\/${tag}>`, "i");
  const match = re.exec(html);
  return match ? match[1] : "";
}

/**
 * Remove noise containers (script, nav, aside, form...) with a balanced scan.
 * Nested tags of the same or different names are removed whole, so no inner
 * text leaks out as readable page text.
 */
function stripNoise(html) {
  const source = String(html || "").replace(/<!--[\s\S]*?-->/g, " ");
  const tagPattern = new RegExp(`<(\\/?)(${NOISE_TAGS})\\b[^>]*>`, "gi");
  let out = "";
  let lastIndex = 0;
  const stack = [];
  let match;
  while ((match = tagPattern.exec(source))) {
    const closing = match[1] === "/";
    const name = match[2].toLowerCase();
    const selfClosing = /\/\s*>$/.test(match[0]);
    if (!stack.length) {
      if (closing) continue;
      out += source.slice(lastIndex, match.index);
      if (!selfClosing) stack.push(name);
    } else if (!closing) {
      if (!selfClosing) stack.push(name);
    } else {
      const at = stack.lastIndexOf(name);
      if (at >= 0) stack.length = at;
    }
    lastIndex = match.index + match[0].length;
  }
  if (!stack.length) out += source.slice(lastIndex);
  return out;
}

function regexFragmentText(fragment) {
  let text = stripNoise(fragment);
  // Stray head/title text must not show up when a page has no body element.
  for (let pass = 0; pass < 2; pass += 1) text = text.replace(/<head\b[^>]*>[\s\S]*?<\/head>/gi, " ");
  text = text.replace(/<title\b[^>]*>[\s\S]*?<\/title>/gi, " ");
  // Keep headings, list items and table cells readable.
  text = text.replace(/<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1>/gi, (match, level, inner) => `\n\n${"#".repeat(Number(level))} ${stripTags(inner)}\n\n`);
  text = text.replace(/<li\b[^>]*>/gi, "\n- ");
  text = text.replace(/<br\s*\/?>/gi, "\n");
  text = text.replace(/<\/(?:td|th)>/gi, " | ");
  text = text.replace(/<\/(?:p|div|section|article|main|ul|ol|table|tr|blockquote|pre|figure|figcaption|dl|dd|dt)>/gi, "\n\n");
  text = text.replace(/<[^>]*>/g, " ");
  return tidy(decodeEntities(text));
}

function readWithRegex(html, url) {
  const source = String(html || "");
  const metadata = readMetadata(source, url);
  // Read headings before tags are stripped.
  const headings = [];
  const headingPattern = /<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1>/gi;
  let headingMatch;
  while ((headingMatch = headingPattern.exec(source)) && headings.length < 80) {
    const text = stripTags(headingMatch[2] || "");
    if (text) headings.push(text.slice(0, 200));
  }
  // Prefer the article, then main, then body; skip stubs that clean to nothing.
  const candidates = [firstBlock(source, "article"), firstBlock(source, "main"), firstBlock(source, "body") || source];
  let text = "";
  let best = "";
  for (const candidate of candidates) {
    if (!candidate) continue;
    const value = regexFragmentText(candidate);
    if (value.length > best.length) best = value;
    if (value.length >= 20) { text = value; break; }
  }
  if (!text) text = best;
  const title = metadata.title || headings[0] || metadata.siteName || sourceSite(url);
  return {
    title,
    siteName: metadata.siteName,
    byline: metadata.byline,
    publishedAt: metadata.publishedAt,
    text,
    headings,
    links: extractLinks(source, url),
    wordCount: text ? text.split(/\s+/).filter(Boolean).length : 0,
    method: "regex",
  };
}

/**
 * Turn raw HTML into readable article data. Uses the DOM when available and
 * falls back to a regex reader. Never throws on odd markup.
 */
export function extractReadable(html, url) {
  const source = String(html || "");
  const base = String(url || "https://example.invalid/");
  try {
    const dom = readWithDom(source, base);
    if (dom && dom.text) return dom;
    const regex = readWithRegex(source, base);
    if (dom && !regex.text) return dom;
    return regex;
  } catch {
    try {
      return readWithRegex(source, base);
    } catch {
      return {
        title: sourceSite(base), siteName: sourceSite(base), byline: null, publishedAt: null,
        text: "", headings: [], links: [], wordCount: 0, method: "regex",
      };
    }
  }
}

/* ------------------------------- robots.txt ------------------------------ */

/**
 * Parse robots.txt into groups of agents and rules.
 * Returns { groups: [{ agents: string[], rules: [{ allow: boolean, pattern: string }] }] }.
 */
export function parseRobots(text) {
  const groups = [];
  let current = null;
  let sawRule = false;
  // A UTF-8 BOM at the start of robots.txt must not hide the first directive.
  const lines = String(text || "").replace(/^\uFEFF/, "").split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.replace(/#.*$/, "").trim();
    if (!line) continue;
    const colon = line.indexOf(":");
    if (colon < 0) continue;
    const field = line.slice(0, colon).trim().toLowerCase();
    const value = line.slice(colon + 1).trim();
    if (field === "user-agent") {
      if (!current || sawRule) {
        current = { agents: [], rules: [] };
        groups.push(current);
        sawRule = false;
      }
      const agent = value.toLowerCase().trim();
      if (agent) current.agents.push(agent);
      continue;
    }
    if (field === "allow" || field === "disallow") {
      if (!current) {
        current = { agents: ["*"], rules: [] };
        groups.push(current);
      }
      sawRule = true;
      // An empty Disallow allows everything; an empty Allow has no effect.
      if (!value) continue;
      current.rules.push({ allow: field === "allow", pattern: value });
      continue;
    }
    // Sitemap, Crawl-delay and others do not affect matching.
  }
  return { groups };
}

function escapeRegex(value) {
  return String(value).replace(/[.+?^${}()|[\]\\]/g, "\\$&");
}

function robotsPattern(pattern) {
  let body = String(pattern || "");
  let anchored = false;
  if (body.endsWith("$")) {
    anchored = true;
    body = body.slice(0, -1);
  }
  const source = body.split("*").map(escapeRegex).join(".*");
  return new RegExp(`^${source}${anchored ? "$" : ""}`);
}

function agentProduct(userAgent) {
  return String(userAgent || "*").trim().toLowerCase().split(/[\s/]/)[0] || "*";
}

/**
 * Google-style robots matching: the most specific user-agent group wins,
 * the longest matching rule wins, and Allow wins a tie.
 */
export function robotsAllows(robotsText, path = "/", userAgent = "*") {
  try {
    const parsed = parseRobots(robotsText);
    if (!parsed.groups.length) return true;
    const product = agentProduct(userAgent);
    const specific = parsed.groups.filter((group) => group.agents.some((agent) => agent !== "*" && (agent === product || product.startsWith(agent))));
    const chosen = specific.length ? specific : parsed.groups.filter((group) => group.agents.includes("*"));
    if (!chosen.length) return true;
    let target = String(path || "/");
    if (!target.startsWith("/")) target = `/${target}`;
    let best = null;
    for (const group of chosen) {
      for (const rule of group.rules) {
        const regex = robotsPattern(rule.pattern);
        if (!regex.test(target)) continue;
        const length = rule.pattern.length;
        if (!best || length > best.length || (length === best.length && rule.allow && !best.allow)) {
          best = { allow: rule.allow, length };
        }
      }
    }
    return best ? best.allow : true;
  } catch {
    return true;
  }
}
