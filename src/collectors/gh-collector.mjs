import { execFileSync } from 'node:child_process';

function defaultExecFn(command, args, options = {}) {
  return execFileSync(command, args, {
    encoding: 'utf8',
    stdio: ['pipe', 'pipe', 'pipe'],
    windowsHide: true,
    ...options,
  });
}

export function collectGitHubStatus(domainConfig, execFn = defaultExecFn) {
  const { id, repoOwner, repoName } = domainConfig;
  if (!repoOwner || !repoName) {
    return {
      domainId: id,
      openPullRequests: [],
      openIssues: [],
      error: 'Repository coordinates not configured',
    };
  }

  const repoSlug = `${repoOwner}/${repoName}`;
  try {
    const prsRaw = execFn('gh', [
      'pr',
      'list',
      '--repo',
      repoSlug,
      '--state',
      'open',
      '--json',
      'number,title,url,headRefName',
    ]);
    const openPullRequests = JSON.parse(prsRaw.trim() || '[]');

    const issuesRaw = execFn('gh', [
      'issue',
      'list',
      '--repo',
      repoSlug,
      '--state',
      'open',
      '--json',
      'number,title,url',
    ]);
    const openIssues = JSON.parse(issuesRaw.trim() || '[]');

    return {
      domainId: id,
      repoExists: true,
      openPullRequests,
      openIssues,
      error: null,
    };
  } catch (error) {
    const message = error.message || String(error);
    const isMissingRepo = /Could not resolve to a Repository/i.test(message);
    return {
      domainId: id,
      repoExists: isMissingRepo ? false : null,
      openPullRequests: [],
      openIssues: [],
      error: message,
    };
  }
}
