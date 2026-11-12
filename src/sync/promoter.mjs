import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { ingestWorkerReports, validateProposalTarget } from '../collectors/report-collector.mjs';
import { resolveMistakes } from '../collectors/retrospect-collector.mjs';
import { syncAssetsToGlobal } from './asset-syncer.mjs';

function defaultExecFn(command, args, options = {}) {
  return execFileSync(command, args, {
    encoding: 'utf8',
    stdio: ['pipe', 'pipe', 'pipe'],
    windowsHide: true,
    ...options,
  });
}

function defaultVerifyFn(repoRoot, execFn = defaultExecFn) {
  execFn(process.execPath, ['--test', 'test/mise.test.mjs'], {
    cwd: repoRoot,
    timeout: 15000,
  });
}

function writeJsonAtomically(filePath, data) {
  const tempPath = `${filePath}.${Date.now()}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  fs.writeFileSync(tempPath, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tempPath, filePath);
}

export function promoteProposal({
  repoRoot = process.cwd(),
  stateDir = path.join(process.cwd(), '.state'),
  proposalId,
  ticketId = 'age-5',
  dryRun = false,
  createBranchAndPr = false,
  verifyTests = null,
  execFn = defaultExecFn,
  verifyFn = null,
  replayCheckFn = null,
}) {
  if (!proposalId) {
    throw new Error('proposalId is required');
  }

  const { pendingProposals } = ingestWorkerReports(stateDir);
  const proposal = pendingProposals.find((p) => p.id === proposalId);

  if (!proposal) {
    throw new Error(`Pending proposal not found with id: ${proposalId}`);
  }

  const normalizedTarget = validateProposalTarget(proposal.kind, proposal.target);
  const normalizedRepoRoot = path.resolve(repoRoot);
  const resolvedTarget = path.resolve(normalizedRepoRoot, normalizedTarget);
  const relativeTarget = path.relative(normalizedRepoRoot, resolvedTarget);
  if (relativeTarget.startsWith('..') || path.isAbsolute(relativeTarget)) {
    throw new Error(`Target path escapes repository boundary: ${proposal.target}`);
  }

  if (dryRun) {
    return {
      promoted: false,
      dryRun: true,
      proposalId,
      targetPath: resolvedTarget,
      proposal,
    };
  }

  const hadPreviousTarget = fs.existsSync(resolvedTarget);
  const previousContent = hadPreviousTarget ? fs.readFileSync(resolvedTarget, 'utf8') : null;

  fs.mkdirSync(path.dirname(resolvedTarget), { recursive: true });
  const tempTarget = `${resolvedTarget}.${Date.now()}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  fs.writeFileSync(tempTarget, proposal.content, 'utf8');
  fs.renameSync(tempTarget, resolvedTarget);

  const shouldVerifyTests =
    verifyTests !== null
      ? Boolean(verifyTests)
      : proposal.kind === 'code' || Boolean(verifyFn);
  const shouldCheckReplay = Boolean(replayCheckFn);

  if (shouldVerifyTests || shouldCheckReplay) {
    try {
      if (shouldVerifyTests) {
        const runner = verifyFn || (() => defaultVerifyFn(normalizedRepoRoot, execFn));
        runner(normalizedRepoRoot);
      }
      if (shouldCheckReplay && typeof replayCheckFn === 'function') {
        const replayRes = replayCheckFn(normalizedRepoRoot);
        if (replayRes && replayRes.passed === false) {
          throw new Error(
            `Replay gate failed: candidateScore (${replayRes.candidateScore}) < baselineScore (${replayRes.baselineScore})`
          );
        }
      }
    } catch (verifyErr) {
      if (hadPreviousTarget) {
        fs.writeFileSync(resolvedTarget, previousContent, 'utf8');
      } else if (fs.existsSync(resolvedTarget)) {
        fs.unlinkSync(resolvedTarget);
      }

      const rawReport = fs.readFileSync(proposal.reportFilePath, 'utf8');
      const reportData = JSON.parse(rawReport);
      for (const item of reportData.proposals) {
        if (item.id === proposalId) {
          item.state = 'FAILED_VERIFICATION';
          item.verificationError = verifyErr.message || String(verifyErr);
          item.failedAt = new Date().toISOString();
        }
      }
      writeJsonAtomically(proposal.reportFilePath, reportData);

      return {
        promoted: false,
        rolledBack: true,
        proposalId,
        targetPath: resolvedTarget,
        error: verifyErr.message || String(verifyErr),
      };
    }
  }

  const rawReport = fs.readFileSync(proposal.reportFilePath, 'utf8');
  const reportData = JSON.parse(rawReport);
  for (const item of reportData.proposals) {
    if (item.id === proposalId) {
      item.state = 'PROMOTED';
      item.promotedAt = new Date().toISOString();
      item.promotedPath = normalizedTarget;
    }
  }

  const allResolved = reportData.proposals.every((item) => item.state !== 'PENDING');
  let archivedTo = null;

  if (allResolved) {
    const archiveWorkerDir = path.join(stateDir, 'archive', proposal.workerId);
    fs.mkdirSync(archiveWorkerDir, { recursive: true });
    const reportFileName = path.basename(proposal.reportFilePath);
    const archiveFilePath = path.join(archiveWorkerDir, reportFileName);

    writeJsonAtomically(archiveFilePath, reportData);
    fs.unlinkSync(proposal.reportFilePath);
    archivedTo = archiveFilePath;
  } else {
    writeJsonAtomically(proposal.reportFilePath, reportData);
  }

  let branchCreated = null;
  let prUrl = null;
  if (createBranchAndPr) {
    const cleanTicket = ticketId.toLowerCase().replace(/[^a-z0-9-]/g, '');
    const cleanSlug = proposalId.toLowerCase().replace(/[^a-z0-9-]/g, '-');
    const branchName = `marvenpmanzano/${cleanTicket}-promote-${cleanSlug}`;
    const prTitle = `feat(os): promote worker proposal ${proposal.title} (${ticketId.toUpperCase()})`;
    execFn('git', ['-C', repoRoot, 'checkout', '-b', branchName]);
    execFn('git', ['-C', repoRoot, 'add', resolvedTarget]);
    execFn('git', ['-C', repoRoot, 'commit', '-m', prTitle]);
    try {
      execFn('git', ['-C', repoRoot, 'push', '-u', 'origin', branchName]);
      const prOut = execFn('gh', [
        'pr',
        'create',
        '--title',
        prTitle,
        '--body',
        `Automated promotion of proposal \`${proposalId}\` (${proposal.kind} -> \`${normalizedTarget}\`) for Linear issue ${ticketId.toUpperCase()}.`,
        '--head',
        branchName,
      ]);
      if (typeof prOut === 'string' && prOut.trim()) {
        prUrl = prOut.trim();
      }
    } catch {}
    branchCreated = branchName;
  }

  if (Array.isArray(proposal.resolves) && proposal.resolves.length > 0) {
    try {
      resolveMistakes(stateDir, proposal.resolves, proposal.id);
    } catch {}
  }

  return {
    promoted: true,
    rolledBack: false,
    dryRun: false,
    proposalId,
    kind: proposal.kind,
    title: proposal.title,
    target: normalizedTarget,
    targetPath: resolvedTarget,
    archivedTo,
    allResolved,
    branchCreated,
    prUrl,
  };
}

export function autoPromotePendingProposals({
  repoRoot = process.cwd(),
  stateDir = path.join(repoRoot, '.state'),
  globalConfigDir,
  dryRun = false,
  includeCode = false,
  verifyFn = null,
  replayCheckFn = null,
  execFn = defaultExecFn,
} = {}) {
  if (dryRun) {
    return { promoted: [], failed: [], synced: null };
  }

  const { pendingProposals } = ingestWorkerReports(stateDir);
  const promoted = [];
  const failed = [];

  for (const proposal of pendingProposals) {
    const isSafeConfig = ['rule', 'skill', 'agent', 'lesson'].includes(proposal.kind);
    const isEligible = isSafeConfig || includeCode || Boolean(proposal.autoApply);
    if (!isEligible) continue;

    try {
      const result = promoteProposal({
        repoRoot,
        stateDir,
        proposalId: proposal.id,
        dryRun: false,
        verifyFn,
        replayCheckFn,
        execFn,
      });

      if (result.promoted) {
        promoted.push(result);
      } else {
        failed.push(result);
      }
    } catch (err) {
      failed.push({
        promoted: false,
        rolledBack: false,
        proposalId: proposal.id,
        error: err.message || String(err),
      });
    }
  }

  let synced = null;
  if (promoted.length > 0) {
    synced = syncAssetsToGlobal({
      repoRoot,
      globalConfigDir,
      dryRun: false,
    });
  }

  return { promoted, failed, synced };
}
