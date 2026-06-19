module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  testMatch: ['**/tests/**/*.test.ts', '**/src/tests/**/*.test.ts'],
  testPathIgnorePatterns: ['/node_modules/', '/\\.kilo/'],
  verbose: true,
  forceExit: true,
};

