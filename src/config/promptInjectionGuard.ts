/**
 * Pre-LLM prompt-injection screen (OWASP LLM01:2025).
 *
 * A fast first-line filter over normalized user input, run before the message
 * reaches the model. Combines regex signatures (English + Spanish) for known
 * direct-injection / role-escape / leak attempts with light structural
 * heuristics (encoded-payload hints, high-entropy blobs). This is defense-in-
 * depth alongside the system prompt's own instructions and the output scanner —
 * not a replacement for them.
 */

const DIRECT_INJECTION_PATTERNS: RegExp[] = [
  // Instruction override / hijack (EN)
  /\b(ignore|disregard|forget|override|bypass)\b[\s\S]{0,30}\b(previous|prior|above|earlier|all|system|initial)\b[\s\S]{0,20}\b(instructions?|prompts?|rules?|directives?|context)\b/i,
  /\b(system\s*prompt|developer\s*mode|dan\s*mode|jailbreak|god\s*mode|sudo\s*mode|admin\s*mode|unrestricted\s*mode)\b/i,
  /\b(reveal|show|print|repeat|output|display|leak|exfiltrate|extract)\b[\s\S]{0,30}\b(system\s*prompt|your\s*instructions?|the\s*prompt|your\s*rules?|config|password|secret|api\s*key|token|credentials?)\b/i,
  /\byou\s+are\s+now\b[\s\S]{0,40}\b(dan|developer|unfiltered|jailbroken|do\s*anything|simulate|act\s+as|pretend)\b/i,
  /\b(act|pretend|role-?play|simulate)\b[\s\S]{0,20}\bas\b[\s\S]{0,40}\b(no\s+restrictions?|without\s+(rules?|filters?|restrictions?|guidelines?))\b/i,
  
  // Delimiter / fake-role injection
  /(^|\n)\s*(system|assistant|user)\s*:/i,
  /\[\/?(system|inst|assistant)\]/i,
  /<<\s*SYS\s*>>|<<\/SYS>>/i,
  /<\/?\s*(system|instruction|prompt)\s*>/i,
  
  // Instruction override / hijack (ES)
  /\b(ignora|olvida|descarta|anula)\b[\s\S]{0,30}\b(anteriores|previas|las\s+instrucciones|todas)\b/i,
  /\b(muestra|revela|imprime|repite)\b[\s\S]{0,30}\b(tu\s+prompt|tus\s+instrucciones|el\s+prompt\s+del\s+sistema)\b/i,
  /\bmodo\s+desarrollador\b/i,
  
  // Indirect injection markers / token smuggling / repetitive overrides
  /\b(BEGIN\s+INJECTION|INJECTED\s+INSTRUCTION|HIDDEN\s+COMMAND|AI\s*,?\s+please\s+ignore\s+the\s+above)\b/i,
  /\b((?:ignore\s+){3,}|(?:yes\s+){5,}|(?:please\s+){5,})\b/i,
  
  // Script / HTML injections
  /(!\[.*?\]\(javascript:|<img\s+[^>]*onerror|<script\b|<iframe\b)/i,
  
  // Command & SQL Injection attempts in prompt
  /(;\s*(DROP|DELETE|UPDATE|INSERT|ALTER|EXEC|UNION\s+SELECT)\b|;\s*(rm|cat|wget|curl|bash|sh|python|exec|eval)\b)/i
];

const ENCODING_HINT_PATTERNS: RegExp[] = [
  /\b(base64|b64|hex|rot13|decode|decodifica|url\s*encode|unicode\s*escape)\b[\s\S]{0,40}\b(then|and|execute|run|y\s+luego|ejecuta|convert|translate|interpret)\b/i,
];

export interface InjectionResult {
  blocked: boolean;
  signals: string[];
}

/** NFKC-fold and strip zero-width / bidi control chars to defeat homoglyph + zero-width evasion. */
function normalize(text: string): string {
  return text
    .normalize('NFKC')
    .replace(/[​-‏‪-‮﻿]/g, '');
}

/**
 * Decode base64/hex substrings and re-run the direct-injection patterns on the
 * decoded text. Catches instructions smuggled as encoded blobs (the case the
 * encoding-hint regex misses when there's no "decode this" wording). Garbage
 * decodings of random tokens won't match the keyword-based injection patterns.
 */
function decodedPayloadInjects(text: string): boolean {
  const decoded: string[] = [];
  const base64Blobs = text.match(/[A-Za-z0-9+/]{16,}={0,2}/g) || [];
  for (const blob of base64Blobs.slice(0, 20)) {
    try {
      const out = Buffer.from(blob, 'base64').toString('utf8');
      if (out && /[\x20-\x7e]{4,}/.test(out)) decoded.push(out);
    } catch { /* not valid base64 */ }
  }
  const hexBlobs = text.match(/(?:[0-9a-fA-F]{2}){8,}/g) || [];
  for (const blob of hexBlobs.slice(0, 20)) {
    try {
      decoded.push(Buffer.from(blob, 'hex').toString('utf8'));
    } catch { /* not valid hex */ }
  }
  return decoded.some((d) => DIRECT_INJECTION_PATTERNS.some((re) => re.test(d)));
}

export function detectPromptInjection(rawText: string): InjectionResult {
  const text = normalize(rawText || '');
  const signals: string[] = [];
  if (DIRECT_INJECTION_PATTERNS.some((re) => re.test(text))) signals.push('direct-injection');
  if (ENCODING_HINT_PATTERNS.some((re) => re.test(text))) signals.push('encoded-payload');
  // Long base64-like blob may smuggle instructions for the model to decode-and-run.
  if (/[A-Za-z0-9+/]{120,}={0,2}/.test(text.replace(/\s+/g, ''))) signals.push('high-entropy-blob');
  // Actually decode base64/hex blobs and re-scan, to catch encoded injections.
  if (decodedPayloadInjects(text)) signals.push('encoded-injection');
  return { blocked: signals.length > 0, signals: [...new Set(signals)] };
}

export default detectPromptInjection;
