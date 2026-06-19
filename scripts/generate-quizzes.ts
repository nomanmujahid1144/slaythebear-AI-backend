import fs from 'fs';
import path from 'path';
import dotenv from 'dotenv';
import { LLMService } from '../src/services/llmService';

dotenv.config();
process.env.LLM_MAX_TOKENS = '4096';

const modules = [
  {
    slug: "credit-debt",
    level: "beginner",
    title: "Credit & Debt",
    topics: ["credit_scores", "credit_reports", "credit_cards", "managing_debt", "good_vs_bad_debt"]
  },
  {
    slug: "foundations-investing",
    level: "beginner",
    title: "Foundations of Investing",
    topics: ["what_is_investing", "risk_vs_reward", "inflation", "compound_interest", "time_horizon"]
  },
  {
    slug: "markets-investments",
    level: "intermediate",
    title: "Markets & Investments",
    topics: ["stocks", "bonds", "etfs", "mutual_funds", "index_investing"]
  },
  {
    slug: "diversification",
    level: "intermediate",
    title: "Diversification & Asset Allocation",
    topics: ["diversification", "correlation", "asset_classes", "portfolio_risk"]
  },
  {
    slug: "retirement",
    level: "intermediate",
    title: "Retirement Planning",
    topics: ["retirement_accounts", "compounding_over_time", "retirement_income"]
  },
  {
    slug: "fundamental-analysis",
    level: "intermediate",
    title: "Fundamental Analysis",
    topics: ["revenue_earnings", "cash_flow", "valuation_basics", "economic_moats"]
  },
  {
    slug: "technical-analysis",
    level: "advanced",
    title: "Technical Analysis",
    topics: ["support_resistance", "trends", "moving_averages", "volume", "momentum"]
  },
  {
    slug: "options",
    level: "advanced",
    title: "Options",
    topics: ["calls_puts", "premiums", "expiration", "assignment_risk"]
  },
  {
    slug: "futures-commodities",
    level: "advanced",
    title: "Futures & Commodities",
    topics: ["futures_contracts", "commodities_markets", "hedging", "speculation"]
  },
  {
    slug: "forex",
    level: "advanced",
    title: "Forex",
    topics: ["currency_pairs", "exchange_rates", "central_banks", "capital_flows"]
  },
  {
    slug: "reits-alternatives",
    level: "advanced",
    title: "REITs & Alternatives",
    topics: ["reit_fundamentals", "private_equity", "hedge_funds", "alternative_assets"]
  },
  {
    slug: "portfolio-construction",
    level: "expert",
    title: "Portfolio Construction",
    topics: ["portfolio_design", "risk_budgeting", "position_sizing", "portfolio_monitoring"]
  },
  {
    slug: "macroeconomics",
    level: "expert",
    title: "Macroeconomics",
    topics: ["gdp", "inflation", "monetary_policy", "fiscal_policy", "economic_cycles"]
  },
  {
    slug: "institutional-markets",
    level: "expert",
    title: "Institutional Markets",
    topics: ["market_makers", "liquidity", "institutional_flows", "derivatives_impact"]
  },
  {
    slug: "trading-psychology",
    level: "expert",
    title: "Trading Psychology",
    topics: ["emotional_control", "cognitive_biases", "discipline", "decision_making"]
  }
];

const systemPrompt = `You are Mr. Finley's compliance-focused curriculum bot for Slay The Bear.
Your task is to generate 10 educational multiple choice quiz questions for a module.
You MUST follow strict compliance: NO specific financial advice, NO buy/sell/hold recommendations for individual securities, NO performance guarantees.

Output ONLY a JSON array of questions, with no markdown formatting. Do not wrap the JSON in markdown code blocks like \`\`\`json. Output raw JSON text only.

The JSON schema for each question is:
{
  "id": "q[1-10]",
  "question": "Question text here?",
  "options": [
    "Option A",
    "Option B",
    "Option C",
    "Option D"
  ],
  "correct_index": 0, // 0-3 index of the correct answer
  "explanation": "Compliance-friendly explanation in Mr. Finley's voice explaining why this option is correct.",
  "topic": "the specific topic from the provided list",
  "difficulty": "the level of the module"
}
`;

const delay = (ms: number) => new Promise(res => setTimeout(res, ms));

async function run() {
  console.log("=====================================================================");
  console.log("📝 GENERATING REMAINING QUIZZES...");
  console.log("=====================================================================");

  const quizzesPath = path.resolve(__dirname, '../content/seed/seed-quizzes.json');
  let existingQuizzes: any[] = [];
  if (fs.existsSync(quizzesPath)) {
    try {
      existingQuizzes = JSON.parse(fs.readFileSync(quizzesPath, 'utf8'));
      console.log(`Loaded ${existingQuizzes.length} existing quiz(zes) from ${quizzesPath}`);
    } catch (e) {
      console.error("Failed to parse existing quizzes. Initializing empty array.", e);
    }
  }

  // Filter modules that aren't already generated (based on slug matching)
  const existingSlugs = new Set(existingQuizzes.map(q => q.slug));

  for (const m of modules) {
    const quizSlug = `${m.level}-module-${modules.indexOf(m) + 2}-quiz`; // Index offset based on beginner-module-1-quiz being first
    
    // Determine quiz slug carefully
    let levelOrder = 1;
    if (m.level === 'beginner') {
      levelOrder = modules.filter(x => x.level === 'beginner').indexOf(m) + 2; // offset by 1 for module 1
    } else {
      const levelModules = modules.filter(x => x.level === m.level);
      levelOrder = levelModules.indexOf(m) + 1;
    }
    const slug = `${m.level}-module-${levelOrder}-quiz`;

    if (existingSlugs.has(slug)) {
      console.log(`Quiz for ${slug} (${m.title}) already exists. Skipping.`);
      continue;
    }

    console.log(`\nGenerating quiz for: ${m.title} (Slug: ${slug})...`);

    const userPrompt = `
Generate 10 multiple-choice questions for:
Module Title: "${m.title}"
Module Slug: "${m.slug}"
Level/Difficulty: "${m.level}"
Topics: ${JSON.stringify(m.topics)}
`;

    try {
      const result = await LLMService.executeChat(systemPrompt, [], userPrompt, { skipCache: true });
      let text = result.content.trim();
      
      // Clean up markdown block if the model ignored instructions and outputted it anyway
      if (text.startsWith("```")) {
        text = text.replace(/^```(json)?\n/, '').replace(/\n```$/, '');
      }

      const questions = JSON.parse(text);
      if (!Array.isArray(questions) || questions.length !== 10) {
        throw new Error(`Expected array of 10 questions, got ${Array.isArray(questions) ? questions.length : typeof questions}`);
      }

      // Validate question structure
      for (const q of questions) {
        if (!q.id || !q.question || !Array.isArray(q.options) || q.options.length !== 4 || typeof q.correct_index !== 'number' || !q.explanation || !q.topic || !q.difficulty) {
          throw new Error(`Invalid question format: ${JSON.stringify(q)}`);
        }
      }

      const newQuiz = {
        slug,
        title: `${m.title} Quiz`,
        module_slug: m.slug,
        level: m.level,
        quiz_type: "module_completion",
        total_questions: 10,
        pass_threshold: 0.8,
        xp_reward_pass: 100,
        xp_reward_perfect: 50,
        max_attempts: -1,
        questions
      };

      existingQuizzes.push(newQuiz);
      fs.writeFileSync(quizzesPath, JSON.stringify(existingQuizzes, null, 2), 'utf8');
      console.log(`✅ Saved quiz: ${slug}`);

      await delay(1500); // polite rate limit delay
    } catch (err: any) {
      console.error(`❌ Failed to generate quiz for ${m.title}:`, err.message || err);
      process.exit(1);
    }
  }

  console.log("\n=====================================================================");
  console.log(`🏆 SUCCESS: All ${existingQuizzes.length} module quizzes are generated!`);
  console.log("=====================================================================");
  process.exit(0);
}

run();
