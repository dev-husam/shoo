// Checks store-listing field lengths in docs/store/*.md (title/subtitle 30, short 80, keywords 100).
import { readFileSync, readdirSync } from 'node:fs';

const LIMITS = [
  [/^\*\*App name \(30\):\*\* (.+)$/m, 30, 'title'],
  [/^\*\*Subtitle \(iOS, 30\):\*\* (.+)$/m, 30, 'subtitle'],
  [/^\*\*Short description \(Play, 80\):\*\* (.+)$/m, 80, 'short description'],
  [/^## Keywords \(iOS, 100\)\n(.+)$/m, 100, 'keywords'],
];
const dir = new URL('../docs/store/', import.meta.url);
let bad = 0;
for (const f of readdirSync(dir).filter((n) => n.endsWith('.md') && n !== 'README.md')) {
  const text = readFileSync(new URL(f, dir), 'utf8');
  for (const [re, max, name] of LIMITS) {
    const v = text.match(re)?.[1]?.trim();
    const len = v ? [...v].length : -1;
    const ok = v !== undefined && len <= max;
    if (!ok) bad++;
    console.log(`${ok ? '✓' : '✗'} ${f.padEnd(9)} ${name.padEnd(18)} ${String(len).padStart(3)}/${max}`);
  }
}
process.exit(bad ? 1 : 0);
