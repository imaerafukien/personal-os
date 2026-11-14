import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { PIPELINE_STAGES } from '../domain/registry.mjs';

function writeFileAtomically(filePath, content) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const suffix = crypto.randomBytes(4).toString('hex');
  const tempPath = `${filePath}.${Date.now()}.${suffix}.tmp`;
  fs.writeFileSync(tempPath, content, 'utf8');
  fs.renameSync(tempPath, filePath);
}

export function getPipelineManifest(stateDir, ticketId) {
  const manifestPath = path.join(stateDir, 'pipeline', ticketId, 'manifest.json');
  if (fs.existsSync(manifestPath)) {
    try {
      return JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    } catch {
      // Fall through to default initialized manifest
    }
  }

  return {
    ticketId,
    domainId: null,
    currentStage: 'STAGE_1_CONTEXT',
    awaitingExecutiveDecision: false,
    executiveGate: null,
    nextStage: null,
    stages: {},
    history: [],
  };
}

export function advancePipelineStage({
  stateDir,
  ticketId,
  domainId = null,
  stageId,
  status = 'COMPLETED',
  summary = '',
  artifactContent = null,
  agentId = null,
  modelTier = null,
  thinkingEffort = null,
  hasTradeoffs = false,
  bouncedReason = null,
  resolvedSlug = null,
  resolvedBaseSlug = null,
  resolvedEffort = null,
  activeFallback = false,
}) {
  if (!stateDir || !ticketId || !stageId) {
    throw new Error('advancePipelineStage requires stateDir, ticketId, and stageId');
  }

  const manifest = getPipelineManifest(stateDir, ticketId);
  if (domainId && !manifest.domainId) {
    manifest.domainId = domainId;
  }

  // 1. Fresh-Eyes Isolation check: Writer != Reviewer != Verifier
  if (stageId === 'STAGE_4_REVIEW' || stageId === 'STAGE_5_VERIFICATION') {
    const stage3Agent = manifest.stages?.STAGE_3_IMPLEMENTATION?.agentId;
    if (agentId && stage3Agent && agentId === stage3Agent) {
      throw new Error(
        'Fresh-eyes violation: Reviewer/Verifier agentId cannot match Stage 3 Implementer agentId'
      );
    }
  }

  const ticketDir = path.join(stateDir, 'pipeline', ticketId);
  fs.mkdirSync(ticketDir, { recursive: true });

  // 2. Write stage artifact if provided
  if (artifactContent) {
    const stageMeta = PIPELINE_STAGES[stageId];
    const artifactFileName = stageMeta?.artifactFile || `${stageId}.md`;
    writeFileAtomically(path.join(ticketDir, artifactFileName), artifactContent);
  }

  // 3. Record stage execution metadata
  manifest.stages[stageId] = {
    status,
    summary,
    agentId: agentId || null,
    modelTier: modelTier || PIPELINE_STAGES[stageId]?.modelTier || null,
    thinkingEffort: thinkingEffort || PIPELINE_STAGES[stageId]?.thinkingEffort || null,
    resolvedSlug: resolvedSlug || null,
    resolvedBaseSlug: resolvedBaseSlug || null,
    resolvedEffort: resolvedEffort || null,
    activeFallback: Boolean(activeFallback),
    hasTradeoffs: Boolean(hasTradeoffs),
    bouncedReason: bouncedReason || null,
    completedAt: new Date().toISOString(),
  };

  // 4. Handle State Transitions
  if (status === 'SOFT_CAP_JUSTIFICATION_REQUIRED') {
    manifest.awaitingExecutiveDecision = true;
    manifest.executiveGate = 'GATE_2_TRADEOFF_SELECTION';
    manifest.nextStage = 'STAGE_3_IMPLEMENTATION';
  } else if (status === 'BOUNCED_TO_IMPLEMENTER') {
    manifest.currentStage = 'STAGE_3_IMPLEMENTATION';
    manifest.awaitingExecutiveDecision = false;
    manifest.executiveGate = null;
    manifest.nextStage = null;
  } else if (stageId === 'STAGE_3_IMPLEMENTATION' && status === 'BOUNCED_TO_SPEC') {
    // Upward Bounce Rule: bounce back to STAGE_2_SPEC without improvise
    manifest.currentStage = 'STAGE_2_SPEC';
    manifest.awaitingExecutiveDecision = false;
    manifest.executiveGate = null;
    manifest.nextStage = null;
  } else if (stageId === 'STAGE_1_CONTEXT') {
    manifest.awaitingExecutiveDecision = true;
    manifest.executiveGate = 'GATE_1_EXECUTIVE_ALIGNMENT';
    manifest.nextStage = 'STAGE_2_SPEC';
  } else if (stageId === 'STAGE_2_SPEC') {
    if (hasTradeoffs) {
      manifest.awaitingExecutiveDecision = true;
      manifest.executiveGate = 'GATE_2_TRADEOFF_SELECTION';
      manifest.nextStage = 'STAGE_3_IMPLEMENTATION';
    } else {
      manifest.currentStage = 'STAGE_3_IMPLEMENTATION';
      manifest.awaitingExecutiveDecision = false;
      manifest.executiveGate = null;
      manifest.nextStage = null;
    }
  } else if (stageId === 'STAGE_3_IMPLEMENTATION') {
    manifest.currentStage = 'STAGE_4_REVIEW';
    manifest.awaitingExecutiveDecision = false;
    manifest.executiveGate = null;
    manifest.nextStage = null;
  } else if (stageId === 'STAGE_4_REVIEW') {
    manifest.currentStage = 'STAGE_5_VERIFICATION';
    manifest.awaitingExecutiveDecision = false;
    manifest.executiveGate = null;
    manifest.nextStage = null;
  } else if (stageId === 'STAGE_5_VERIFICATION') {
    manifest.currentStage = 'STAGE_6_RELEASE';
    manifest.awaitingExecutiveDecision = true;
    manifest.executiveGate = 'L4_PRODUCTION_RELEASE_GATE';
    manifest.nextStage = null;
  } else if (stageId === 'STAGE_6_RELEASE') {
    manifest.currentStage = 'COMPLETED';
    manifest.awaitingExecutiveDecision = false;
    manifest.executiveGate = null;
    manifest.nextStage = null;
  }

  // 5. Append to history log
  manifest.history.push({
    stageId,
    status,
    agentId: agentId || null,
    summary,
    resolvedSlug: resolvedSlug || null,
    resolvedBaseSlug: resolvedBaseSlug || null,
    resolvedEffort: resolvedEffort || null,
    activeFallback: Boolean(activeFallback),
    bouncedReason: bouncedReason || null,
    timestamp: new Date().toISOString(),
  });

  writeFileAtomically(
    path.join(ticketDir, 'manifest.json'),
    JSON.stringify(manifest, null, 2)
  );

  return manifest;
}

export function recordExecutiveDecision({
  stateDir,
  ticketId,
  decisionSummary,
  translatedTechnicalConstraints = '',
}) {
  if (!stateDir || !ticketId || !decisionSummary) {
    throw new Error('recordExecutiveDecision requires stateDir, ticketId, and decisionSummary');
  }

  const manifest = getPipelineManifest(stateDir, ticketId);
  const ticketDir = path.join(stateDir, 'pipeline', ticketId);
  fs.mkdirSync(ticketDir, { recursive: true });

  manifest.awaitingExecutiveDecision = false;

  if (manifest.nextStage) {
    manifest.currentStage = manifest.nextStage;
  } else if (manifest.executiveGate === 'GATE_1_EXECUTIVE_ALIGNMENT') {
    manifest.currentStage = 'STAGE_2_SPEC';
  } else if (manifest.executiveGate === 'GATE_2_TRADEOFF_SELECTION') {
    manifest.currentStage = 'STAGE_3_IMPLEMENTATION';
  } else if (
    manifest.executiveGate === 'L4_PRODUCTION_RELEASE_GATE' ||
    manifest.currentStage === 'STAGE_6_RELEASE'
  ) {
    manifest.currentStage = 'COMPLETED';
  }

  manifest.executiveGate = null;
  manifest.nextStage = null;

  // Append to executive-decisions.md
  const decisionsPath = path.join(ticketDir, 'executive-decisions.md');
  const timestamp = new Date().toISOString();
  const entry = [
    `## Executive Decision (${timestamp})`,
    `- **Decision**: ${decisionSummary}`,
    translatedTechnicalConstraints
      ? `- **Translated Technical Constraints**: ${translatedTechnicalConstraints}`
      : null,
    '',
  ]
    .filter((line) => line !== null)
    .join('\n');

  if (fs.existsSync(decisionsPath)) {
    fs.appendFileSync(decisionsPath, entry + '\n', 'utf8');
  } else {
    writeFileAtomically(decisionsPath, entry + '\n');
  }

  manifest.history.push({
    event: 'EXECUTIVE_DECISION',
    decisionSummary,
    translatedTechnicalConstraints,
    timestamp,
  });

  writeFileAtomically(
    path.join(ticketDir, 'manifest.json'),
    JSON.stringify(manifest, null, 2)
  );

  return manifest;
}

export function listPipelineManifests(stateDir) {
  const pipelineDir = path.join(stateDir, 'pipeline');
  if (!fs.existsSync(pipelineDir)) {
    return {};
  }

  const manifests = {};
  const entries = fs.readdirSync(pipelineDir, { withFileTypes: true });

  for (const entry of entries) {
    if (entry.isDirectory()) {
      const manifestPath = path.join(pipelineDir, entry.name, 'manifest.json');
      if (fs.existsSync(manifestPath)) {
        try {
          const parsed = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
          const key = parsed.ticketId || entry.name;
          manifests[key] = parsed;
        } catch {
          // Ignore corrupt manifests
        }
      }
    }
  }

  return manifests;
}
