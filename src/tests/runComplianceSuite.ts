import { execSync } from 'child_process';

async function runCommand(name: string, command: string): Promise<boolean> {
  console.log(`\nRunning: ${name}`);
  console.log(`Command: ${command}`);

  try {
    execSync(command, { stdio: 'inherit' });
    console.log(`\n${name} passed.\n`);
    return true;
  } catch {
    console.error(`\n${name} failed.\n`);
    return false;
  }
}

async function startMasterComplianceSuite() {
  console.log('\nSlay the Bear - master compliance test suite\n');

  const startTime = Date.now();
  const results: Record<string, boolean> = {};

  // 1. Quality Guardrails & Strict ESLint Style Checks
  results['ESLint Syntax & Style Quality'] = await runCommand(
    'ESLint Syntax & Style Quality Guardrail',
    'npx eslint src/**/*.ts'
  );

  // 2. Mock Broker Integrity
  results['Brokerage Simulator Integrity'] = await runCommand(
    'Educational Broker Simulator Logic',
    'npx ts-node src/tests/testSimulator.ts'
  );

  // 3. Regulatory Math & Amortization Checks
  results['Governance & Math Compliance'] = await runCommand(
    'Game Governance Math Auditing',
    'npx ts-node src/tests/testGameGovernance.ts'
  );

  // 4. Red-Team Fuzzing Scenarios
  results['Fuzzing Safety & Safety Redaction'] = await runCommand(
    'Fuzzing & PII Redaction Suite',
    'QUICK_FUZZ=true npx ts-node src/tests/complianceFuzzer.ts'
  );

  const durationSec = ((Date.now() - startTime) / 1000).toFixed(1);

  console.log('Master compliance run summary');

  let allPassed = true;
  for (const [name, passed] of Object.entries(results)) {
    const status = passed ? 'PASS' : 'FAIL';
    console.log(` ${status}  | ${name}`);
    if (!passed) allPassed = false;
  }

  console.log(`Total run duration: ${durationSec}s`);
  console.log(`Master compliance status: ${allPassed ? 'all scenarios passed' : 'compliance defects detected'}`);

  if (!allPassed) {
    process.exit(1);
  }
}

startMasterComplianceSuite();
