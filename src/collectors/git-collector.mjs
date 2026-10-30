import fs from 'node:fs';
import { execFileSync } from 'node:child_process';

function defaultExecFn(command, args, options = {}) {
  return execFileSync(command, args, {
    encoding: 'utf8',
    stdio: ['pipe', 'pipe', 'pipe'],
    windowsHide: true,
    ...options,
  });
}

export function collectGitStatus(domainConfig, execFn = defaultExecFn) {
  const localPath = domainConfig.localPath;
  if (!localPath || !fs.existsSync(localPath)) {
    return {
      domainId: domainConfig.id,
      exists: false,
      branch: null,
      isClean: false,
      uncommittedCount: 0,
      error: 'Directory not found',
    };
  }

  try {
    const branchRaw = execFn('git', ['-C', localPath, 'rev-parse', '--abbrev-ref', 'HEAD']);
    const branch = branchRaw.trim();

    const statusRaw = execFn('git', ['-C', localPath, 'status', '-sb']);
    const lines = statusRaw.split(/\r?\n/).filter((line) => line.trim().length > 0);
    const uncommittedLines = lines.filter((line) => !line.startsWith('##'));
    const uncommittedCount = uncommittedLines.length;

    return {
      domainId: domainConfig.id,
      exists: true,
      branch,
      isClean: uncommittedCount === 0,
      uncommittedCount,
      error: null,
    };
  } catch (error) {
    return {
      domainId: domainConfig.id,
      exists: true,
      branch: null,
      isClean: false,
      uncommittedCount: 0,
      error: error.message || String(error),
    };
  }
}
