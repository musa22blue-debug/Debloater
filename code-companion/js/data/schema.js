// Content helpers. Lessons are plain data so they stay easy to edit and diff.
export const p = (text) => ({ t: "p", text });
export const h = (text) => ({ t: "h", text });
export const ul = (...items) => ({ t: "ul", items });
export const ol = (...items) => ({ t: "ol", items });
export const code = (source, opts = {}) => ({ t: "code", source, ...opts });
export const tip = (text, title = "Tip") => ({ t: "callout", kind: "tip", title, text });
export const warn = (text, title = "Watch out") => ({ t: "callout", kind: "warn", title, text });
export const note = (text, title = "Good to know") => ({ t: "callout", kind: "note", title, text });
export const terms = (...pairs) => ({ t: "terms", items: pairs.map(([term, def]) => ({ term, def })) });
export const steps = (...items) => ({ t: "steps", items });
export const table = (headers, rows) => ({ t: "table", headers, rows });
export const check = (q, options, answer, why) => ({ t: "check", q, options, answer, why });

const normaliseTerms = (items = []) => items.map((item) => (Array.isArray(item) ? { term: item[0], def: item[1] } : item));

export const lesson = (id, m, number, title, opts) => ({ id, m, number, title, ...opts, terms: normaliseTerms(opts.terms) });
