/**
 * @purpose Declarative registry, scaffolding, and integrity validator for pinned subagent workers.
 * @primitive AgentRegistry
 * @invariant Every executable worker must be defined in WORKER_REGISTRY or .state/agents.json, declare a pinned model slug, ship valid agents/<id>.md frontmatter without define_subagent, sync to ~/.gemini/config/, sous must not mount file-editing tools, and ask_question/invoke_subagent are restricted to interactive sous (invoke_subagent strictly for Browser Subagent actuation).
 * @sideEffects Reads/writes .state/agents.json, updates .state/models.json worker overrides, writes agents/<id>.md, and invokes syncAssetsToGlobal.
 * @whyNot Creating ephemeral runtime subagents via define_subagent or ad-hoc Model overrides bypasses effort pinning (--effort xhigh) and breaks reproducibility across sessions.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import {
  EFFORT_LADDER,
  MODEL_BASE_EFFORTS,
  DEFAULT_ROLE_POOLS,
  WORKER_REGISTRY,
  loadCustomAgents,
  getMergedWorkerRegistry,
} from '../domain/registry.mjs';
import { detectAvailableModels, loadModelConfig, saveModelConfig } from './model-resolver.mjs';
import { syncAssetsToGlobal } from '../sync/asset-syncer.mjs';
import { readPolicyLock, validatePolicyLock } from './policy-lock.mjs';

const VALID_AGENT_ID_RE = /^[a-z][a-z0-9-]{1,63}$/;
const BANNED_AGENT_TOOLS = Object.freeze([
  'define_subagent',
  'manage_subagents',
  'call_mcp_tool',
  'list_resources',
  'read_resource',
]);
const BANNED_ORCHESTRATOR_TOOLS = Object.freeze(['write_file', 'edit_file', 'notebook_edit']);
const BANNED_HEADLESS_TOOLS = Object.freeze(['ask_question', 'invoke_subagent']);
const DEFAULT_WORKER_TOOLS = Object.freeze([
  'send_message',
  'view_file',
  'read_url_content',
  'search_web',
  'write_file',
  'edit_file',
  'run_command',
  'manage_task',
]);

function writeJsonAtomically(filePath, data) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const suffix = crypto.randomBytes(4).toString('hex');
  const tempPath = `${filePath}.${Date.now()}.${suffix}.tmp`;
  fs.writeFileSync(tempPath, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tempPath, filePath);
}

/**
 * Parses a pinned slug (e.g. 'gemini-4-hydrogen-xhigh') into baseSlug, targetEffort, modelTier, and rolePool.
 *
 * @param {string} pinnedSlug
 * @returns {{ pinnedSlug: string, baseSlug: string, targetEffort: string, modelTier: 'flash'|'pro', rolePool: string }}
 */
export function parsePinnedSlug(pinnedSlug) {
  if (!pinnedSlug || typeof pinnedSlug !== 'string') {
    throw new Error('pinnedSlug must be a non-empty string (e.g. gemini-4-hydrogen-xhigh).');
  }
  const trimmed = pinnedSlug.trim();
  const match = trimmed.match(/^(.*?)-(max|xhigh|high|medium|low)$/);
  if (!match) {
    throw new Error(
      `Invalid pinned slug '${trimmed}'. Must end with an effort level (${EFFORT_LADDER.join('|')}), e.g. gemini-4-hydrogen-xhigh.`
    );
  }
  const baseSlug = match[1];
  const targetEffort = match[2];
  const isFlashBase = baseSlug.includes('hydrogen') || baseSlug.includes('flash');
  const modelTier = isFlashBase ? 'flash' : 'pro';
  const rolePool =
    baseSlug === 'gemini-4-hydrogen'
      ? 'hydrogen'
      : baseSlug === 'gemini-4-neon'
        ? 'neon'
        : isFlashBase
          ? 'flash'
          : 'depth';
  return {
    pinnedSlug: trimmed,
    baseSlug,
    targetEffort,
    modelTier,
    rolePool,
  };
}

/**
 * Saves custom pinned agent definitions to .state/agents.json.
 *
 * @param {string} stateDir
 * @param {Record<string, object>} customAgents
 * @returns {object} Persisted file object
 */
export function saveCustomAgents(stateDir, customAgents) {
  const filePath = path.join(stateDir, 'agents.json');
  const payload = {
    version: 1,
    updatedAt: new Date().toISOString(),
    agents: customAgents,
  };
  writeJsonAtomically(filePath, payload);
  return payload;
}

/**
 * @purpose Renders an Antigravity-compliant agents/<id>.md definition with pinned model comments and explicit MCP/customization scoping.
 * @param {object} params
 * @returns {string}
 */
export function renderAgentMarkdown({
  id,
  role,
  modelTier,
  pinnedSlug,
  targetEffort,
  preloadSkills = [],
  tools = DEFAULT_WORKER_TOOLS,
  inheritCustomizations = false,
  inheritMcp = false,
  mcpServers = [],
  strictPin = true,
  instructions = '',
}) {
  const safeSkills = Array.isArray(preloadSkills) ? preloadSkills.filter(Boolean) : [];
  const skillsBlock =
    safeSkills.length > 0
      ? `preloadSkills:\n${safeSkills.map((s) => `  - ${s}`).join('\n')}`
      : 'preloadSkills: []';
  const safeTools = Array.isArray(tools) && tools.length > 0
    ? tools.filter(
        (t) =>
          !BANNED_AGENT_TOOLS.includes(t) &&
          !(id !== 'sous' && BANNED_HEADLESS_TOOLS.includes(t)) &&
          !(id === 'sous' && BANNED_ORCHESTRATOR_TOOLS.includes(t))
      )
    : [...DEFAULT_WORKER_TOOLS];
  const toolsBlock = safeTools.map((t) => `  - ${t}`).join('\n');
  const safeMcpServers = Array.isArray(mcpServers)
    ? mcpServers
        .map((entry) => (typeof entry === 'string' ? entry.trim() : entry?.name?.trim()))
        .filter(Boolean)
    : [];
  const mcpLines = [`inheritMcp: ${Boolean(inheritMcp)}`];
  if (!inheritMcp || safeMcpServers.length > 0) {
    mcpLines.push(
      safeMcpServers.length > 0
        ? `mcpServers:\n${safeMcpServers.map((name) => `  - name: ${name}`).join('\n')}`
        : 'mcpServers: []'
    );
  }
  const body = instructions && instructions.trim().length > 0
    ? instructions.trim()
    : [
        `You are \`${id}\`, a dedicated pinned worker (${pinnedSlug}).`,
        '',
        '## Responsibilities',
        `- Role: ${role}`,
        `- Execution Policy: strictPin=${Boolean(strictPin)}. Never run unpinned or downgrade effort.`,
        safeSkills.length > 0 ? `- Follow loaded skills: ${safeSkills.join(', ')}.` : '- Ground every claim in observed tool outputs and tests.',
        '- Context & Shell Hygiene: on files > 200 lines use `Select-String`/`rg` + ranged `StartLine`/`EndLine` `read_file`; on Windows PowerShell 5.1 use `;` (not `&&`), `-Encoding utf8`, and `WaitMsBeforeAsync: 10000` for fast commands.',
      ].join('\n');

  return [
    '---',
    `name: ${id}`,
    `description: ${role}`,
    'mainAgent: true',
    'subagent: true',
    skillsBlock,
    `model: ${modelTier}`,
    `# pinnedSlug: ${pinnedSlug}`,
    `# targetEffort: ${targetEffort}`,
    `inheritCustomizations: ${Boolean(inheritCustomizations)}`,
    ...mcpLines,
    'tools:',
    toolsBlock,
    '---',
    '',
    '# Agent System Instructions',
    '',
    body,
    '',
  ].join('\n');
}

/**
 * Defines, persists, generates markdown, pins, and syncs a new named agent.
 *
 * @param {object} params
 * @returns {object}
 */
export function definePinnedAgent({
  id,
  slug,
  role,
  skills = [],
  stageId = null,
  strictPin = true,
  tools = DEFAULT_WORKER_TOOLS,
  inheritCustomizations = false,
  inheritMcp = false,
  mcpServers = [],
  instructions = '',
  repoRoot = process.cwd(),
  stateDir = path.join(repoRoot, '.state'),
  globalConfigDir = path.join(os.homedir(), '.gemini', 'config'),
  allowUnlisted = false,
  dryRun = false,
  execFn,
}) {
  if (!id || !VALID_AGENT_ID_RE.test(id)) {
    throw new Error(
      `Invalid agent id '${id || ''}'. Use lowercase kebab-case matching ^[a-z][a-z0-9-]{1,63}$ (e.g. hydrogen-xhigh-reviewer).`
    );
  }
  if (WORKER_REGISTRY[id]) {
    throw new Error(
      `Agent '${id}' is a built-in worker in WORKER_REGISTRY. Use 'node bin/mise.mjs models pin --worker ${id} --slug <slug>' to adjust its pin instead.`
    );
  }
  if (!role || typeof role !== 'string' || !role.trim()) {
    throw new Error('Agent definition requires a non-empty --role description.');
  }

  const parsed = parsePinnedSlug(slug);
  if (!allowUnlisted) {
    const detected = detectAvailableModels({ execFn });
    const knownBase = Boolean(MODEL_BASE_EFFORTS[parsed.baseSlug]);
    const inDetected = Array.isArray(detected.slugs) && detected.slugs.includes(parsed.pinnedSlug);
    const validKnownEffort = knownBase && MODEL_BASE_EFFORTS[parsed.baseSlug].includes(parsed.targetEffort);
    if (!inDetected && !validKnownEffort) {
      throw new Error(
        `Model slug '${parsed.pinnedSlug}' was not found in agy models or MODEL_BASE_EFFORTS. Pass --allow-unlisted to force.`
      );
    }
  }

  const normalizedSkills = Array.isArray(skills)
    ? skills.map((s) => String(s).trim()).filter(Boolean)
    : [];

  const normalizedMcpServers = Array.isArray(mcpServers)
    ? mcpServers.map((s) => (typeof s === 'string' ? s.trim() : s?.name?.trim())).filter(Boolean)
    : [];

  const definition = {
    id,
    role: role.trim(),
    modelTier: parsed.modelTier,
    modelFamily: parsed.modelTier,
    targetEffort: parsed.targetEffort,
    pinnedSlug: parsed.pinnedSlug,
    rolePool: parsed.rolePool,
    strictPin: Boolean(strictPin),
    stageId: stageId || null,
    isBackground: true,
    preloadSkills: normalizedSkills,
    inheritCustomizations: Boolean(inheritCustomizations),
    inheritMcp: Boolean(inheritMcp),
    mcpServers: normalizedMcpServers,
    custom: true,
    createdAt: new Date().toISOString(),
  };

  const agentRelPath = path.posix.join('agents', `${id}.md`);
  const agentPath = path.join(repoRoot, 'agents', `${id}.md`);
  const markdown = renderAgentMarkdown({
    id,
    role: definition.role,
    modelTier: definition.modelTier,
    pinnedSlug: definition.pinnedSlug,
    targetEffort: definition.targetEffort,
    preloadSkills: normalizedSkills,
    tools,
    inheritCustomizations: definition.inheritCustomizations,
    inheritMcp: definition.inheritMcp,
    mcpServers: definition.mcpServers,
    strictPin: definition.strictPin,
    instructions,
  });

  if (dryRun) {
    return {
      defined: false,
      dryRun: true,
      agent: definition,
      agentPath: agentRelPath,
    };
  }

  const existingCustom = loadCustomAgents(stateDir);
  const nextCustom = { ...existingCustom, [id]: definition };
  saveCustomAgents(stateDir, nextCustom);
  saveModelConfig(stateDir, {
    workers: {
      [id]: {
        family: definition.modelFamily,
        targetEffort: definition.targetEffort,
        pinnedSlug: definition.pinnedSlug,
        rolePool: definition.rolePool,
        strictPin: definition.strictPin,
      },
    },
  });

  fs.mkdirSync(path.dirname(agentPath), { recursive: true });
  fs.writeFileSync(agentPath, markdown, 'utf8');
  const syncResult = syncAssetsToGlobal({ repoRoot, globalConfigDir, dryRun: false });

  return {
    defined: true,
    dryRun: false,
    agent: definition,
    agentPath: agentRelPath,
    synced: syncResult,
  };
}

/**
 * Lists all registered built-in and custom pinned agents with on-disk & sync status.
 *
 * @param {object} [params]
 * @returns {object[]}
 */
export function listPinnedAgents({
  repoRoot = process.cwd(),
  stateDir = path.join(repoRoot, '.state'),
  globalConfigDir = path.join(os.homedir(), '.gemini', 'config'),
} = {}) {
  const registry = getMergedWorkerRegistry(stateDir);
  return Object.entries(registry).map(([id, def]) => {
    const repoFile = path.join(repoRoot, 'agents', `${id}.md`);
    const globalFile = path.join(globalConfigDir, 'agents', `${id}.md`);
    return {
      id,
      source: WORKER_REGISTRY[id] ? 'built-in' : 'custom',
      modelTier: def.modelTier,
      pinnedSlug: def.pinnedSlug,
      targetEffort: def.targetEffort,
      strictPin: Boolean(def.strictPin),
      rolePool: def.rolePool,
      role: def.role,
      hasAgentFile: fs.existsSync(repoFile),
      syncedGlobal: fs.existsSync(globalFile),
    };
  });
}

/**
 * Validates that every agent file and registered worker satisfies pinned-agent invariants.
 *
 * @param {object} [params]
 * @returns {{ valid: boolean, totalWorkers: number, builtInCount: number, customCount: number, errors: string[], warnings: string[] }}
 */
export function validateAgentRegistry({
  repoRoot = process.cwd(),
  stateDir = path.join(repoRoot, '.state'),
  globalConfigDir = null,
} = {}) {
  const registry = getMergedWorkerRegistry(stateDir);
  const errors = [];
  const warnings = [];
  const agentsDir = path.join(repoRoot, 'agents');

  if (fs.existsSync(agentsDir)) {
    for (const file of fs.readdirSync(agentsDir)) {
      if (!file.endsWith('.md')) continue;
      const id = file.slice(0, -3);
      if (!registry[id]) {
        errors.push(`Unregistered agent file 'agents/${file}' has no entry in WORKER_REGISTRY or .state/agents.json.`);
      }
    }
  }

  let builtInCount = 0;
  let customCount = 0;
  const modelsCfg = stateDir ? loadModelConfig(stateDir) : { workers: {} };

  for (const [id, def] of Object.entries(registry)) {
    if (WORKER_REGISTRY[id]) builtInCount += 1;
    else customCount += 1;

    const agentPath = path.join(agentsDir, `${id}.md`);
    if (!fs.existsSync(agentPath)) {
      errors.push(`Registered worker '${id}' is missing agent file 'agents/${id}.md'.`);
      continue;
    }

    const content = fs.readFileSync(agentPath, 'utf8');
    errors.push(...collectAgentMarkdownErrors(id, content));

    const ov = modelsCfg.workers?.[id] || {};
    if (!ov.pinnedSlug && !ov.targetEffort && !ov.modelTier && !ov.family) {
      const mdTier = content.match(/^model:\s*(\S+)/m)?.[1] || null;
      const mdSlug = content.match(/^#\s*pinnedSlug:\s*(\S+)/m)?.[1] || null;
      const mdEffort = content.match(/^#\s*targetEffort:\s*(\S+)/m)?.[1] || null;

      if (def.modelTier && mdTier && def.modelTier !== mdTier) {
        errors.push(
          `Registry/agent mismatch for '${id}': registry modelTier='${def.modelTier}' != agents/${id}.md model='${mdTier}'.`
        );
      }
      if (def.pinnedSlug && mdSlug && def.pinnedSlug !== mdSlug) {
        errors.push(
          `Registry/agent mismatch for '${id}': registry pinnedSlug='${def.pinnedSlug}' != agents/${id}.md pinnedSlug='${mdSlug}'.`
        );
      }
      if (def.targetEffort && mdEffort && def.targetEffort !== mdEffort) {
        errors.push(
          `Registry/agent mismatch for '${id}': registry targetEffort='${def.targetEffort}' != agents/${id}.md targetEffort='${mdEffort}'.`
        );
      }
    }

    if (globalConfigDir && fs.existsSync(globalConfigDir)) {
      const globalPath = path.join(globalConfigDir, 'agents', `${id}.md`);
      if (!fs.existsSync(globalPath)) {
        warnings.push(`Agent '${id}' has not been synced to ${globalPath}. Run 'node bin/mise.mjs sync'.`);
      } else if (fs.readFileSync(globalPath, 'utf8') !== content) {
        warnings.push(`Global agent '${id}' differs from repo copy. Run 'node bin/mise.mjs sync'.`);
      }
    }
  }

  if (readPolicyLock({ repoRoot })) {
    const lockCheck = validatePolicyLock({ repoRoot, stateDir });
    if (!lockCheck.valid) {
      for (const d of lockCheck.diffs) {
        errors.push(
          `[POLICY LOCK] Drift at '${d.path}': locked=${JSON.stringify(d.lockedValue)} current=${JSON.stringify(d.currentValue)}`
        );
      }
    }
  }

  return {
    valid: errors.length === 0,
    totalWorkers: builtInCount + customCount,
    builtInCount,
    customCount,
    errors,
    warnings,
  };
}

/**
 * Validates raw markdown frontmatter for a registered pinned agent.
 *
 * @param {string} id
 * @param {string} content
 * @returns {string[]} Validation errors
 */
export function collectAgentMarkdownErrors(id, content) {
  const errors = [];
  if (!/^mainAgent:\s*true\b/m.test(content)) {
    errors.push(`Agent 'agents/${id}.md' is missing 'mainAgent: true'.`);
  }
  if (!/^subagent:\s*true\b/m.test(content)) {
    errors.push(`Agent 'agents/${id}.md' is missing 'subagent: true'.`);
  }
  if (!/^model:\s*(pro|flash|inherit)\b/m.test(content)) {
    errors.push(`Agent 'agents/${id}.md' has invalid or missing 'model:' tier (must be pro, flash, or inherit).`);
  }
  if (!/^#\s*pinnedSlug:\s*\S+/m.test(content)) {
    errors.push(`Agent 'agents/${id}.md' is missing '# pinnedSlug:' comment header.`);
  }
  if (!/^#\s*targetEffort:\s*(max|xhigh|high|medium|low)\b/m.test(content)) {
    errors.push(`Agent 'agents/${id}.md' is missing '# targetEffort:' comment header.`);
  }
  const declaresTool = (tool) => new RegExp(`^\\s*-\\s*${tool}\\b`, 'm').test(content);
  for (const banned of BANNED_AGENT_TOOLS) {
    if (declaresTool(banned)) {
      errors.push(`Agent 'agents/${id}.md' declares banned tool '${banned}'.`);
    }
  }
  if (id === 'sous') {
    for (const banned of BANNED_ORCHESTRATOR_TOOLS) {
      if (declaresTool(banned)) {
        errors.push(
          `Agent 'agents/sous.md' declares banned orchestrator tool '${banned}' (sous is strictly an orchestrator and cannot mount file-editing tools).`
        );
      }
    }
  } else {
    for (const banned of BANNED_HEADLESS_TOOLS) {
      if (declaresTool(banned)) {
        const restrictionNote =
          banned === 'ask_question'
            ? 'interactive ask_question is restricted to sous'
            : `${banned} is restricted to interactive sous`;
        errors.push(
          `Agent 'agents/${id}.md' declares banned headless worker tool '${banned}' (${restrictionNote}).`
        );
      }
    }
  }
  const fmMatch = content.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (fmMatch) {
    const inlineMcpMatch = fmMatch[1].match(/^mcpServers:[^\S\r\n]*([^\r\n]*)/m);
    if (inlineMcpMatch) {
      const inlineVal = inlineMcpMatch[1].replace(/#.*$/, '').trim();
      if (inlineVal && inlineVal !== '[]') {
        errors.push(
          `Agent 'agents/${id}.md' has invalid inline mcpServers value '${inlineVal}' (must be 'mcpServers: []' or YAML list of '- name: <server>').`
        );
      }
    }
    const mcpBlockMatch = fmMatch[1].match(/^mcpServers:[^\S\r\n]*\r?\n((?:[^\S\r\n]+-[^\r\n]*(?:\r?\n|$))*)/m);
    if (mcpBlockMatch && mcpBlockMatch[1]) {
      const items = mcpBlockMatch[1].split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
      for (const item of items) {
        if (item.startsWith('-') && !/^-\s+name:\s*\S+/.test(item)) {
          errors.push(
            `Agent 'agents/${id}.md' has invalid mcpServers entry '${item}' (must use '- name: <server>' object format for agy CLI).`
          );
        }
      }
    }
  }
  return errors;
}

function parseExplicitDispatchSelection({ workerId, workerDef, modelConfig, slug, model, effort }) {
  const workerOverride = modelConfig.workers?.[workerId] || {};
  const isStrictPin = Boolean(workerOverride.strictPin ?? workerDef.strictPin);
  const lockedPin = workerOverride.pinnedSlug || workerDef.pinnedSlug || null;

  let normalizedEffort = null;
  if (effort !== null && effort !== undefined && String(effort).trim() !== '') {
    normalizedEffort = String(effort).trim().toLowerCase();
    if (!EFFORT_LADDER.includes(normalizedEffort)) {
      throw new Error(
        `Invalid dispatch --effort '${effort}'. Allowed reasoning efforts: ${EFFORT_LADDER.join(', ')}.`
      );
    }
  }

  const parsedSlug = slug ? parsePinnedSlug(slug) : null;
  let parsedModelBase = null;
  let parsedModelEffort = null;
  if (model !== null && model !== undefined && String(model).trim() !== '') {
    const trimmedModel = String(model).trim();
    const suffixMatch = trimmedModel.match(/^(.*?)-(max|xhigh|high|medium|low)$/);
    if (suffixMatch) {
      parsedModelBase = suffixMatch[1];
      parsedModelEffort = suffixMatch[2];
    } else {
      parsedModelBase = trimmedModel;
    }
  }

  if (parsedSlug && parsedModelBase && parsedSlug.baseSlug !== parsedModelBase) {
    throw new Error(
      `Conflicting --slug base '${parsedSlug.baseSlug}' and --model '${parsedModelBase}'. Specify one consistent model choice.`
    );
  }
  if (parsedSlug && normalizedEffort && parsedSlug.targetEffort !== normalizedEffort) {
    throw new Error(
      `Conflicting --slug effort '${parsedSlug.targetEffort}' and --effort '${normalizedEffort}'.`
    );
  }
  if (parsedModelEffort && normalizedEffort && parsedModelEffort !== normalizedEffort) {
    throw new Error(
      `Conflicting --model effort '${parsedModelEffort}' and --effort '${normalizedEffort}'.`
    );
  }

  const explicitBase = parsedSlug?.baseSlug || parsedModelBase || null;
  const explicitEffort = normalizedEffort || parsedSlug?.targetEffort || parsedModelEffort || null;
  const explicitOverrideRequested = Boolean(explicitBase || explicitEffort);

  if (isStrictPin && explicitOverrideRequested && lockedPin) {
    const lockedParsed = parsePinnedSlug(lockedPin);
    const desiredBase = explicitBase || lockedParsed.baseSlug;
    const desiredEffort = explicitEffort || lockedParsed.targetEffort;
    if (desiredBase !== lockedParsed.baseSlug || desiredEffort !== lockedParsed.targetEffort) {
      throw new Error(
        `Worker '${workerId}' has strictPin=true locked to '${lockedPin}'. Refusing override to '${desiredBase}-${desiredEffort}'; pick or define another agent via 'node bin/mise.mjs agents define'.`
      );
    }
  }

  return {
    workerOverride,
    isStrictPin,
    lockedPin,
    explicitBase,
    explicitEffort,
    isExplicitSlug: Boolean(parsedSlug),
    explicitOverrideRequested,
    strictEffortMatch: Boolean(parsedSlug || explicitEffort),
  };
}

function findLatestParentJobForResume(stateDir, conversationId, fallbackPrev = null) {
  if (!stateDir || !conversationId) return fallbackPrev;
  const jobsDir = path.join(stateDir, 'jobs');
  if (!fs.existsSync(jobsDir)) return fallbackPrev;

  let best = fallbackPrev;
  let bestTime = best ? new Date(best.completedAt || best.startedAt || 0).getTime() : -1;
  let bestCumTokens = best?.cumulativeTokens?.total_tokens ?? best?.tokens?.total_tokens ?? 0;

  try {
    for (const file of fs.readdirSync(jobsDir)) {
      if (!file.endsWith('.json')) continue;
      try {
        const parsed = JSON.parse(fs.readFileSync(path.join(jobsDir, file), 'utf8'));
        if (parsed.conversationId !== conversationId) continue;
        const cum = parsed.cumulativeTokens?.total_tokens ?? parsed.tokens?.total_tokens ?? 0;
        if (parsed.status !== 'COMPLETED' && !(parsed.status === 'FAILED' && cum > 0)) continue;
        const ts = new Date(parsed.completedAt || parsed.startedAt || 0).getTime();
        const bestIsZeroFailed = best && best.status !== 'COMPLETED' && bestCumTokens === 0;
        if (!best || bestIsZeroFailed || ts > bestTime || (ts === bestTime && cum > bestCumTokens)) {
          best = parsed;
          bestTime = ts;
          bestCumTokens = cum;
        }
      } catch {
        // ignore malformed job JSON
      }
    }
  } catch {
    // ignore directory read error
  }
  return best;
}

/**
 * Resolves intentional model, reasoning effort, strict-pin enforcement, and warm session resumption for worker dispatch.
 *
 * @param {object} params
 * @returns {object} Resolved dispatch plan
 */
export function resolveDispatchPlan({
  workerId,
  workerDef,
  modelConfig = {},
  stateDir = null,
  intent = '',
  requireIntent = false,
  slug = null,
  model = null,
  effort = null,
  resume = null,
  forceResume = false,
  nowMs = Date.now(),
} = {}) {
  const trimmedIntent = typeof intent === 'string' ? intent.trim() : '';
  if (requireIntent && !trimmedIntent) {
    throw new Error(
      'Explicit dispatch --intent rationale is required (e.g. --intent "High-reasoning architecture review on pro/high"). Always state why the chosen model & thinking effort fit the work.'
    );
  }

  const sel = parseExplicitDispatchSelection({ workerId, workerDef, modelConfig, slug, model, effort });
  const targetEffort = sel.explicitEffort || sel.workerOverride.targetEffort || workerDef.targetEffort || 'medium';
  const effectivePool = sel.workerOverride.rolePool || workerDef.rolePool || 'flash';
  const poolBases = modelConfig.rolePools?.[effectivePool] || DEFAULT_ROLE_POOLS[effectivePool] || ['gemini-4-neon'];

  if (sel.explicitBase && Array.isArray(MODEL_BASE_EFFORTS[sel.explicitBase])) {
    const supported = MODEL_BASE_EFFORTS[sel.explicitBase];
    if (supported.length === 0) {
      if (sel.explicitEffort) {
        throw new Error(
          `Model '${sel.explicitBase}' does not support effort '${sel.explicitEffort}' (--effort is unsupported for this model).`
        );
      }
    } else if (!supported.includes(targetEffort)) {
      throw new Error(
        `Model '${sel.explicitBase}' does not support effort '${targetEffort}'. Supported efforts: ${supported.join(', ')}.`
      );
    }
  }

  const candidateSlugs = [];
  const seenSlugs = new Set();
  const pushCandidate = (baseSlug, desiredEffort, strictMatch) => {
    const supported = MODEL_BASE_EFFORTS[baseSlug];
    if (Array.isArray(supported) && supported.length === 0) {
      if (strictMatch && desiredEffort) return;
      const candSlug = baseSlug;
      if (!seenSlugs.has(candSlug)) {
        seenSlugs.add(candSlug);
        candidateSlugs.push({ baseSlug, effort: null, slug: candSlug });
      }
      return;
    }
    if (Array.isArray(supported) && supported.length > 0 && !supported.includes(desiredEffort)) {
      if (strictMatch) return;
      const fallbackEffort = supported[0];
      const candSlug = `${baseSlug}-${fallbackEffort}`;
      if (!seenSlugs.has(candSlug)) {
        seenSlugs.add(candSlug);
        candidateSlugs.push({ baseSlug, effort: fallbackEffort, slug: candSlug });
      }
      return;
    }
    const candSlug = desiredEffort ? `${baseSlug}-${desiredEffort}` : baseSlug;
    if (!seenSlugs.has(candSlug)) {
      seenSlugs.add(candSlug);
      candidateSlugs.push({ baseSlug, effort: desiredEffort || null, slug: candSlug });
    }
  };

  if (sel.explicitBase) {
    const explicitSupported = MODEL_BASE_EFFORTS[sel.explicitBase];
    const desired =
      Array.isArray(explicitSupported) && explicitSupported.length === 0 ? null : targetEffort;
    pushCandidate(sel.explicitBase, desired, sel.strictEffortMatch);
  } else {
    const explicitPinned = sel.workerOverride.pinnedSlug || (sel.isStrictPin ? workerDef.pinnedSlug : null);
    if (explicitPinned) {
      const pinParsed = parsePinnedSlug(explicitPinned);
      const pinSupported = MODEL_BASE_EFFORTS[pinParsed.baseSlug];
      if (Array.isArray(pinSupported) && pinSupported.length === 0) {
        pushCandidate(pinParsed.baseSlug, null, false);
      } else {
        pushCandidate(pinParsed.baseSlug, sel.explicitEffort || pinParsed.targetEffort, sel.strictEffortMatch);
      }
    }
  }

  // Never silently append fallback models when --slug was explicitly pinned by caller
  if (!sel.isStrictPin && !sel.isExplicitSlug) {
    for (const base of poolBases) {
      const poolEffort =
        (!sel.explicitEffort && workerDef?.modelEfforts && workerDef.modelEfforts[base]) ||
        targetEffort;
      pushCandidate(base, poolEffort, sel.strictEffortMatch);
    }
  }

  if (candidateSlugs.length === 0 && !sel.explicitOverrideRequested && workerDef.pinnedSlug) {
    const fallbackParsed = parsePinnedSlug(workerDef.pinnedSlug);
    pushCandidate(fallbackParsed.baseSlug, fallbackParsed.targetEffort, false);
  }

  if (candidateSlugs.length === 0) {
    throw new Error(
      `No configured model candidate supports worker '${workerId}' with effort '${targetEffort}'. Specify --slug <model-effort> or choose a compatible worker.`
    );
  }

  let resumedFrom = null;
  let resumedConversationId = null;
  let parentJob = null;
  let staleResumeWarning = null;
  if (resume !== null && resume !== undefined && String(resume).trim() !== '') {
    const trimmedResume = String(resume).trim();
    const resumeJobPath = stateDir ? path.join(stateDir, 'jobs', `${trimmedResume}.json`) : null;
    if (resumeJobPath && fs.existsSync(resumeJobPath)) {
      const prev = JSON.parse(fs.readFileSync(resumeJobPath, 'utf8'));
      if (prev.workerId && prev.workerId !== workerId) {
        throw new Error(
          `Cannot resume job '${trimmedResume}' (owned by worker '${prev.workerId}') using worker '${workerId}'. Keep worker identity consistent on resume.`
        );
      }
      if (!prev.conversationId) {
        throw new Error(`Cannot resume job '${trimmedResume}': manifest has no recorded conversationId.`);
      }
      resumedFrom = trimmedResume;
      resumedConversationId = prev.conversationId;
      parentJob = findLatestParentJobForResume(stateDir, prev.conversationId, prev);
    } else if (trimmedResume.startsWith('job-')) {
      throw new Error(`Cannot resume job '${trimmedResume}': manifest not found at ${resumeJobPath}.`);
    } else {
      resumedFrom = trimmedResume;
      resumedConversationId = trimmedResume;
      parentJob = findLatestParentJobForResume(stateDir, trimmedResume, null);
    }

    if (parentJob) {
      const parentEndIso = parentJob.completedAt || parentJob.startedAt;
      const parentEndMs = parentEndIso ? new Date(parentEndIso).getTime() : NaN;
      const idleMinutes = Number.isFinite(parentEndMs) ? Math.max(0, (nowMs - parentEndMs) / 60000) : 0;
      const prevContextTokens =
        typeof parentJob.lastContextTokens === 'number' && parentJob.lastContextTokens > 0
          ? parentJob.lastContextTokens
          : Math.max(
              parentJob.cumulativeTokens?.input_tokens ?? parentJob.tokens?.input_tokens ?? 0,
              parentJob.cumulativeTokens?.total_tokens ?? parentJob.tokens?.total_tokens ?? 0
            );

      if (idleMinutes > 30 && prevContextTokens > 100_000) {
        const msg =
          `Stale resume guard: conversation '${resumedConversationId}' has been idle ${Math.round(idleMinutes)}m (> 30m) ` +
          `with ~${Math.round(prevContextTokens / 1000)}K prior context tokens (> 100K). KV cache is likely evicted; ` +
          `start a fresh worker with a compact handoff summary or pass --force-resume to override.`;
        if (!forceResume) {
          throw new Error(msg);
        }
        staleResumeWarning = msg;
      }
    }
  }

  return {
    intent: trimmedIntent,
    selectionMode: sel.explicitOverrideRequested ? 'explicit' : 'registry-default',
    requestedBase: candidateSlugs[0].baseSlug,
    requestedEffort: candidateSlugs[0].effort,
    requestedSlug: candidateSlugs[0].slug,
    candidateSlugs,
    resumedFrom,
    resumedConversationId,
    parentJob,
    staleResumeWarning,
  };
}
