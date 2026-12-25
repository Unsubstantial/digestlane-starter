'use strict';

const { getTests } = require('./lead-magnet.test');

function run() {
  const tests = getTests();
  let passed = 0;
  let failed = 0;

  console.log(`Running ${tests.length} DigestLane Starter unit tests...\n`);

  for (const test of tests) {
    try {
      test.fn();
      passed += 1;
      console.log(`  [PASS] ${test.name}`);
    } catch (err) {
      failed += 1;
      console.error(`  [FAIL] ${test.name}`);
      console.error(`         ${err && err.stack ? err.stack : err}`);
    }
  }

  console.log(`\nSummary: ${passed} passed, ${failed} failed.`);
  if (failed > 0) {
    process.exitCode = 1;
  }
}

run();
