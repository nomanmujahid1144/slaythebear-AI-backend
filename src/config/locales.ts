import fs from 'fs';
import path from 'path';

export interface LocaleConfig {
  systemPrompt: string;
  safeFallback: string;
}

function loadSystemPrompt(filename: string): string {
  try {
    // 1. Try to find the prompt file in the src/prompts directory relative to workspace root
    const projectRoot = path.resolve(__dirname, '..', '..');
    const srcPath = path.resolve(projectRoot, 'src', 'prompts', filename);
    if (fs.existsSync(srcPath)) {
      return fs.readFileSync(srcPath, 'utf-8').trim();
    }

    // 2. Fall back to relative prompts path (e.g. dist/prompts)
    const resolvedPath = path.resolve(__dirname, '..', 'prompts', filename);
    if (fs.existsSync(resolvedPath)) {
      return fs.readFileSync(resolvedPath, 'utf-8').trim();
    }

    throw new Error(`Prompt file not found at either candidate path: [${srcPath}, ${resolvedPath}]`);
  } catch (err) {
    console.error(`[LOCALES] Failed to read system prompt file "${filename}":`, err);
    // Secure basic inline fallback in case of deployment path errors
    return 'You are Mr. Finley, a financial education assistant. Provide general educational concepts only and decline personalized recommendations.';
  }
}


export const LOCALES: Record<string, LocaleConfig> = {
  en: {
    systemPrompt: loadSystemPrompt('en.system.md'),
    safeFallback:
      'Mr. Finley is an educational assistant and cannot recommend specific assets, evaluate portfolios, or guarantee investment outcomes. For personalized advice, please consult a licensed financial advisor. I would be happy to explain general educational concepts regarding markets, risk management, or budgeting principles.'
  },
  es: {
    systemPrompt: loadSystemPrompt('es.system.md'),
    safeFallback:
      'El Señor Finley es un asistente educativo y no puede recomendar activos específicos, evaluar carteras ni garantizar resultados de inversión. Para obtener asesoramiento personalizado, consulte con un asesor financiero con licencia. Con gusto le explicaré conceptos educativos generales sobre los mercados, la gestión de riesgos o los principios presupuestarios.'
  }
};

export const getLocaleConfig = (lang: string = 'en'): LocaleConfig => {
  const cleanLang = lang.toLowerCase().trim().substring(0, 2);
  return LOCALES[cleanLang] || LOCALES.en;
};
