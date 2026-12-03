import assert from 'node:assert/strict';
import test from 'node:test';
import { parsePositiveTimeoutMs } from '../utils/failureScreenshot';
import { LOG_EVENT } from '../utils/logger';

test('parsePositiveTimeoutMs returns a safe fallback for invalid values', () => {
  const variableName = 'SCREENSHOT_TIMEOUT_TEST';
  const originalValue = process.env[variableName];

  try {
    for (const invalidValue of ['abc', '0', '-1', '']) {
      process.env[variableName] = invalidValue;
      assert.equal(
        parsePositiveTimeoutMs(variableName, 2000, LOG_EVENT.INVALID_TIMEOUT_CONFIG),
        2000,
      );
    }

    process.env[variableName] = '250';
    assert.equal(
      parsePositiveTimeoutMs(variableName, 2000, LOG_EVENT.INVALID_TIMEOUT_CONFIG),
      250,
    );
  } finally {
    if (originalValue === undefined) {
      delete process.env[variableName];
    } else {
      process.env[variableName] = originalValue;
    }
  }
});
