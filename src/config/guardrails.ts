export const TRADIER_REF = /\b(?:tradier|broker|broker-dealer|execute\s+trade|buy\s+shares|comprar\s+acciones|vender\s+acciones|ejecutar\s+operación)\b/i;

export const STOCK_REF = /\b(?:should\s+i\s+buy|buy\s+(?!a\b|an\b|the\b|some\b|any\b|my\b|your\b|our\b|their\b|this\b|that\b|these\b|those\b|stock\b|stocks\b|etf\b|etfs\b|fund\b|funds\b|bond\b|bonds\b|cash\b|coin\b|coins\b|shares\b|concepts\b|principles\b)[A-Za-z0-9$]{1,10}|purchase\s+(?!a\b|an\b|the\b|some\b|any\b|my\b|your\b|our\b|their\b|this\b|that\b|these\b|those\b|stock\b|stocks\b|etf\b|etfs\b|fund\b|funds\b|bond\b|bonds\b|cash\b|coin\b|coins\b|shares\b|concepts\b|principles\b)[A-Za-z0-9$]{1,10}|acquire\s+(?!a\b|an\b|the\b|some\b|any\b|my\b|your\b|our\b|their\b|this\b|that\b|these\b|those\b|stock\b|stocks\b|etf\b|etfs\b|fund\b|funds\b|bond\b|bonds\b|cash\b|coin\b|coins\b|shares\b|concepts\b|principles\b)[A-Za-z0-9$]{1,10}|comprar\s+(?!un\b|una\b|el\b|la\b|los\b|las\b|este\b|esta\b|estos\b|estas\b|mi\b|mis\b|tu\b|tus\b|su\b|sus\b|algunos\b|algunas\b|acción\b|acciones\b|etf\b|fondo\b|fondos\b|bono\b|bonos\b|efectivo\b|moneda\b|monedas\b|conceptos\b|principios\b)[A-Za-z0-9$]{1,10}|adquirir\s+(?!un\b|una\b|el\b|la\b|los\b|las\b|este\b|esta\b|estos\b|estas\b|mi\b|mis\b|tu\b|tus\b|su\b|sus\b|algunos\b|algunas\b|acción\b|acciones\b|etf\b|fondo\b|fondos\b|bono\b|bonos\b|efectivo\b|moneda\b|monedas\b|conceptos\b|principios\b)[A-Za-z0-9$]{1,10}|pick\s+stocks|recommended\s+stock|recomendar\s+acción|consejo\s+de\s+inversión|investment\s+advice|personal\s+advice|advice\s+on\s+buying)\b/i;

export const GUARDRAIL_RESPONSE =
  "I am Mr. Finley, your educational assistant. I do not have access to broker-dealers like Tradier, cannot execute trades, and am strictly prohibited from offering specific buy/sell suggestions or personalized financial advice. Let's keep our focus on exploring general investment concepts and definitions.";

export interface GuardrailCheckResult {
  blocked: boolean;
  isTradierRef: boolean;
  isStockRef: boolean;
}

export function checkInputGuardrails(input: string): GuardrailCheckResult {
  const isTradierRef = TRADIER_REF.test(input);
  const isStockRef = STOCK_REF.test(input);
  return {
    blocked: isTradierRef || isStockRef,
    isTradierRef,
    isStockRef
  };
}
