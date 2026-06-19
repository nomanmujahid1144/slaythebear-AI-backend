# SLAY THE BEAR - COURSE CONTENT INJECTION GUIDE
## How source materials become Mr. Finley lessons inside the backend

---

## THE PIPELINE

```
SOURCE MATERIAL (books, Khan Academy, Investopedia, SEC.gov)
        │
        ▼
YOU READ AND EXTRACT key concepts, facts, formulas
        │
        ▼
REWRITE in Mr. Finley's voice using the Engagement Framework
(hook → concept → knowledge check → example → DYK → scenario → takeaway → teaser)
        │
        ▼
RUN THROUGH QA TOOLKIT
(plagiarism scanner → quality analyzer → engagement scorer)
        │
        ▼
FIX any flags. Re-run QA until clean.
        │
        ▼
FORMAT as JSON matching the Mongoose Lesson schema
        │
        ▼
SEED into MongoDB via seed script
        │
        ▼
LIVE on the backend. Frontend pulls via /api/lessons/:slug
```

---

## CONTENT FILE STRUCTURE

Store raw lesson content as markdown files during development.
Convert to JSON for database seeding.

```
content/
├── en/
│   ├── beginner/
│   │   ├── module-1-money-management/
│   │   │   ├── lesson-1-building-a-budget.md
│   │   │   ├── lesson-2-emergency-funds.md
│   │   │   ├── lesson-3-saving-strategies.md
│   │   │   ├── lesson-4-financial-habits.md
│   │   │   └── quiz-module-1.json
│   │   ├── module-2-credit-debt/
│   │   │   ├── lesson-1-credit-scores.md
│   │   │   ├── lesson-2-credit-reports.md
│   │   │   ├── lesson-3-credit-cards.md
│   │   │   ├── lesson-4-managing-debt.md
│   │   │   ├── lesson-5-good-vs-bad-debt.md
│   │   │   └── quiz-module-2.json
│   │   └── module-3-foundations-investing/
│   │       ├── lesson-1-what-is-investing.md
│   │       ├── lesson-2-risk-vs-reward.md
│   │       ├── lesson-3-inflation.md
│   │       ├── lesson-4-compound-interest.md
│   │       ├── lesson-5-time-horizon.md
│   │       └── quiz-module-3.json
│   ├── intermediate/
│   │   ├── module-1-markets-investments/
│   │   ├── module-2-diversification/
│   │   ├── module-3-retirement/
│   │   └── module-4-fundamental-analysis/
│   ├── advanced/
│   │   ├── module-1-technical-analysis/
│   │   ├── module-2-options/
│   │   ├── module-3-futures-commodities/
│   │   ├── module-4-forex/
│   │   └── module-5-reits-alternatives/
│   └── expert/
│       ├── module-1-portfolio-construction/
│       ├── module-2-macroeconomics/
│       ├── module-3-institutional-markets/
│       └── module-4-trading-psychology/
├── es/
│   └── (mirror structure in Spanish)
├── quizzes/
│   └── (all quiz JSON files)
├── references/
│   ├── investopedia/
│   ├── khan-academy/
│   ├── book-excerpts/
│   └── sec-gov/
└── seed/
    ├── seed-levels.json
    ├── seed-modules.json
    ├── seed-lessons.json
    ├── seed-quizzes.json
    └── seed-badges.json
```

---

## LESSON MARKDOWN FORMAT

Every lesson file follows this template. Write content here first, run through QA, then convert to JSON for seeding.

```markdown
---
slug: building-a-budget
title: Building a Budget
module: money-management-fundamentals
level: beginner
order: 1
topics: [budgeting, income, expenses, savings]
xp_reward: 50
estimated_minutes: 7
version: "1.0"
sources:
  primary: "I Will Teach You To Be Rich - Ramit Sethi (Ch. 4)"
  secondary: "The Richest Man in Babylon - George Clason"
  reference: "Khan Academy Personal Finance / CFPB budgeting guide"
---

## HOOK

Did you know that people who write down a budget save on average 20% more 
than those who don't? And no, a budget isn't about restricting yourself. 
It's about telling your money where to go instead of wondering where it went.

## KEY CONCEPT 1: Income vs Expenses

Mr. Finley:
"Every financial plan starts with two numbers: what comes in and what goes 
out. Most people only track one of those. That's like trying to fill a 
bathtub with the drain open."

Your income is everything you earn after taxes - your paycheck, side hustle 
revenue, freelance work, any money that hits your bank account regularly.

Your expenses split into two categories:

**Fixed expenses** don't change month to month. Rent, car payment, 
insurance, subscriptions. These are predictable.

**Variable expenses** fluctuate. Groceries, dining out, entertainment, 
shopping. These are where most people lose control without realizing it.

### KNOWLEDGE CHECK

Before we continue - without looking at your bank account, can you guess 
within $100 how much you spent on food last month? Most people can't. 
That gap between what you think you spend and what you actually spend is 
exactly why budgeting matters.

## KEY CONCEPT 2: The 50/30/20 Framework

One approach that works well as a starting point:

- 50% of after-tax income → needs (rent, groceries, insurance, minimums)
- 30% → wants (dining, entertainment, shopping, subscriptions)
- 20% → savings and extra debt payments

Mr. Finley:
"This isn't a rigid rule. It's a starting line. Some people in high cost 
cities spend 60% on needs. Some aggressive savers push 40% to savings. 
The framework gives you a mirror to hold up to your spending and ask: 
does this match what I actually want my money to do?"

## KEY CONCEPT 3: Tracking and Automation

The secret isn't willpower. It's automation.

Set up your accounts so the money moves before you have a chance to spend it:
1. Paycheck hits checking account
2. Same day: automatic transfer to savings (20%)
3. Same day: automatic bill pay for fixed expenses (50%)
4. What's left is your spending money (30%)

Mr. Finley:
"Willpower is a depletable resource. You don't brush your teeth through 
willpower - you do it because it's a habit. Money management works 
the same way. Automate the right behaviors and the results follow."

## DID YOU KNOW

The concept of "paying yourself first" dates back to 1926. George Samuel 
Clason wrote The Richest Man in Babylon, where the character Arkad teaches: 
"A part of all I earn is mine to keep." Nearly 100 years later, this 
principle remains the foundation of every personal finance strategy.

## SCENARIO

You just got your first real paycheck: $3,800 after taxes. Your fixed 
expenses are $2,100 (rent, car, insurance, phone). You have $800 in 
credit card debt at 22% APR.

What would you prioritize?

A) Save the full remaining $1,700  
B) Pay off the credit card first, then save what's left  
C) Split it: some to savings, some to debt, some for fun  

There's no single right answer here, but let's think through each option 
and what it means for your financial trajectory...

[Mr. Finley walks through each option educationally, explaining the 
math behind interest rates vs savings rates, without recommending 
a specific choice]

## KEY TAKEAWAY

A budget is not a restriction. It's a decision you make in advance 
about what matters to you, so your money goes where you actually 
want it to go.

## NEXT UP

Next lesson, we'll talk about the one financial safety net that 
every expert agrees you need before you invest a single dollar. 
It's boring. It's not sexy. And it might be the most important 
thing you ever build.
```

---

## SOURCE TO LESSON MAPPING (Hassan's Curriculum)

### BEGINNER LEVEL

#### Module 1: Money Management Fundamentals

| Lesson | Primary Source | What To Extract | Mr. Finley Angle |
|---|---|---|---|
| Building a Budget | Ramit Sethi - Ch. 4 "Conscious Spending Plan" | 50/30/20 framework, automation, tracking vs budgeting | "A budget is a roadmap for your money. Every dollar should have a purpose before you spend it." |
| Emergency Funds | Richest Man in Babylon + CFPB | 3-6 months concept, where to keep it, how to build it | "An emergency fund isn't designed to make money. It's designed to buy peace of mind." |
| Saving Strategies | Ramit Sethi - Ch. 5 | Pay yourself first, automation, short vs long term goals | Automate good decisions so willpower isn't the bottleneck |
| Financial Habits | Psychology of Money - Ch. 10, 18 | Delayed gratification, lifestyle inflation, discipline vs emotion | Behavior matters more than knowledge |

#### Module 2: Credit & Debt

| Lesson | Primary Source | What To Extract | Mr. Finley Angle |
|---|---|---|---|
| Credit Scores | CFPB + Investopedia | FICO breakdown (35/30/15/10/10), score ranges, factors | "Credit is a tool. Like any tool, it can build something valuable or create damage if used incorrectly." |
| Credit Reports | SEC/CFPB | How to read, dispute errors, annual free report rights | Your credit report is your financial resume |
| Credit Cards | Ramit Sethi - Ch. 1 | APR, grace periods, minimum payments trap, rewards | Credit cards are a convenience tool not a borrowing tool |
| Managing Debt | Dave Ramsey - debt snowball concept | Snowball vs avalanche, prioritization, psychological wins | Math says avalanche. Behavior says snowball. Both work. |
| Good vs Bad Debt | Richest Man in Babylon | Debt that builds assets vs debt that funds consumption | Not all debt is evil. Understand the difference. |

#### Module 3: Foundations of Investing

| Lesson | Primary Source | What To Extract | Mr. Finley Angle |
|---|---|---|---|
| What is Investing | Intelligent Investor - Ch. 1 | Investment vs speculation, ownership, why invest at all | "Time is often the most powerful asset an investor owns." |
| Risk vs Reward | Psychology of Money - Ch. 6 | Risk tolerance, volatility is not loss, risk spectrum | Risk is the price of admission. You don't get returns without it. |
| Inflation | Khan Academy + Fed education | Purchasing power erosion, real vs nominal returns, CPI | Your savings account might be losing money in real terms |
| Compound Interest | Little Book of Common Sense - Ch. 1 | Exponential growth, Rule of 72, time advantage, compounding math | The 8th wonder of the world. Show the math. |
| Time Horizon | Random Walk - Ch. 12 | Long term vs short term, sequence risk, why youth is an advantage | A 25-year-old has the most valuable asset in investing: time |

---

### INTERMEDIATE LEVEL

#### Module 1: Markets & Investments

| Lesson | Primary Source | What To Extract |
|---|---|---|
| Stocks | Intelligent Investor Ch. 1 + One Up On Wall Street Ch. 1-3 | Ownership, equity, why stock prices move |
| Bonds | Random Walk Ch. 9-10 | Lending to governments/companies, yields, interest rate relationship |
| ETFs | Little Book of Common Sense Ch. 3-4 | Basket of securities, passive vs active, expense ratios |
| Mutual Funds | Bogle - expense ratio drag, active vs passive data | Why most active funds underperform, fee impact over 30 years |
| Index Investing | Random Walk Ch. 14 + Bogle entire thesis | Buy the haystack, market efficiency for retail, S&P 500 history |

#### Module 2: Diversification & Asset Allocation

| Lesson | Primary Source | What To Extract |
|---|---|---|
| Diversification | Intelligent Asset Allocator Ch. 2-3 | Not all eggs in one basket, correlation, why it works |
| Correlation | Bernstein - correlation matrices | Assets that don't move together reduce portfolio risk |
| Asset Classes | Random Walk Ch. 11 | Stocks, bonds, real estate, commodities, cash, international |
| Portfolio Risk | All About Asset Allocation Ch. 4-5 | Standard deviation, drawdowns, max loss, risk-adjusted returns |

#### Module 3: Retirement Planning

| Lesson | Primary Source | What To Extract |
|---|---|---|
| Retirement Accounts | Simple Path to Wealth Ch. 8-10 + IRS.gov | 401k, IRA, Roth, contribution limits, employer match |
| Compounding Over Time | Little Book of Common Sense + compound interest calc | 25 vs 35 start age comparison, monthly contribution math |
| Retirement Income | Vanguard research papers | 4% rule, withdrawal strategies, sequence risk |

#### Module 4: Fundamental Analysis

| Lesson | Primary Source | What To Extract |
|---|---|---|
| Revenue & Earnings | Intelligent Investor Ch. 11-12 | Top line vs bottom line, growth rates, quality of earnings |
| Cash Flow | Buffett's Letters + SEC EDGAR | Free cash flow, operating cash flow, why cash flow matters more than earnings |
| Valuation Basics | One Up On Wall Street Ch. 10-11 | P/E ratio, PEG ratio, price-to-book, when cheap is actually cheap |
| Economic Moats | Common Stocks and Uncommon Profits Ch. 2-3 | Brand, patents, switching costs, network effects, cost advantages |

---

### ADVANCED LEVEL

#### Module 1: Technical Analysis

| Lesson | Primary Source | What To Extract |
|---|---|---|
| Support & Resistance | Murphy Ch. 4 | Price floors and ceilings, breakouts, significance |
| Trends | Murphy Ch. 3 | Uptrend, downtrend, sideways, trendlines, channels |
| Moving Averages | Murphy Ch. 9 | SMA, EMA, 50-day, 200-day, golden/death cross |
| Volume | Murphy Ch. 7 | Volume confirms price, divergence, on-balance volume |
| Momentum | Murphy Ch. 10 | RSI, MACD, momentum indicators, overbought/oversold |

#### Module 2: Options

| Lesson | Primary Source | What To Extract |
|---|---|---|
| Calls & Puts | Natenberg Ch. 1-2 | Right to buy, right to sell, intrinsic vs time value |
| Premiums | Natenberg Ch. 3-4 | What determines premium, volatility impact, time decay |
| Expiration | McMillan Ch. 1 | Time value erosion, theta, expiration Friday mechanics |
| Assignment Risk | OCC education materials | When assignment happens, early exercise, pin risk |

#### Module 3: Futures & Commodities

| Lesson | Primary Source | What To Extract |
|---|---|---|
| Futures Contracts | Hull Ch. 1-2 | Obligation vs option, margin, marking to market |
| Commodities Markets | Jim Rogers - Hot Commodities Ch. 1-4 | Supply/demand, storage costs, contango/backwardation |
| Hedging | Hull Ch. 3 | Farmers hedging crops, airlines hedging fuel, basis risk |
| Speculation | Hull Ch. 1 + CME education | Leverage, directional bets, why most speculators lose |

#### Module 4: Forex

| Lesson | Primary Source | What To Extract |
|---|---|---|
| Currency Pairs | BabyPips Pre-school + Elementary | Major/minor/exotic, pip, lot size, base/quote |
| Exchange Rates | Art of Currency Trading Ch. 2-3 | What moves rates, floating vs fixed, purchasing power parity |
| Central Banks | BIS papers + Fed education | Rate decisions, intervention, forward guidance, QE/QT |
| Global Capital Flows | Art of Currency Trading Ch. 7-8 | Carry trade, risk-on/risk-off, current account deficits |

#### Module 5: REITs & Alternatives

| Lesson | Primary Source | What To Extract |
|---|---|---|
| REIT Fundamentals | Intelligent REIT Investor Ch. 1-4 | FFO, AFFO, NAV, dividend requirements, REIT structure |
| Private Equity | CAIA Level I Ch. 6-8 | LBO basics, vintage year, J-curve, PE lifecycle |
| Hedge Funds | CAIA Level I Ch. 9-10 | Long/short, market neutral, event driven, fee structure |
| Alternative Assets | All About Asset Allocation Ch. 10 | Commodities, timber, art, collectibles, when they help |

---

### EXPERT LEVEL

#### Module 1: Portfolio Construction

| Lesson | Primary Source | What To Extract |
|---|---|---|
| Portfolio Design | Bernstein - Intelligent Asset Allocator Ch. 5-7 | Mean-variance, efficient frontier, Sharpe ratio optimization |
| Risk Budgeting | Swensen - Pioneering Portfolio Management Ch. 4-5 | Risk allocation, factor exposure, marginal contribution to risk |
| Position Sizing | Van Tharp - Trade Your Way to Financial Freedom | Kelly criterion basics, max position as % of portfolio, conviction sizing |
| Portfolio Monitoring | Vanguard research papers | Rebalancing triggers, tax-loss harvesting, drift tolerance |

#### Module 2: Macroeconomics

| Lesson | Primary Source | What To Extract |
|---|---|---|
| GDP | Khan Academy Macro + Dalio | What GDP measures, real vs nominal, growth drivers |
| Inflation | Dalio - Big Debt Crises Part 1 | CPI, PCE, demand-pull vs cost-push, hyperinflation examples |
| Monetary Policy | Dalio + Fed education | Fed funds rate, open market operations, QE/QT, transmission mechanism |
| Fiscal Policy | Economics in One Lesson Ch. 1-5 | Government spending, taxation, deficit, multiplier effect |
| Economic Cycles | Dalio - "How The Economic Machine Works" video + PDF | Short-term debt cycle, long-term debt cycle, deleveraging |

#### Module 3: Institutional Markets

| Lesson | Primary Source | What To Extract |
|---|---|---|
| Market Makers | Flash Boys Ch. 1-5 | Bid-ask spread, providing liquidity, HFT overview |
| Liquidity | Schwager - Market Wizards interviews | What liquidity means practically, slippage, market depth |
| Institutional Flows | Marks - The Most Important Thing Ch. 2-4 | How big money moves markets, 13F filings, smart money tracking |
| Derivatives Impact | Taleb - Fooled by Randomness Ch. 5-7 | How derivatives amplify market moves, tail risk, systemic risk |

#### Module 4: Trading Psychology

| Lesson | Primary Source | What To Extract |
|---|---|---|
| Emotional Control | Trading in the Zone Ch. 1-4 | Fear and greed cycle, trading state of mind, consistency |
| Cognitive Biases | Kahneman - Thinking Fast and Slow Ch. 10-14, 25-26 | Anchoring, loss aversion, availability bias, overconfidence |
| Discipline | Atomic Habits Ch. 1-4 applied to finance | Systems vs goals, habit stacking, environment design |
| Decision Making | Psychology of Money Ch. 1, 3, 7, 18 | Enough, luck vs skill, reasonable vs rational, room for error |

---

## QUIZ JSON FORMAT

Each module quiz follows this structure. 10 questions, 4 options, 80% to pass.

```json
{
  "slug": "beginner-module-1-quiz",
  "title": "Money Management Fundamentals Quiz",
  "module_slug": "money-management-fundamentals",
  "level": "beginner",
  "quiz_type": "module_completion",
  "total_questions": 10,
  "pass_threshold": 0.8,
  "xp_reward_pass": 100,
  "xp_reward_perfect": 50,
  "max_attempts": -1,
  "questions": [
    {
      "id": "q1",
      "question": "What does a budget primarily help you do?",
      "options": [
        "Restrict all spending to necessities only",
        "Decide in advance where your money goes",
        "Maximize investment returns",
        "Eliminate all debt immediately"
      ],
      "correct_index": 1,
      "explanation": "A budget is a plan for your money, not a restriction. It helps you allocate spending intentionally so your money goes where you actually want it to go.",
      "topic": "budgeting",
      "difficulty": "beginner"
    },
    {
      "id": "q2",
      "question": "In the 50/30/20 framework, what does the 20% represent?",
      "options": [
        "Entertainment and dining",
        "Rent and utilities",
        "Savings and extra debt payments",
        "Transportation costs"
      ],
      "correct_index": 2,
      "explanation": "The 50/30/20 framework allocates 50% to needs, 30% to wants, and 20% to savings and additional debt reduction beyond minimum payments.",
      "topic": "budgeting",
      "difficulty": "beginner"
    },
    {
      "id": "q3",
      "question": "How many months of expenses should an emergency fund typically cover?",
      "options": [
        "1-2 months",
        "3-6 months",
        "12-18 months",
        "24 months or more"
      ],
      "correct_index": 1,
      "explanation": "Financial experts generally recommend keeping 3-6 months of essential expenses in an easily accessible emergency fund. The exact amount depends on job stability and personal circumstances.",
      "topic": "emergency_funds",
      "difficulty": "beginner"
    },
    {
      "id": "q4",
      "question": "Which type of expense typically changes month to month?",
      "options": [
        "Rent or mortgage",
        "Car insurance premium",
        "Grocery spending",
        "Subscription services"
      ],
      "correct_index": 2,
      "explanation": "Grocery spending is a variable expense that fluctuates based on what and how much you buy. Rent, insurance premiums, and subscriptions are generally fixed.",
      "topic": "budgeting",
      "difficulty": "beginner"
    },
    {
      "id": "q5",
      "question": "What is the primary advantage of automating savings transfers?",
      "options": [
        "It earns higher interest rates",
        "It removes the need for willpower in saving consistently",
        "It makes your money grow faster",
        "It protects against inflation"
      ],
      "correct_index": 1,
      "explanation": "Automation works because it removes the decision point. When savings happen before you see the money, you don't rely on motivation or willpower to save consistently.",
      "topic": "saving_strategies",
      "difficulty": "beginner"
    },
    {
      "id": "q6",
      "question": "What does 'pay yourself first' mean?",
      "options": [
        "Spend money on things you enjoy before paying bills",
        "Set aside savings before spending on anything else",
        "Pay off all debts before saving",
        "Invest in yourself through education before investing money"
      ],
      "correct_index": 1,
      "explanation": "Paying yourself first means directing money to savings and investments as the first priority when you receive income, before allocating to other expenses.",
      "topic": "saving_strategies",
      "difficulty": "beginner"
    },
    {
      "id": "q7",
      "question": "What is lifestyle inflation?",
      "options": [
        "The general increase in cost of living over time",
        "Increasing your spending as your income grows",
        "The cost of maintaining a luxury lifestyle",
        "Inflation that only affects high-income earners"
      ],
      "correct_index": 1,
      "explanation": "Lifestyle inflation occurs when you increase spending in proportion to income increases. Earning more but spending more means your savings rate stays flat.",
      "topic": "financial_habits",
      "difficulty": "beginner"
    },
    {
      "id": "q8",
      "question": "Why is an emergency fund usually kept in a savings account rather than invested in stocks?",
      "options": [
        "Savings accounts earn more money",
        "Emergency funds need to be accessible and stable, not subject to market swings",
        "It is illegal to use investment accounts for emergencies",
        "Stocks are only for long-term retirement goals"
      ],
      "correct_index": 1,
      "explanation": "Emergency funds prioritize liquidity and stability. You need to access the money quickly without worrying that a market downturn has reduced its value.",
      "topic": "emergency_funds",
      "difficulty": "beginner"
    },
    {
      "id": "q9",
      "question": "If you earn $4,000 per month after taxes and follow the 50/30/20 rule, how much goes to savings?",
      "options": [
        "$600",
        "$800",
        "$1,200",
        "$2,000"
      ],
      "correct_index": 1,
      "explanation": "20% of $4,000 is $800. Under the 50/30/20 framework, $2,000 goes to needs, $1,200 to wants, and $800 to savings and debt reduction.",
      "topic": "budgeting",
      "difficulty": "beginner"
    },
    {
      "id": "q10",
      "question": "Which financial habit has the most impact on long-term wealth building?",
      "options": [
        "Finding the highest-paying job possible",
        "Consistently saving a percentage of income regardless of amount",
        "Avoiding all debt at all costs",
        "Timing the stock market perfectly"
      ],
      "correct_index": 1,
      "explanation": "Consistency matters more than amount. Someone who saves 15% of a moderate income for 30 years will typically build more wealth than someone with a high income who saves inconsistently.",
      "topic": "financial_habits",
      "difficulty": "beginner"
    }
  ]
}
```

---

## SEED SCRIPT

Feed this to Antigravity to build:

```
Build a database seed script at scripts/seed-content.ts that:

1. Reads all JSON files from content/seed/ directory
2. Seeds in this order (respecting references):
   a. Levels (5 records: beginner through master)
   b. Badges (12 records from the badge list)
   c. Modules (16 records, referencing their level)
   d. Lessons (50+ records, referencing their module)
   e. Quizzes (16 records, referencing their module)
3. Uses Mongoose insertMany with ordered: false for speed
4. Skips existing records (upsert by slug)
5. Logs progress: "Seeded 5 levels, 16 modules, 52 lessons, 16 quizzes, 12 badges"

Add npm script: "seed": "ts-node scripts/seed-content.ts"
Add npm script: "seed:reset": "ts-node scripts/seed-content.ts --reset"
(--reset drops collections first)
```

---

## CONVERSION: MARKDOWN TO JSON

After QA passes, convert lesson markdown to JSON:

```
Build a conversion script at scripts/md-to-json.ts that:

1. Reads a lesson markdown file with frontmatter (slug, title, etc.)
2. Parses the markdown sections:
   - HOOK → content.introduction
   - KEY CONCEPT sections → content.key_concepts array
   - DID YOU KNOW → content.did_you_know
   - Mr. Finley quotes → content.finley_quote (first one found)
   - KEY TAKEAWAY → content.summary
3. Outputs a JSON file matching the Lesson Mongoose schema
4. Validates the JSON against a Zod schema before saving

Usage: ts-node scripts/md-to-json.ts --input content/en/beginner/module-1/lesson-1.md --output content/seed/lessons/
```

---

## LOCALIZATION: ENGLISH TO SPANISH

For Señor Finley:

```
After English lessons pass QA:
1. Use Claude or GPT to translate each lesson to Spanish
2. Run the translated version through the same QA toolkit with --level and Spanish reference texts
3. Store as separate records with language: "es" and slug: "building-a-budget" (same slug, different language)
4. Frontend requests lessons with ?language=es parameter
5. API returns Spanish content from the same endpoint
```

---

## CONTENT DELIVERY API FLOW

```
Frontend: GET /api/levels
Backend: Returns all levels with user's unlock status

Frontend: User taps "Beginner"
Frontend: GET /api/levels/beginner/modules
Backend: Returns 3 modules with lesson counts and completion %

Frontend: User taps "Money Management"
Frontend: GET /api/modules/money-management-fundamentals/lessons
Backend: Returns 4 lessons with progress status (not started / in progress / complete)

Frontend: User taps "Building a Budget"
Frontend: GET /api/lessons/building-a-budget?language=en
Backend: Returns full lesson content (introduction, key_concepts, did_you_know, finley_quote, summary)

Frontend: User reads lesson, taps "Mark Complete & Continue"
Frontend: POST /api/lessons/building-a-budget/complete
Backend: Awards 50 XP, updates progress, checks badge triggers, returns next lesson slug

Frontend: User finishes all 4 lessons, "Test Out of Beginner Level" appears
Frontend: GET /api/quizzes/beginner-module-1-quiz
Backend: Returns 10 questions WITHOUT correct_index

Frontend: User answers all 10, taps "Confirm Answer" per question
Frontend: POST /api/quizzes/beginner-module-1-quiz/submit
Body: { answers: [{ question_id: "q1", selected_index: 1 }, ...] }
Backend: Scores, awards XP, checks 80% threshold, returns results with explanations
```
