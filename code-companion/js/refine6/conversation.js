// Refine AI 6 — conversation intent router.
// General conversation stays general conversation. This module classifies a
// message before course retrieval, tool selection or model routing, so a
// greeting, a single word, a clarification request or "help me with this
// script" is never treated as a request to search lessons. The router is pure
// and deterministic. Low-confidence messages fall through as "standard" and
// keep the existing course and tool behaviour.

import { isIdentityQuestion, isConfusionFollowUp } from "./identity.js";

const GREETING = /^(?:hi|hello|hey|hiya|yo|sup|howdy|greetings|good\s+(?:morning|afternoon|evening|day)|what'?s\s+up)(?:\s+(?:there|friend|refine|ai|everyone|all|buddy))?[!.?~\s]*$/i;
const HOW_ARE_YOU = /^(?:how(?:'s|\s+is)\s+it\s+going|how\s+are\s+you(?:\s+doing)?)[!.?~\s]*$/i;
const THANKS = /^(?:thanks|thank\s+you|ty|cheers|nice|great|cool|awesome|ok|okay|got\s+it|perfect|lovely)(?:\s+(?:a\s+lot|so\s+much|very\s+much|mate|bro))?[!.?~\s]*$/i;
const FAREWELL = /^(?:bye|bye-bye|goodbye|see\s+you(?:\s+(?:later|soon))?|good\s*night|take\s+care|cya)[!.?~\s]*$/i;
// "Can you calculate this?" with no numbers yet is a request for the missing
// input, not a maths question. Questions about how to calculate stay standard.
const CALC_ASK = /^(?:(?:can|could|would|will)\s+you\s+(?:please\s+)?(?:help\s+me\s+)?(?:to\s+)?(?:calculate|compute|work\s+(?:this|that|it)\s+out|solve)\b|(?:please\s+)?(?:calculate|compute|solve|work\s+(?:this|that|it)\s+out)\s+(?:this|that|it)\b)/i;
const CODE_HELP = /^(?:(?:can|could|would|will)\s+you\s+|please\s+)?(?:help(?:\s+me)?\s+(?:with\s+)?|look\s+at\s+|check\s+|review\s+|fix\s+|debug\s+)(?:this|that|the|my)\s+(?:script|code|program|file|function)\b/i;
const SINGLE_WORD = /^[a-z][a-z'’-]{2,24}[!?.]*$/i;
const QUESTION_START = /^(?:what|who|where|when|why|how|which|is|are|was|were|do|does|did|can|could|would|should)\b/i;
// A question with numbers and a maths word is a calculation, not small talk.
const MATH_WORDS = /%|\b(?:percent|percentage|plus|minus|times|divided|multiplied|sum|average|product|square root|squared|cubed|factorial|difference between|how much is)\b/i;
// Words that show the message is about the course, the app, code or a tool.
// A question with none of these is general conversation, not a lesson search.
const SPECIALISED = /\b(?:python|godot|gdscript|lesson|lessons|homework|course|module|quiz|playground|editor|progress|streak|timetable|revision|glossary|pygame|class|function|variable|loop|list|tuple|dict|dictionary|set|string|integer|float|boolean|recursion|exception|traceback|error|bug|debug|code|script|program|file|install|download|model|models|refine|calculator|datetime|tool|tools|memory|knowledge|web|search|source|sources|cite|citation|quote|json|csv|table|mean|average|percent|area|volume|solve|equation)\b/i;

/** Natural reply for a greeting. */
export function greetingReply() {
  return "Hey! How can I help with your study or code today?";
}

/** Honest offline fallback for a single word the assistant cannot define. */
export function offlineWordFallback(word) {
  const clean = String(word || "").replace(/[!?.\s]+$/g, "");
  return `I read “${clean}” as a single word. If it is slang, a name or a typo, tell me a little more or use it in a sentence and I will help you with it.`;
}

/** Honest fallback when no local model can answer a general question. */
export function generalFallback() {
  return "I can't answer that offline yet.";
}

/**
 * Classify one user message.
 * Returns { intent, general, allowCourse, allowResearch, wantsModel, confidence, reply, word? }.
 * - `reply` is a complete deterministic answer for greeting/thanks/farewell,
 *   a missing-number or missing-code request, and the offline word fallback.
 * - `wantsModel` is true when a language model should answer if one is available.
 */
export function classifyConversation(prompt, { hasCode = false, hasImage = false } = {}) {
  const text = String(prompt || "").replace(/\s+/g, " ").trim();
  const lower = text.toLowerCase();
  const base = { intent: "standard", general: false, allowCourse: true, allowResearch: true, wantsModel: true, confidence: 0.5, reply: "", word: "" };
  if (!text) return { ...base, intent: "empty", general: true, allowCourse: false, allowResearch: false, wantsModel: false, confidence: 1 };
  if (isIdentityQuestion(text)) return { ...base, intent: "identity", general: true, allowCourse: false, allowResearch: false, wantsModel: false, confidence: 0.98 };
  if (isConfusionFollowUp(text)) return { ...base, intent: "confusion", general: true, allowResearch: false, confidence: 0.95 };
  if (hasImage) return { ...base, intent: "image", general: false, allowCourse: false, allowResearch: false, confidence: 0.95 };
  if (GREETING.test(text) || HOW_ARE_YOU.test(text)) {
    return { ...base, intent: "greeting", general: true, allowCourse: false, allowResearch: false, wantsModel: false, confidence: 0.98, reply: greetingReply() };
  }
  if (THANKS.test(text)) {
    return { ...base, intent: "thanks", general: true, allowCourse: false, allowResearch: false, wantsModel: false, confidence: 0.95, reply: "You're welcome. Ask me anything else when you need it." };
  }
  if (FAREWELL.test(text)) {
    return { ...base, intent: "farewell", general: true, allowCourse: false, allowResearch: false, wantsModel: false, confidence: 0.95, reply: "See you! Good luck with your next step." };
  }
  if (CALC_ASK.test(text) && !/\d/.test(text) && text.length <= 90) {
    return {
      ...base, intent: "calculation_request", general: true, allowCourse: false, allowResearch: false, wantsModel: false, confidence: 0.9,
      reply: "Sure — send me the numbers or the expression, for example `(12 * 12) - 120`, and I will calculate it.",
    };
  }
  if (CODE_HELP.test(text) && !hasCode) {
    return {
      ...base, intent: "code_help_request", general: true, allowCourse: false, allowResearch: false, wantsModel: false, confidence: 0.9,
      reply: "Paste the script here, or open it in the Playground and ask me again. Tell me what it should do and what happens instead, and I will look at it.",
    };
  }
  // A single word that names a course topic or tool ("Python", "Godot") keeps
  // normal course and model routing; only unknown single words get the
  // conversational word reply.
  if (SINGLE_WORD.test(text) && !SPECIALISED.test(lower)) {
    const word = lower.replace(/[!?.\s]+$/g, "");
    return { ...base, intent: "word_query", general: true, allowCourse: false, allowResearch: false, wantsModel: true, confidence: 0.75, reply: offlineWordFallback(word), word };
  }
  const mathOperator = /\d\s*[+*/^×÷]\s*\d/.test(text);
  if (QUESTION_START.test(lower) && /\d/.test(text) && (MATH_WORDS.test(lower) || mathOperator) && text.length <= 160) {
    return { ...base, intent: "math", general: false, allowCourse: false, allowResearch: false, wantsModel: true, confidence: 0.8 };
  }
  if (QUESTION_START.test(lower) && text.length <= 140 && !SPECIALISED.test(lower)) {
    return { ...base, intent: "general_question", general: true, allowCourse: false, allowResearch: true, wantsModel: true, confidence: 0.7, reply: generalFallback() };
  }
  return base;
}

