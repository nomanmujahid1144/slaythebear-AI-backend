import fs from 'fs';
import path from 'path';
import { LLMService } from '../src/services/llmService';

const syllabus = [
  // Beginner Module 2: Credit & Debt
  {
    slug: 'credit-reports', title: 'Credit Reports', module: 'credit-debt', level: 'beginner', order: 2, topics: ['credit', 'reports'],
    source: 'SEC/CFPB', angle: 'Your credit report is your financial resume', folder: 'beginner/module-2-credit-debt'
  },
  {
    slug: 'credit-cards', title: 'Credit Cards', module: 'credit-debt', level: 'beginner', order: 3, topics: ['credit', 'debt'],
    source: 'Ramit Sethi - Ch. 1', angle: 'Credit cards are a convenience tool not a borrowing tool', folder: 'beginner/module-2-credit-debt'
  },
  {
    slug: 'managing-debt', title: 'Managing Debt', module: 'credit-debt', level: 'beginner', order: 4, topics: ['debt', 'snowball'],
    source: 'Dave Ramsey - debt snowball concept', angle: 'Math says avalanche. Behavior says snowball. Both work.', folder: 'beginner/module-2-credit-debt'
  },
  {
    slug: 'good-vs-bad-debt', title: 'Good vs Bad Debt', module: 'credit-debt', level: 'beginner', order: 5, topics: ['debt', 'leverage'],
    source: 'Richest Man in Babylon', angle: 'Not all debt is evil. Understand the difference.', folder: 'beginner/module-2-credit-debt'
  },

  // Beginner Module 3: Foundations of Investing
  {
    slug: 'inflation', title: 'Inflation', module: 'foundations-investing', level: 'beginner', order: 3, topics: ['inflation', 'purchasing_power'],
    source: 'Federal Reserve education', angle: 'Your savings account might be losing money in real terms', folder: 'beginner/module-3-foundations-investing'
  },
  {
    slug: 'compound-interest', title: 'Compound Interest', module: 'foundations-investing', level: 'beginner', order: 4, topics: ['compounding', 'growth'],
    source: 'Little Book of Common Sense - Ch. 1', angle: 'The 8th wonder of the world. Show the math.', folder: 'beginner/module-3-foundations-investing'
  },
  {
    slug: 'time-horizon', title: 'Time Horizon', module: 'foundations-investing', level: 'beginner', order: 5, topics: ['investing', 'time'],
    source: 'Random Walk - Ch. 12', angle: 'A 25-year-old has the most valuable asset in investing: time', folder: 'beginner/module-3-foundations-investing'
  },

  // Intermediate Module 1: Markets & Investments
  {
    slug: 'stocks', title: 'Stocks', module: 'markets-investments', level: 'intermediate', order: 1, topics: ['stocks', 'equity'],
    source: 'One Up On Wall Street Ch. 1-3', angle: 'Ownership, equity, why stock prices move', folder: 'intermediate/module-1-markets'
  },
  {
    slug: 'bonds', title: 'Bonds', module: 'markets-investments', level: 'intermediate', order: 2, topics: ['bonds', 'yields'],
    source: 'Random Walk Ch. 9-10', angle: 'Lending to governments/companies, yields, interest rate relationship', folder: 'intermediate/module-1-markets'
  },
  {
    slug: 'etfs', title: 'ETFs', module: 'markets-investments', level: 'intermediate', order: 3, topics: ['etf', 'passive'],
    source: 'Little Book of Common Sense Ch. 3-4', angle: 'Basket of securities, passive vs active, expense ratios', folder: 'intermediate/module-1-markets'
  },
  {
    slug: 'mutual-funds', title: 'Mutual Funds', module: 'markets-investments', level: 'intermediate', order: 4, topics: ['funds', 'fees'],
    source: 'Bogle — expense ratio drag', angle: 'Why most active funds underperform, fee impact over 30 years', folder: 'intermediate/module-1-markets'
  },
  {
    slug: 'index-investing', title: 'Index Investing', module: 'markets-investments', level: 'intermediate', order: 5, topics: ['index', 'sp500'],
    source: 'Random Walk Ch. 14', angle: 'Buy the haystack, market efficiency for retail, S&P 500 history', folder: 'intermediate/module-1-markets'
  },

  // Intermediate Module 2: Diversification & Asset Allocation
  {
    slug: 'diversification', title: 'Diversification', module: 'diversification', level: 'intermediate', order: 1, topics: ['diversification', 'risk'],
    source: 'Intelligent Asset Allocator Ch. 2-3', angle: 'Not all eggs in one basket, correlation, why it works', folder: 'intermediate/module-2-diversification'
  },
  {
    slug: 'correlation', title: 'Correlation', module: 'diversification', level: 'intermediate', order: 2, topics: ['correlation', 'assets'],
    source: 'Bernstein — correlation matrices', angle: 'Assets that don\'t move together reduce portfolio risk', folder: 'intermediate/module-2-diversification'
  },
  {
    slug: 'asset-classes', title: 'Asset Classes', module: 'diversification', level: 'intermediate', order: 3, topics: ['assets', 'allocation'],
    source: 'Random Walk Ch. 11', angle: 'Stocks, bonds, real estate, commodities, cash, international', folder: 'intermediate/module-2-diversification'
  },
  {
    slug: 'portfolio-risk', title: 'Portfolio Risk', module: 'diversification', level: 'intermediate', order: 4, topics: ['risk', 'drawdown'],
    source: 'All About Asset Allocation Ch. 4-5', angle: 'Standard deviation, drawdowns, max loss, risk-adjusted returns', folder: 'intermediate/module-2-diversification'
  },

  // Intermediate Module 3: Retirement Planning
  {
    slug: 'retirement-accounts', title: 'Retirement Accounts', module: 'retirement', level: 'intermediate', order: 1, topics: ['retirement', 'ira', '401k'],
    source: 'Simple Path to Wealth Ch. 8-10', angle: '401k, IRA, Roth, contribution limits, employer match', folder: 'intermediate/module-3-retirement'
  },
  {
    slug: 'compounding-over-time', title: 'Compounding Over Time', module: 'retirement', level: 'intermediate', order: 2, topics: ['compounding', 'growth'],
    source: 'Little Book of Common Sense', angle: '25 vs 35 start age comparison, monthly contribution math', folder: 'intermediate/module-3-retirement'
  },
  {
    slug: 'retirement-income', title: 'Retirement Income', module: 'retirement', level: 'intermediate', order: 3, topics: ['withdrawal', '4percent'],
    source: 'Vanguard research papers', angle: '4% rule, withdrawal strategies, sequence risk', folder: 'intermediate/module-3-retirement'
  },

  // Intermediate Module 4: Fundamental Analysis
  {
    slug: 'revenue-earnings', title: 'Revenue & Earnings', module: 'fundamental-analysis', level: 'intermediate', order: 1, topics: ['revenue', 'earnings'],
    source: 'Intelligent Investor Ch. 11-12', angle: 'Top line vs bottom line, growth rates, quality of earnings', folder: 'intermediate/module-4-fundamental-analysis'
  },
  {
    slug: 'cash-flow', title: 'Cash Flow', module: 'fundamental-analysis', level: 'intermediate', order: 2, topics: ['cashflow', 'fcf'],
    source: 'Buffett\'s Letters', angle: 'Free cash flow, operating cash flow, why cash flow matters more than earnings', folder: 'intermediate/module-4-fundamental-analysis'
  },
  {
    slug: 'valuation-basics', title: 'Valuation Basics', module: 'fundamental-analysis', level: 'intermediate', order: 3, topics: ['valuation', 'pe_ratio'],
    source: 'One Up On Wall Street Ch. 10-11', angle: 'P/E ratio, PEG ratio, price-to-book, when cheap is actually cheap', folder: 'intermediate/module-4-fundamental-analysis'
  },
  {
    slug: 'economic-moats', title: 'Economic Moats', module: 'fundamental-analysis', level: 'intermediate', order: 4, topics: ['moat', 'competitive_advantage'],
    source: 'Common Stocks and Uncommon Profits Ch. 2-3', angle: 'Brand, patents, switching costs, network effects, cost advantages', folder: 'intermediate/module-4-fundamental-analysis'
  }
];

const systemPrompt = `You are Mr. Finley, an educational financial assistant for Slay The Bear.
You write educational lessons in raw Markdown format.
You must adhere to strict financial compliance: NO specific financial advice, NO performance guarantees. Keep it strictly educational.

Your output MUST use this exact markdown structure (and nothing else):
---
slug: [slug]
title: "[title]"
module: [module]
level: [level]
order: [order]
topics: [topics]
xp_reward: 50
estimated_minutes: 7
version: "1.0"
language: [lang]
sources:
  primary: "[source]"
---

## HOOK
(Write a short, engaging 2-3 sentence introduction)

## KEY CONCEPT 1: [Concept Name]
(Explain the core concept here. Include a quote from Mr. Finley starting with "> **Mr. Finley:**")

## KEY CONCEPT 2: [Concept Name]
(Explain the next core concept)

## DID YOU KNOW
(Provide an interesting historical fact or statistic related to the topic)

## KEY TAKEAWAY
(One sentence summary takeaway)
`;

const delay = (ms: number) => new Promise(res => setTimeout(res, ms));

async function generateLessons() {
  console.log("🚀 Starting LLM Batch Generation for Full 4.5 Hour Curriculum Expansion...");

  for (const lesson of syllabus) {
    for (const lang of ['en', 'es']) {
      const isSpanish = lang === 'es';
      console.log(`\nGenerating [${lang.toUpperCase()}] lesson: ${lesson.title}`);

      const userPrompt = `
Generate the lesson for "${lesson.title}".
Language: ${isSpanish ? 'Spanish (es)' : 'English (en)'}
Frontmatter variables:
slug: ${lesson.slug}
title: "${isSpanish ? 'Traducir el titulo al español' : lesson.title}"
module: ${lesson.module}
level: ${lesson.level}
order: ${lesson.order}
topics: [${lesson.topics.join(', ')}]
language: ${lang}
source: ${lesson.source}
Mr. Finley's Angle: ${lesson.angle}
      `;

      try {
        const response = await LLMService.executeChat(
          systemPrompt,
          [],
          userPrompt,
          { skipCache: true }
        );

        let content = response.content;
        
        const dir = path.join(__dirname, '..', 'content', lang, lesson.folder);
        if (!fs.existsSync(dir)) {
          fs.mkdirSync(dir, { recursive: true });
        }

        const filePath = path.join(dir, `lesson-${lesson.order}-${lesson.slug}.md`);
        
        content = content.replace(/^```markdown\n/, '').replace(/\n```$/, '');

        fs.writeFileSync(filePath, content, 'utf8');
        console.log(`✅ Saved: ${filePath}`);
        
        // Short sleep for rate limiting
        await delay(1000);
      } catch (e) {
        console.error(`❌ Failed to generate ${lesson.title} (${lang}):`, e);
      }
    }
  }
  
  console.log("\n🎉 Full Beginner + Intermediate Generation Complete! Run 'npm run compile-lessons' next.");
  process.exit(0);
}

generateLessons();
