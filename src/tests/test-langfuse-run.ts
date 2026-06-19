import { Langfuse } from 'langfuse';

console.log('Langfuse exported:', typeof Langfuse);
const langfuse = new Langfuse({
  publicKey: 'pk-lf-mock',
  secretKey: 'sk-lf-mock',
  baseUrl: 'http://localhost:3000'
});

console.log('Langfuse instance created:', typeof langfuse.trace);
