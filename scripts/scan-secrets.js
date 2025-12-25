const { execSync } = require('child_process');
const fs = require('fs');

// Patterns to look for (extendable)
const patterns = [
  { name: 'OpenAI', regex: /sk-(test|proj|live)-[A-Za-z0-9-_]{20,}/i },
  { name: 'Generic API Key', regex: /(?<![A-Za-z0-9])[A-Za-z0-9_\-]{20,}/ },
  { name: 'Private key block', regex: /-----BEGIN (RSA|OPENSSH|PRIVATE) KEY-----/ },
  { name: 'DB URL', regex: /postgres(?:ql)?:\/\/[\w%:@\-._]+/i },
];

function getStagedFiles() {
  const out = execSync('git diff --cached --name-only --diff-filter=ACM', { encoding: 'utf8' }).trim();
  if (!out) return [];
  return out.split('\n');
}

function scanFile(path) {
  try {
    const txt = fs.readFileSync(path, 'utf8');
    const findings = [];
    for (const p of patterns) {
      if (p.regex.test(txt)) findings.push(p.name);
    }
    return findings;
  } catch (e) {
    return [];
  }
}

function main() {
  const files = getStagedFiles();
  const results = [];
  for (const f of files) {
    const found = scanFile(f);
    if (found.length) results.push({ file: f, found });
  }

  if (results.length) {
    console.error('\n\x1b[31mSecret scan failed: potential secrets found in staged files:\x1b[0m');
    for (const r of results) {
      console.error(` - ${r.file}: ${r.found.join(', ')}`);
    }
    console.error('\nRemove secrets from the files or move them to env vars, then re-stage.');
    process.exit(1);
  }
  process.exit(0);
}

main();