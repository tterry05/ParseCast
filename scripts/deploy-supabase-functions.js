#!/usr/bin/env node
const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const repoRoot = path.resolve(__dirname, '..');
const functionsDir = path.join(repoRoot, 'supabase', 'functions');
const dryRun = process.argv.includes('--dry-run') || process.env.DRY_RUN === '1' || process.env.DRY_RUN === 'true';

if (!fs.existsSync(functionsDir)) {
  console.error('No supabase/functions directory found at', functionsDir);
  process.exit(1);
}

const entries = fs.readdirSync(functionsDir, { withFileTypes: true });

const validNameRe = /^[A-Za-z][A-Za-z0-9_-]*$/;
const slugs = entries
  .filter((e) => e.isDirectory())
  .map((d) => d.name)
  .filter((name) => {
    // skip invalid Supabase function names (must start with a letter, allow alphanumerics, underscore and hyphen)
    if (!validNameRe.test(name)) return false;

    const dirPath = path.join(functionsDir, name);
    let files = [];
    try { files = fs.readdirSync(dirPath); } catch (e) { return false; }

    // prefer explicit function.toml markers
    if (files.includes('function.toml')) return true;

    const hasIndex = files.some((f) => /^(index)\.(ts|js|tsx|jsx)$/.test(f));
    if (hasIndex) return true;

    const hasSource = files.some((f) => /\.(ts|js|tsx|jsx)$/.test(f));
    if (hasSource) return true;

    const srcDir = path.join(dirPath, 'src');
    if (fs.existsSync(srcDir)) {
      try {
        const srcFiles = fs.readdirSync(srcDir);
        if (srcFiles.some((f) => /\.(ts|js|tsx|jsx)$/.test(f))) return true;
      } catch (e) {
        // ignore
      }
    }

    return false;
  });

if (slugs.length === 0) {
  console.log('No deployable functions found in', functionsDir);
  process.exit(0);
}

console.log('Deploying functions:', slugs.join(', '));
let failed = [];

for (const slug of slugs) {
  try {
    console.log('\n---- Deploying', slug, '----');
    if (dryRun) {
      console.log(`[dry-run] would run: npx --yes supabase functions deploy ${slug} --no-verify-jwt`);
    } else {
      execSync(`npx --yes supabase functions deploy ${slug} --no-verify-jwt`, { stdio: 'inherit', cwd: repoRoot, shell: true });
    }
  } catch (err) {
    console.error('Failed to deploy', slug, err && err.message);
    failed.push(slug);
  }
}

if (failed.length) {
  console.error('\nSome functions failed to deploy:', failed.join(', '));
  process.exit(2);
}

console.log('\nAll functions deployed successfully.');
process.exit(0);
