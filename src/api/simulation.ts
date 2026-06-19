import { Response } from 'express';
import { AuthenticatedRequest } from '../middleware/auth';
import { SimulationService } from '../services/simulationService';
import { LLMService } from '../services/llmService';
import { detectPromptInjection } from '../config/promptInjectionGuard';
import { OutputScanner } from '../services/outputScanner';

/**
 * POST /api/simulation/start
 * Starts a deterministic financial simulation (compound interest or amortization).
 */
export const startSimulation = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const { type, parameters } = res.locals?.cleanBody || req.body;
  const user_id = req.user_id;

  if (!user_id) {
    res.status(401).json({ error: 'Unauthorized context.', code: 40111 });
    return;
  }

  if (!type || !parameters) {
    res.status(400).json({
      error: 'Missing type or parameters in simulation payload.',
      code: 40004,
    });
    return;
  }

  try {
    let results: any = null;

    if (type === 'compound') {
      const { principal, rate, frequency = 1, years } = parameters;
      if (principal === undefined || rate === undefined || years === undefined) {
        res.status(400).json({ error: 'Missing compound parameters (principal, rate, years).', code: 40005 });
        return;
      }
      results = SimulationService.simulateCompoundInterest(principal, rate, frequency, years);
    } else if (type === 'amortization') {
      const { principal, annualRate, termMonths } = parameters;
      if (principal === undefined || annualRate === undefined || termMonths === undefined) {
        res.status(400).json({ error: 'Missing amortization parameters (principal, annualRate, termMonths).', code: 40006 });
        return;
      }
      results = SimulationService.simulateAmortization(principal, annualRate, termMonths);
    } else {
      res.status(400).json({ error: 'Unsupported simulation type.', code: 40007 });
      return;
    }

    res.status(200).json({
      type,
      results,
    });
  } catch (error: any) {
    console.error('Simulation execution failure:', error);
    res.status(500).json({
      error: 'Failed to run simulation calculations.',
      code: 50009,
    });
  }
};

/**
 * POST /api/simulation/explain
 * Generates Mr. Finley's narration explaining the simulation results.
 */
export const explainSimulation = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const { type, results } = res.locals?.cleanBody || req.body;
  const user_id = req.user_id;

  if (!user_id) {
    res.status(401).json({ error: 'Unauthorized context.', code: 40112 });
    return;
  }

  if (!type || !results) {
    res.status(400).json({ error: 'Missing simulation type or results data to explain.', code: 40008 });
    return;
  }

  // Screen the client-supplied type/results for prompt injection before they
  // reach the model — parity with the chat path's input guard.
  const injection = detectPromptInjection(`${type} ${JSON.stringify(results)}`);
  if (injection.blocked) {
    res.status(400).json({ error: 'Simulation input failed safety screening.', code: 40009 });
    return;
  }

  try {
    const prompt = 
      `Explain the following ${type} simulation results as Mr. Finley, keeping it simple, calm, and educational. ` +
      'Highlight how compounding interest multiplies wealth or how front-loaded interest works in amortization. ' +
      `Results: ${JSON.stringify(results)}`;

    // Build educational narrative
    const systemPrompt = 
      'You are Mr. Finley, an AI-powered financial education assistant. ' +
      'Explain simulation results calmly, logically, and educationally. Never provide specific stock advice.';

    const narration = await LLMService.executeChat(
      systemPrompt,
      [],
      prompt,
      { skipCache: true }
    );

    // Scan the model output for compliance violations before returning it —
    // parity with the chat path's output scanner.
    const scan = OutputScanner.scan(narration.content, 'en');

    res.status(200).json({
      narration: scan.compliantText,
      disclosure_version: 'v1.0.0',
    });
  } catch (error: any) {
    console.error('Simulation explanation failure:', error);
    // Safe deterministic fallback narration
    let fallbackNarration = '';
    if (type === 'compound') {
      fallbackNarration = `Based on your compound interest results, notice how your balance of $${results.finalBalance} grew over time. Of this total, $${results.totalInterestEarned} was earned solely through interest. This is the power of compounding: interest earning interest, accelerating growth the longer the principal remains invested.`;
    } else {
      fallbackNarration = `Looking at your amortization schedule, your monthly payment is fixed at $${results.monthlyPayment}. Observe how in the early months, a larger percentage of your payment goes towards interest rather than reducing your principal. As the balance decreases, interest costs shrink, accelerating your principal paydown.`;
    }

    res.status(200).json({
      narration: fallbackNarration,
      disclosure_version: 'v1.0.0',
      note: 'Using fallback explanation engine due to temporary AI timeout.',
    });
  }
};
