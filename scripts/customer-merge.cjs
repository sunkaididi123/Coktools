// Resolve only reviewed UI-removal conflicts with unchanged upstream content.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const rules = require('./customer-merge-rules.json');
const normalize = value => value.replace(/\r\n/g, '\n');

function resolveBoundary(file, customer, base, upstream) {
  const rule = rules.find(item => item.file === file && item.base === base && item.customer === customer);
  if (!rule || !base || upstream === base) return null;
  // Only an insertion before OR after the exact unchanged removed block is safe.
  if (upstream.indexOf(base) !== upstream.lastIndexOf(base)) return null;
  if (upstream.startsWith(base)) return customer + upstream.slice(base.length);
  if (upstream.endsWith(base)) return upstream.slice(0, -base.length) + customer;
  return null;
}

function resolveCustomerBoundaryConflicts(root, git) {
  const files = git(root, ['diff', '--name-only', '--diff-filter=U']).split('\n').filter(Boolean);
  if (!files.length || files.some(file => !rules.some(rule => rule.file === file))) return false;
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'coktools-boundary-'));
  const resolved = [];
  try {
    for (const file of files) {
      const stages = [2, 1, 3].map(stage => normalize(git(root, ['show', `:${stage}:${file}`], { trim: false })));
      if (stages.some(source => /^(?:<{7}|\|{7}|={7}|>{7})/m.test(source))) return false;
      const inputs = stages.map((source, index) => {
        const target = path.join(temp, String(index));
        fs.writeFileSync(target, source);
        return target;
      });
      const result = spawnSync('git', ['merge-file', '--diff3', '-p', '-L', 'customer', '-L', 'base', '-L', 'upstream', ...inputs],
        { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
      if (result.error || result.status === null || result.status < 1 || result.status > 127) return false;
      let rejected = false, count = 0;
      const source = normalize(result.stdout).replace(
        /^<<<<<<< customer\n([\s\S]*?)^\|\|\|\|\|\|\| base\n([\s\S]*?)^=======\n([\s\S]*?)^>>>>>>> upstream\n/gm,
        (conflict, customer, base, upstream) => {
          const merged = resolveBoundary(file, customer, base, upstream);
          if (merged === null) { rejected = true; return conflict; }
          count++;
          return merged;
        });
      if (rejected || !count || /^(?:<{7}|\|{7}|={7}|>{7})/m.test(source)) return false;
      resolved.push({ file, source });
    }
    // No file is changed unless every conflict matches a reviewed rule.
    for (const { file, source } of resolved) fs.writeFileSync(path.join(root, file), source);
    git(root, ['add', '--', ...files]);
    return git(root, ['diff', '--name-only', '--diff-filter=U']) === '';
  } finally {
    if (path.dirname(path.resolve(temp)) !== path.resolve(os.tmpdir())) throw new Error('Unexpected temporary merge directory');
    fs.rmSync(temp, { recursive: true, force: true });
  }
}

module.exports = { resolveBoundary, resolveCustomerBoundaryConflicts };
