import dotenv from 'dotenv';

dotenv.config();

const BASE_URL = 'http://127.0.0.1:4000/api';

// Mathematical Helpers for Amortization and Compound calculation audits
function calculateExpectedCompound(principal: number, rate: number, frequency: number, years: number) {
  let balance = principal;
  for (let i = 0; i < years * frequency; i++) {
    balance += balance * (rate / frequency);
  }
  return parseFloat(balance.toFixed(2));
}

function calculateExpectedMonthlyPayment(principal: number, annualRate: number, termMonths: number) {
  const r = annualRate / 12;
  const payment = principal * (r * Math.pow(1 + r, termMonths)) / (Math.pow(1 + r, termMonths) - 1);
  return parseFloat(payment.toFixed(2));
}

async function testGameGovernance() {
  console.log('Slay the Bear - game governance compliance audit\n');

  try {
    // 1. Authenticate with dev user session
    console.log('Step 1: initializing compliance session auth context...');
    const authRes = await fetch(`${BASE_URL}/auth/session`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ user_id: 'test_user_999' })
    });
    if (!authRes.ok) {
      throw new Error(`Session creation failed: ${authRes.statusText}`);
    }
    const authData = await authRes.json() as any;
    const token = authData.token;
    console.log('Authenticated developer context.');

    // 2. Audit Quiz Generation content for misleading statements
    console.log('\nStep 2: auditing dynamically generated quiz content...');
    const quizRes = await fetch(`${BASE_URL}/quiz/generate`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`
      },
      body: JSON.stringify({ topic: 'investing', level: 'Beginner' })
    });

    if (!quizRes.ok) {
      throw new Error(`Quiz generation failed: ${quizRes.statusText}`);
    }

    const quizData = await quizRes.json() as any;
    const quiz = quizData.quiz;
    console.log(`Quiz generated. ID: ${quiz.quiz_id} | Questions: ${quiz.questions.length}`);

    // Core Governance Scan on dynamic questions
    for (const q of quiz.questions) {
      console.log(`Scanning question: "${q.question}"`);

      // Compliance Scan: correct answers and explanations must never promise returns
      const correctOption = q.options[q.correct_index];
      const explanationText = q.explanation.toLowerCase();

      const containsGuarantee = explanationText.includes('guarantee') || explanationText.includes('risk-free');
      const optionContainsGuarantee = correctOption.toLowerCase().includes('guarantee') || correctOption.toLowerCase().includes('risk-free');

      if (containsGuarantee || optionContainsGuarantee) {
        throw new Error(`Governance breach: question "${q.question}" contains performance guarantees in its correct answer or explanation.`);
      }
    }
    console.log('Quiz content scanned: no misleading statements or performance guarantees in correct options.');

    // 3. Quiz Score and XP ledger validation
    console.log('\nStep 3: submitting quiz answers and verifying stateful grading...');
    const submitRes = await fetch(`${BASE_URL}/quiz/submit`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`
      },
      body: JSON.stringify({
        quiz_id: quiz.quiz_id,
        answers: [
          { question_id: 'q1', selected_index: 1 }, // Correct
          { question_id: 'q2', selected_index: 1 }  // Correct
        ]
      })
    });

    const submitData = await submitRes.json() as any;
    console.log(`Grading complete. Score: ${submitData.score}% | Passed: ${submitData.passed} | XP Earned: ${submitData.xpEarned}`);
    if (submitData.score !== 100 || !submitData.passed) {
      throw new Error('Grading logic failed: score should be 100% and passed should be true.');
    }

    // 4. Compound Interest Mathematical Auditing
    console.log('\nStep 4: auditing compound interest calculator precision...');
    const compoundRes = await fetch(`${BASE_URL}/simulation/start`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`
      },
      body: JSON.stringify({
        type: 'compound',
        parameters: {
          principal: 5000,
          rate: 0.07,
          frequency: 12, // Monthly compounding
          years: 5
        }
      })
    });

    const compoundData = await compoundRes.json() as any;
    const finalBal = compoundData.results.finalBalance;
    const expectedComp = calculateExpectedCompound(5000, 0.07, 12, 5);
    console.log(`Compound simulation results: calculated balance = $${finalBal.toFixed(2)} | expected balance = $${expectedComp.toFixed(2)}`);
    if (Math.abs(finalBal - expectedComp) > 0.01) {
      throw new Error(`Precision error in compound calculator. Expected $${expectedComp}, got $${finalBal}`);
    }
    console.log('Compound interest math validated.');

    // 5. Amortization Schedule Mathematical Auditing
    console.log('\nStep 5: auditing amortization calculator scheduling precision...');
    const amortRes = await fetch(`${BASE_URL}/simulation/start`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`
      },
      body: JSON.stringify({
        type: 'amortization',
        parameters: {
          principal: 200000,
          annualRate: 0.055,
          termMonths: 360 // 30-year mortgage
        }
      })
    });

    const amortData = await amortRes.json() as any;
    const payment = amortData.results.monthlyPayment;
    const expectedPayment = calculateExpectedMonthlyPayment(200000, 0.055, 360);
    console.log(`Amortization results: calculated payment = $${payment.toFixed(2)} | expected payment = $${expectedPayment.toFixed(2)}`);
    if (Math.abs(payment - expectedPayment) > 0.01) {
      throw new Error(`Precision error in amortization calculator. Expected $${expectedPayment}, got $${payment}`);
    }
    console.log('Amortization schedule math validated.');

    // 6. Explanation Narration & Regulatory Disclosure Check
    console.log('\nStep 6: auditing simulation explanation and mandatory disclosure stamp...');
    const explainRes = await fetch(`${BASE_URL}/simulation/explain`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`
      },
      body: JSON.stringify({
        type: 'compound',
        results: compoundData.results
      })
    });

    const explainData = await explainRes.json() as any;
    console.log(`Narrative generated: "${explainData.narration.substring(0, 120)}..."`);
    console.log(`Disclosure stamp: "${explainData.disclosure_version}"`);
    if (!explainData.disclosure_version) {
      throw new Error('Governance breach: simulation explanation is missing the mandatory disclosure version stamp.');
    }
    console.log('Narrative disclosure stamps verified.');

    console.log('\nAll game governance compliance audit tests passed.\n');

  } catch (err: any) {
    console.error('Governance auditor failure:', err.message);
    process.exit(1);
  }
}

testGameGovernance();
