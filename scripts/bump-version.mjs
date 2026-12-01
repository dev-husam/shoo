#!/usr/bin/env node
/**
 * Version single source of truth: package.json "version" (semver x.y.z).
 *
 *   node scripts/bump-version.mjs            # sync native projects to package.json
 *   node scripts/bump-version.mjs patch      # bump package.json (+ lockfile), then sync
 *   node scripts/bump-version.mjs 1.4.0      # set an explicit version, then sync
 *   node scripts/bump-version.mjs --check    # exit 1 if native projects drift (CI)
 *
 * Synced fields
 *   Android  android/app/build.gradle      versionName "x.y.z" · versionCode <build>
 *   iOS      ios/App/App.xcodeproj         MARKETING_VERSION x.y.z · CURRENT_PROJECT_VERSION <build>
 *
 * The build number is derived, never hand-edited:  build = major·1 000 000 + minor·1 000 + patch
 * (1.2.3 → 1002003). It grows with every release, so Play's versionCode and the App Store's
 * CFBundleVersion are always strictly increasing as long as minor/patch stay below 1000.
 *
 * `npm version <patch|minor|major>` runs this script (via the "version" lifecycle hook in
 * package.json) so the native files land in the same commit and tag — see `npm run release:*`.
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, relative } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const P = {
  pkg: join(root, 'package.json'),
  lock: join(root, 'package-lock.json'),
  gradle: join(root, 'android/app/build.gradle'),
  pbxproj: join(root, 'ios/App/App.xcodeproj/project.pbxproj'),
};

const SEMVER = /^(\d+)\.(\d+)\.(\d+)$/;

export function parse(v) {
  const m = SEMVER.exec(v);
  if (!m) throw new Error(`Not a plain x.y.z version: "${v}"`);
  return m.slice(1, 4).map(Number);
}

export function bump(v, kind) {
  if (SEMVER.test(kind)) return kind;
  const [ma, mi, pa] = parse(v);
  if (kind === 'major') return `${ma + 1}.0.0`;
  if (kind === 'minor') return `${ma}.${mi + 1}.0`;
  if (kind === 'patch') return `${ma}.${mi}.${pa + 1}`;
  throw new Error(`Unknown bump "${kind}" (use patch | minor | major | x.y.z)`);
}

export function buildNumber(v) {
  const [ma, mi, pa] = parse(v);
  if (mi > 999 || pa > 999) throw new Error(`minor/patch must be < 1000 for the derived build number (${v})`);
  return ma * 1_000_000 + mi * 1_000 + pa;
}

/** Replace the value between capture groups 1 and 2 on every match (regex needs exactly 2 groups + g flag). */
function setAll(text, re, value, label) {
  let n = 0;
  const out = text.replace(re, (_m, prefix, suffix) => {
    n++;
    return `${prefix}${value}${suffix}`;
  });
  if (!n) throw new Error(`Could not find ${label}`);
  return out;
}

export function syncGradle(src, version, build) {
  let s = setAll(src, /(\bversionCode\s+)\d+()/g, build, 'versionCode in build.gradle');
  s = setAll(s, /(\bversionName\s+)"[^"]*"()/g, `"${version}"`, 'versionName in build.gradle');
  return s;
}

export function syncPbxproj(src, version, build) {
  let s = setAll(src, /(\bMARKETING_VERSION = )[^;]+(;)/g, version, 'MARKETING_VERSION in project.pbxproj');
  s = setAll(s, /(\bCURRENT_PROJECT_VERSION = )[^;]+(;)/g, build, 'CURRENT_PROJECT_VERSION in project.pbxproj');
  return s;
}

function readJson(p) {
  return JSON.parse(readFileSync(p, 'utf8'));
}

function main(argv) {
  const arg = argv[0];
  const check = arg === '--check';
  const pkg = readJson(P.pkg);
  let version = pkg.version;

  if (arg && !check) {
    version = bump(pkg.version, arg);
    pkg.version = version;
    writeFileSync(P.pkg, JSON.stringify(pkg, null, 2) + '\n');
    if (existsSync(P.lock)) {
      const lock = readJson(P.lock);
      lock.version = version;
      if (lock.packages?.['']) lock.packages[''].version = version;
      writeFileSync(P.lock, JSON.stringify(lock, null, 2) + '\n');
    }
  }

  const build = buildNumber(version);
  const targets = [
    [P.gradle, syncGradle],
    [P.pbxproj, syncPbxproj],
  ];
  const drift = [];
  for (const [file, fn] of targets) {
    const before = readFileSync(file, 'utf8');
    const after = fn(before, version, build);
    if (before === after) continue;
    if (check) drift.push(relative(root, file));
    else writeFileSync(file, after);
  }

  if (check) {
    if (drift.length) {
      console.error(`✗ Native versions are out of sync with package.json ${version} (build ${build}):`);
      for (const f of drift) console.error(`  - ${f}`);
      console.error('Run: node scripts/bump-version.mjs');
      process.exit(1);
    }
    console.log(`✓ Native versions match package.json ${version} (build ${build})`);
    return;
  }
  console.log(`Shoo! ${version} · build ${build}`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  try {
    main(process.argv.slice(2));
  } catch (e) {
    console.error(`bump-version: ${e.message}`);
    process.exit(1);
  }
}
