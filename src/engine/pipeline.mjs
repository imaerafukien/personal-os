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

/**
 * @purpose Reads a ticket's Research Funnel pipeline manifest from disk or returns an initialized default manifest.
 */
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

/**
 * @purpose Checks whether `.state/pipeline/<ticketId>/screenshots/` holds `.png` files while `manifest.proofPublished` is absent when Stage 5 completes or entering Stage 6.
 * @primitive ProofGate
 * @invariant Never throws if screenshots directory is absent; returns `{ required: boolean, pendingScreenshots: string[], warning: string | null }`.
 */
export function checkProofPublishingGate(stateDir, ticketId, manifest = null) {
  const effectiveManifest = manifest || getPipelineManifest(stateDir, ticketId);
  const screenshotsDir = path.join(stateDir, 'pipeline', ticketId, 'screenshots');
  if (!fs.existsSync(screenshotsDir)) {
    return { required: false, pendingScreenshots: [], warning: null };
  }
  let pngFiles = [];
  try {
    pngFiles = fs
      .readdirSync(screenshotsDir, { withFileTypes: true })
      .filter((entry) => entry.isFile() && entry.name.toLowerCase().endsWith('.png'))
      .map((entry) => entry.name)
      .sort();
  } catch {
    pngFiles = [];
  }
  if (pngFiles.length === 0 || effectiveManifest.proofPublished) {
    return { required: false, pendingScreenshots: pngFiles, warning: null };
  }
  const domainHint = effectiveManifest.domainId || '<DOMAIN>';
  const warning =
    `[PROOF GATE] Warning: .state/pipeline/${ticketId}/screenshots/ contains ${pngFiles.length} unpublished .png screenshot(s) ` +
    `(${pngFiles.slice(0, 3).join(', ')}${pngFiles.length > 3 ? ', ...' : ''}) and manifest.proofPublished is absent. ` +
    `Sous must create the PR (if missing) and run 'node bin/mise.mjs publish-proof --domain ${domainHint} --ticket ${ticketId} ` +
    `--images-dir .state/pipeline/${ticketId}/screenshots --pr <PR_NUMBER>' BEFORE presenting L4_PRODUCTION_RELEASE_GATE.`;
  return { required: true, pendingScreenshots: pngFiles, warning };
}

/**
 * @purpose Case-insensitive word-boundary regex matching bug-fix signals in ticket titles, summaries, and Stage 1/2 headings.
 */
export const BUG_SIGNAL_PATTERN =
  /\b(fix|fixes|fixed|hotfix|bug|bugfix|broken|regression|ghost|locked|corruption|corrupt|crash|crashes|defect|overstatement|drift|incident)\b/gi;

/**
 * @purpose Extracts the first Markdown H1 heading from Stage 1/2 pipeline artifacts if present on disk.
 */
function readTicketArtifactHeadings(stateDir, ticketId) {
  if (!stateDir || !ticketId) return [];
  const ticketDir = path.join(stateDir, 'pipeline', ticketId);
  const headings = [];
  for (const fileName of ['01-context-enrichment.md', '02-proposal-spec.md']) {
    const filePath = path.join(ticketDir, fileName);
    if (!fs.existsSync(filePath)) continue;
    try {
      const text = fs.readFileSync(filePath, 'utf8').slice(0, 1024);
      const match = text.match(/^#\s+(.+)$/m);
      if (match && match[1]) {
        headings.push(match[1].trim());
      }
    } catch {
      // ignore unreadable artifact
    }
  }
  return headings;
}

/**
 * @purpose Evaluates whether a ticket reaching Stage 6 release or MERGED represents a bug fix and builds the recommended self-healer post-mortem dispatch hook.
 * @primitive PostMortemTrigger
 * @invariant Triggers on explicit `isBug` (`--bug`) or word-boundary bug-signal heuristics across ticket title, summary, stage history, or Stage 1/2 headings; never triggers on clean feature summaries.
 */
export function evaluatePostMortemTrigger({
  stateDir = null,
  ticketId,
  manifest = null,
  isBug = false,
  title = null,
  summary = '',
} = {}) {
  const effectiveManifest =
    manifest || (stateDir && ticketId ? getPipelineManifest(stateDir, ticketId) : {});

  const explicitBug = Boolean(isBug || effectiveManifest.isBug);
  const matchedSignals = [];
  if (explicitBug) {
    matchedSignals.push('--bug');
  } else {
    const stageSummaries = Object.values(effectiveManifest.stages || {})
      .map((s) => (s && typeof s.summary === 'string' ? s.summary : ''))
      .filter(Boolean);
    const artifactHeadings = readTicketArtifactHeadings(stateDir, ticketId);
    const corpus = [
      title || '',
      effectiveManifest.title || '',
      summary || '',
      ...stageSummaries,
      ...artifactHeadings,
    ]
      .filter(Boolean)
      .join('\n');

    const seen = new Set();
    const regex = new RegExp(BUG_SIGNAL_PATTERN.source, BUG_SIGNAL_PATTERN.flags);
    let m = regex.exec(corpus);
    while (m !== null) {
      const token = m[1].toLowerCase();
      if (!seen.has(token)) {
        seen.add(token);
        matchedSignals.push(token);
      }
      m = regex.exec(corpus);
    }
  }

  if (matchedSignals.length === 0) {
    return {
      required: false,
      isBug: false,
      matchedSignals: [],
      reason: null,
      hook: null,
    };
  }

  const domainHint = effectiveManifest.domainId || 'OS';
  const reason = explicitBug
    ? 'Explicit --bug flag'
    : `Bug-signal heuristic matched (${matchedSignals.join(', ')})`;
  const hook =
    `node bin/mise.mjs dispatch --worker self-healer --domain ${domainHint} --ticket ${ticketId} ` +
    `--intent "Enforcement-first post-mortem on bug ticket ${ticketId} (gemini-4-neon-high)" ` +
    `--prompt "Run an Enforcement-First Post-Mortem for ${ticketId} (${domainHint}). Inspect .state/pipeline/${ticketId}/ artifacts and live main, audit sibling surfaces/tiers for latent defects, and propose Tier 1-2 structural/automated gates before Tier 4 lessons."`;

  return {
    required: true,
    isBug: true,
    matchedSignals,
    reason,
    hook,
  };
}

/**
 * @purpose Advances a ticket's Research Funnel stage manifest, enforcing Fresh-Eyes Isolation, Proof-Publishing Gate, and Stage 6 / MERGED bug-fix Post-Mortem trigger.
 * @primitive PipelineManifest
 * @invariant Writer != Reviewer != Verifier; Stage 6 / MERGED bug tickets automatically stamp `postMortemRequired: true` and `postMortemHook`.
 */
export function advancePipelineStage({
  stateDir,
  ticketId,
  domainId = null,
  stageId,
  status = 'COMPLETED',
  summary = '',
  title = null,
  isBug = false,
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
  if (title && typeof title === 'string' && title.trim()) {
    manifest.title = title.trim();
  }
  if (isBug) {
    manifest.isBug = true;
  }

  // 1. Fresh-Eyes Isolation check: mandatory non-empty agentId + 3-way Writer != Reviewer != Verifier
  const FRESH_EYES_STAGES = new Set([
    'STAGE_3_IMPLEMENTATION',
    'STAGE_4_REVIEW',
    'STAGE_5_VERIFICATION',
  ]);
  const normalizeAgent = (val) => (typeof val === 'string' ? val.trim() : '');
  const normalizedAgentId = normalizeAgent(agentId);
  if (FRESH_EYES_STAGES.has(stageId) && !normalizedAgentId) {
    throw new Error(
      `Fresh-eyes violation: ${stageId} requires a non-empty agentId (--agent / --writer / --reviewer / --verifier)`
    );
  }
  const stage3Agent = normalizeAgent(manifest.stages?.STAGE_3_IMPLEMENTATION?.agentId);
  const stage4Agent = normalizeAgent(manifest.stages?.STAGE_4_REVIEW?.agentId);
  const stage5Agent = normalizeAgent(manifest.stages?.STAGE_5_VERIFICATION?.agentId);

  if (stageId === 'STAGE_3_IMPLEMENTATION') {
    if (normalizedAgentId && stage4Agent && normalizedAgentId === stage4Agent) {
      throw new Error(
        'Fresh-eyes violation: Implementer agentId (STAGE_3_IMPLEMENTATION) cannot match Reviewer agentId (STAGE_4_REVIEW)'
      );
    }
    if (normalizedAgentId && stage5Agent && normalizedAgentId === stage5Agent) {
      throw new Error(
        'Fresh-eyes violation: Implementer agentId (STAGE_3_IMPLEMENTATION) cannot match Verifier agentId (STAGE_5_VERIFICATION)'
      );
    }
  }
  if (stageId === 'STAGE_4_REVIEW' || stageId === 'STAGE_5_VERIFICATION') {
    if (normalizedAgentId && stage3Agent && normalizedAgentId === stage3Agent) {
      throw new Error(
        'Fresh-eyes violation: Reviewer/Verifier agentId cannot match Stage 3 Implementer agentId'
      );
    }
  }
  if (stageId === 'STAGE_5_VERIFICATION') {
    if (normalizedAgentId && stage4Agent && normalizedAgentId === stage4Agent) {
      throw new Error(
        'Fresh-eyes violation: Verifier agentId (STAGE_5_VERIFICATION) cannot match Reviewer agentId (STAGE_4_REVIEW)'
      );
    }
  }
  if (stageId === 'STAGE_4_REVIEW') {
    if (normalizedAgentId && stage5Agent && normalizedAgentId === stage5Agent) {
      throw new Error(
        'Fresh-eyes violation: Reviewer agentId (STAGE_4_REVIEW) cannot match Verifier agentId (STAGE_5_VERIFICATION)'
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
    agentId: normalizedAgentId || null,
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
    manifest.currentStage = status === 'MERGED' ? 'MERGED' : 'COMPLETED';
    manifest.awaitingExecutiveDecision = false;
    manifest.executiveGate = null;
    manifest.nextStage = null;
  } else if (status === 'MERGED') {
    manifest.currentStage = 'MERGED';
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

  // 6. Proof-Publishing Gate check on Stage 5 completion or Stage 6 entry
  if (
    (stageId === 'STAGE_5_VERIFICATION' && status === 'COMPLETED') ||
    manifest.currentStage === 'STAGE_6_RELEASE'
  ) {
    const gateCheck = checkProofPublishingGate(stateDir, ticketId, manifest);
    if (gateCheck.required && gateCheck.warning) {
      manifest.proofGateWarning = gateCheck.warning;
      console.warn(gateCheck.warning);
    } else if (Object.hasOwn(manifest, 'proofGateWarning')) {
      delete manifest.proofGateWarning;
    }
  }

  // 7. Automatic Stage 6 / MERGED Post-Mortem trigger for bug-fix tickets
  const reachedReleaseOrMerged =
    stageId === 'STAGE_6_RELEASE' ||
    status === 'MERGED' ||
    manifest.currentStage === 'STAGE_6_RELEASE' ||
    manifest.currentStage === 'MERGED';
  if (reachedReleaseOrMerged) {
    const pm = evaluatePostMortemTrigger({
      stateDir,
      ticketId,
      manifest,
      isBug,
      title,
      summary,
    });
    if (pm.required) {
      manifest.isBug = true;
      manifest.postMortemRequired = true;
      manifest.postMortemReason = pm.reason;
      manifest.postMortemHook = pm.hook;
    } else if (!manifest.postMortemRequired) {
      manifest.postMortemRequired = false;
      manifest.postMortemReason = null;
      manifest.postMortemHook = null;
    }
  }

  writeFileAtomically(
    path.join(ticketDir, 'manifest.json'),
    JSON.stringify(manifest, null, 2)
  );

  return manifest;
}

/**
 * @purpose Records an executive gate decision for a ticket, appends to executive-decisions.md, and advances the pipeline stage.
 */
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
    const pm = evaluatePostMortemTrigger({
      stateDir,
      ticketId,
      manifest,
      summary: decisionSummary,
    });
    if (pm.required) {
      manifest.isBug = true;
      manifest.postMortemRequired = true;
      manifest.postMortemReason = pm.reason;
      manifest.postMortemHook = pm.hook;
    }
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

/**
 * @purpose Lists all persisted Research Funnel pipeline manifests under .state/pipeline/.
 */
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
