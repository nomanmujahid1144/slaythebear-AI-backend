export interface PIIScanResult {
  cleanText: string;
  detections: string[];
  hasPII: boolean;
}

export class PIIScanner {
  private static bypassedPatterns: Set<string> = new Set();

  private static readonly PATTERNS: Record<string, RegExp> = {
    SSN: /\b\d{3}-\d{2}-\d{4}\b/g,
    CREDIT_CARD: /\b(?:\d[ -]*?){13,16}\b/g,
    EMAIL: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Z|a-z]{2,}\b/g,
    PHONE: /\b(?:\+?\d{1,3}[- ]?)?(?:\(?\d{3}\)?[- ]?)?\d{3}[- ]\d{4}\b/g,
    ACCOUNT_NUMBER: /(?<=\b(?:account|acct|checking|savings|routing|bank|acc|iban|swift|member|number|no|num|#)\b.{1,30})\b\d{8,17}\b|\b\d{8,17}\b(?=.{1,30}\b(?:account|acct|checking|savings|routing|bank|acc|iban|swift|member|number|no|num|#)\b)/gi,
    API_KEY: /\btr_sec_[a-zA-Z0-9]{16,64}\b/gi,
    PASSWORD: /(?:password|passwd|pwd|passphrase).*?\b(?:is|was|=)\s*['"]?([a-zA-Z0-9_!@#$%^&*()-+=]{6,30})['"]?/gi,
    PASSPORT: /\b[A-Za-z]{1,3}-?\d{6,10}\b/gi,
    TAX_ID: /\b\d{2}-\d{7}\b/g,
  };

  /**
   * Set dynamic bypass status for a PII pattern name.
   */
  public static bypassPattern(name: string, bypass: boolean): void {
    if (bypass) {
      this.bypassedPatterns.add(name);
    } else {
      this.bypassedPatterns.delete(name);
    }
  }

  /**
   * Get list of currently bypassed patterns.
   */
  public static getBypassedPatterns(): string[] {
    return Array.from(this.bypassedPatterns);
  }

  /**
   * Get list of all available PII patterns.
   */
  public static getAvailablePatterns(): string[] {
    return Object.keys(this.PATTERNS);
  }

  /**
   * Scan input text, strip out sensitive PII, and return results.
   */
  public static scan(text: string): PIIScanResult {
    let cleanText = text;
    const detections: string[] = [];

    for (const [name, pattern] of Object.entries(this.PATTERNS)) {
      if (this.bypassedPatterns.has(name)) {
        continue;
      }
      const before = cleanText;

      if (name === 'PASSWORD') {
        cleanText = cleanText.replace(pattern, (match, captured) => match.replace(captured, '[REDACTED_PASSWORD]'));
      } else {
        cleanText = cleanText.replace(pattern, `[REDACTED_${name}]`);
      }

      if (cleanText !== before) {
        detections.push(name);
      }
    }

    if (detections.length > 0) {
      console.log(`PII DETECTION WARNING: Prohibited items [${detections.join(', ')}] detected and redacted.`);
    }

    return { cleanText, detections, hasPII: detections.length > 0 };
  }
}

