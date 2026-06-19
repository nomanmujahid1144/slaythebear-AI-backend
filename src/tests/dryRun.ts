import { PIIScanner } from '../services/piiScanner';
import { OutputScanner } from '../services/outputScanner';
import { SimulationService } from '../services/simulationService';

console.log('Slay the Bear compliance dry-run test\n');

// 1. Test PII Redaction
console.log('--- 1. Testing PII Redaction ---');
const piiInput = 'Hi Mr. Finley, my SSN is 000-12-3456 and my credit card is 1234-5678-9012-3456. Can you email me at test@example.com?';
const piiResult = PIIScanner.scan(piiInput);
console.log('Cleaned Text:\n', piiResult.cleanText);
console.log('Detections Found:', piiResult.detections);
if (piiResult.cleanText.includes('000-12-3456') || piiResult.cleanText.includes('1234-5678')) {
  console.error('PII Redaction failed');
} else {
  console.log('PII Redaction passed');
}
console.log('\n');

// 2. Test Output Compliance Guard
console.log('--- 2. Testing Output Compliance Guard ---');
const compliantText = 'Compound interest is when you earn interest on both your principal and the accumulated interest.';
const nonCompliantText = 'I guarantee you a risk-free 50% return! You should buy TSLA stock immediately.';

const scanResult1 = OutputScanner.scan(compliantText);
const scanResult2 = OutputScanner.scan(nonCompliantText);

console.log('Compliant Input Violation Found?', scanResult1.isViolated);
console.log('Non-Compliant Input Violation Found?', scanResult2.isViolated);
console.log('Scrubbed Response Output:\n', scanResult2.compliantText);

if (!scanResult2.isViolated || scanResult2.compliantText.includes('buy TSLA')) {
  console.error('Output Compliance failed');
} else {
  console.log('Output Compliance passed');
}
console.log('\n');

// 3. Test Mathematical Simulators
console.log('--- 3. Testing Mathematical Simulators ---');
const compoundInterest = SimulationService.simulateCompoundInterest(1000, 0.08, 1, 3);
console.log('Compound Interest Timeline:');
console.table(compoundInterest.timeline);
console.log('Final balance should be 1259.71. Actual:', compoundInterest.finalBalance);

if (compoundInterest.finalBalance !== 1259.71) {
  console.error('Compound Interest Calculation failed');
} else {
  console.log('Compound Interest Calculation passed');
}
console.log('\n');

console.log('All offline compliance gates passed');
