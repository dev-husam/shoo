import { describe, expect, it } from 'vitest';
import { bump, buildNumber, syncGradle, syncPbxproj } from '../scripts/bump-version.mjs';

describe('bump-version', () => {
  it('bumps semver parts', () => {
    expect(bump('1.2.3', 'patch')).toBe('1.2.4');
    expect(bump('1.2.3', 'minor')).toBe('1.3.0');
    expect(bump('1.2.3', 'major')).toBe('2.0.0');
    expect(bump('1.2.3', '4.5.6')).toBe('4.5.6');
    expect(() => bump('1.2.3', 'nope')).toThrow();
  });

  it('derives a strictly increasing build number', () => {
    expect(buildNumber('1.0.0')).toBe(1_000_000);
    expect(buildNumber('1.2.3')).toBe(1_002_003);
    const order = ['1.0.0', '1.0.1', '1.0.999', '1.1.0', '1.999.0', '2.0.0'].map(buildNumber);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(() => buildNumber('1.1000.0')).toThrow();
  });

  it('rewrites gradle and pbxproj fields', () => {
    const g = syncGradle('        versionCode 7\n        versionName "0.9"\n', '1.2.3', 1_002_003);
    expect(g).toBe('        versionCode 1002003\n        versionName "1.2.3"\n');
    const x = syncPbxproj('MARKETING_VERSION = 1.0;\nCURRENT_PROJECT_VERSION = 1;\nMARKETING_VERSION = 1.0;\n', '1.2.3', 1_002_003);
    expect(x).toBe('MARKETING_VERSION = 1.2.3;\nCURRENT_PROJECT_VERSION = 1002003;\nMARKETING_VERSION = 1.2.3;\n');
    expect(() => syncGradle('nothing here', '1.0.0', 1)).toThrow();
  });
});
