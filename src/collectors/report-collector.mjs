import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { PROPOSAL_KINDS } from '../domain/registry.mjs';

const SAFE_ID_PATTERN = /^[a-zA-Z0-9_-]+$/;
const SAFE_RULE_TARGET = /^rules\/[a-zA-Z0-9_-]+\.md$/;
const SAFE_SKILL_TARGET = /^skills\/[a-zA-Z0-9_-]+\/[a-zA-Z0-9_./-]+$/;
const SAFE_AGENT_TARGET = /^agents\/[a-zA-Z0-9_-]+\.md$/;
const SAFE_CODE_TARGET = /^(src\/[a-zA-Z0-9_./-]+\.mjs|bin\/[a-zA-Z0-9_-]+\.mjs|test\/[a-zA-Z0-9_./-]+\.test\.mjs)$/;
const SAFE_LESSON_TARGET = /^lessons\/[a-zA-Z0-9_-]+\.md$/;

export function validateProposalTarget(kind, target) {
  if (!PROPOSAL_KINDS.includes(kind)) {
    throw new Error(`Proposal kind must be one of ${PROPOSAL_KINDS.join(', ')}: ${kind}`);
  }
  if (!target || typeof target !== 'string') {
    throw new Error('Proposal target must be a non-empty string');
  }
  const normalized = target.replace(/\\/g, '/');
  if (normalized.includes('..') || normalized.startsWith('/')) {
    throw new Error(`Target path escapes repository boundary: ${target}`);
  }
  if (kind === 'rule' && !SAFE_RULE_TARGET.test(normalized)) {
    throw new Error(`Rule proposal target must match rules/<name>.md: ${target}`);
  }
  if (kind === 'skill' && !SAFE_SKILL_TARGET.test(normalized)) {
    throw new Error(`Skill proposal target must match skills/<name>/<file>: ${target}`);
  }
  if (kind === 'agent' && !SAFE_AGENT_TARGET.test(normalized)) {
    throw new Error(`Agent proposal target must match agents/<name>.md: ${target}`);
  }
  if (kind === 'code' && !SAFE_CODE_TARGET.test(normalized)) {
    throw new Error(`Code proposal target must match src/**/*.mjs, bin/*.mjs, or test/**/*.test.mjs: ${target}`);
  }
  if (kind === 'lesson' && !SAFE_LESSON_TARGET.test(normalized)) {
    throw new Error(`Lesson proposal target must match lessons/<name>.md: ${target}`);
  }
  return normalized;
}

export function writeWorkerReport({
  stateDir = path.join(process.cwd(), '.state'),
  workerId,
  domainId,
  modelUsed = 'unknown',
  summary,
  proposals = [],
}) {
  if (!workerId || typeof workerId !== 'string' || !SAFE_ID_PATTERN.test(workerId)) {
    throw new Error('workerId must be a safe alphanumeric identifier');
  }
  if (!domainId || typeof domainId !== 'string') {
    throw new Error('domainId must be a non-empty string');
  }
  if (!summary || typeof summary !== 'string') {
    throw new Error('summary must be a non-empty string');
  }
  if (!Array.isArray(proposals)) {
    throw new Error('proposals must be an array');
  }

  const workerDir = path.join(stateDir, 'reports', workerId);
  fs.mkdirSync(workerDir, { recursive: true });

  const timestamp = new Date().toISOString();
  const randomSuffix = crypto.randomBytes(4).toString('hex');
  const reportId = `report-${Date.now()}-${randomSuffix}`;
  const filePath = path.join(workerDir, `${reportId}.json`);
  const tempPath = `${filePath}.${randomSuffix}.tmp`;

  const validatedProposals = proposals.map((prop, index) => {
    if (!prop.kind || !PROPOSAL_KINDS.includes(prop.kind)) {
      throw new Error(
        `Proposal at index ${index} must have kind in ${PROPOSAL_KINDS.join(', ')}`
      );
    }
    if (!prop.title || typeof prop.title !== 'string') {
      throw new Error(`Proposal at index ${index} must have a valid title`);
    }
    if (!prop.content || typeof prop.content !== 'string') {
      throw new Error(`Proposal at index ${index} must have string content`);
    }
    const normalizedTarget = validateProposalTarget(prop.kind, prop.target);
    const resolves = Array.isArray(prop.resolves)
      ? prop.resolves.filter((r) => typeof r === 'string' && r.trim().length > 0)
      : [];

    const proposalId = prop.id || `prop-${workerId}-${Date.now()}-${index}`;
    return {
      id: proposalId,
      kind: prop.kind,
      title: prop.title,
      target: normalizedTarget,
      content: prop.content,
      why: prop.why || '',
      resolves,
      autoApply: Boolean(prop.autoApply ?? prop.kind !== 'code'),
      state: 'PENDING',
    };
  });

  const record = {
    reportId,
    workerId,
    domainId,
    modelUsed,
    timestamp,
    summary,
    proposals: validatedProposals,
  };

  fs.writeFileSync(tempPath, JSON.stringify(record, null, 2), 'utf8');
  fs.renameSync(tempPath, filePath);

  return record;
}

export function ingestWorkerReports(stateDir = path.join(process.cwd(), '.state')) {
  const reportsDir = path.join(stateDir, 'reports');
  if (!fs.existsSync(reportsDir)) {
    return { reports: [], pendingProposals: [] };
  }

  const reports = [];
  const pendingProposals = [];

  const workerEntries = fs.readdirSync(reportsDir, { withFileTypes: true });
  for (const workerEntry of workerEntries) {
    if (!workerEntry.isDirectory()) continue;
    const workerId = workerEntry.name;
    const workerPath = path.join(reportsDir, workerId);
    const files = fs.readdirSync(workerPath);

    for (const file of files) {
      if (!file.endsWith('.json') || file.endsWith('.tmp')) continue;
      const fullPath = path.join(workerPath, file);
      try {
        const raw = fs.readFileSync(fullPath, 'utf8');
        const report = JSON.parse(raw);
        reports.push(report);

        if (Array.isArray(report.proposals)) {
          for (const proposal of report.proposals) {
            if (proposal.state === 'PENDING') {
              pendingProposals.push({
                ...proposal,
                workerId: report.workerId,
                domainId: report.domainId,
                reportId: report.reportId,
                reportFilePath: fullPath,
              });
            }
          }
        }
      } catch (err) {
        if (err && err.code === 'ENOENT') continue;
      }
    }
  }

  return { reports, pendingProposals };
}
