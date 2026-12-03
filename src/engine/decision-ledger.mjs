/**
 * @purpose Immutable SHA-256-sealed operator decision producer-consumer ledger (AGE-12 Layer B).
 *          Captures structured PostToolUse ask_question responses from transcript_full.jsonl / steps/<stepIdx>/output.txt,
 *          verifies decision integrity before worker dispatch or policy approval, and formats
 *          [OPERATOR_DECISION_CONTRACT] prompt injections.
 * @primitive DecisionRecord, OperatorDecisionContract
 * @invariant Every decision record is sealed with a canonical SHA-256 digest over its immutable payload;
 *            tampered or missing decision IDs must fail verification loudly. Empty ask_question_hook captures never seal.
 * @sideEffects Writes .state/decisions/dec-<ts>-<6hex>.json and .state/decisions-ledger.json; reads transcript_full.jsonl, steps/<stepIdx>/output.txt, and pipeline manifests.
 * @whyNot Storing operator decisions as freeform prose allowed orchestrators to drop excluded constraints or silently bundle unapproved scope.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { inferDomainFromPath } from '../domain/registry.mjs';

const SAFE_DECISION_ID_RE = /^dec-[a-zA-Z0-9_-]+$/;

/**
 * @purpose Atomically writes JSON content via temp file + rename to prevent torn state reads.
 * @sideEffects Writes temporary file and renames to target filePath.
 */
function writeJsonAtomically(filePath, data) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const suffix = crypto.randomBytes(4).toString('hex');
  const tempPath = `${filePath}.${Date.now()}.${suffix}.tmp`;
  fs.writeFileSync(tempPath, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tempPath, filePath);
}

/**
 * @purpose Recursively sorts object keys for deterministic canonical JSON serialization.
 */
function canonicalizeValue(value) {
  if (Array.isArray(value)) {
    return value.map(canonicalizeValue);
  }
  if (value && typeof value === 'object') {
    const sorted = {};
    for (const key of Object.keys(value).sort()) {
      sorted[key] = canonicalizeValue(value[key]);
    }
    return sorted;
  }
  return value;
}

/**
 * @purpose Computes the canonical SHA-256 hex digest of an unsigned decision record payload.
 * @invariant Excludes the `sha256` field so verification is symmetric with creation.
 */
export function computeDecisionSha256(record) {
  if (!record || typeof record !== 'object') {
    throw new Error('computeDecisionSha256 requires a decision record object.');
  }
  const { sha256: _ignored, ...unsigned } = record;
  const canonicalJson = JSON.stringify(canonicalizeValue(unsigned));
  return crypto.createHash('sha256').update(canonicalJson, 'utf8').digest('hex');
}

/**
 * @purpose Synchronously pauses execution for brief file-flush retry loops without spinning CPU.
 */
function sleepSync(ms) {
  if (!ms || ms <= 0) return;
  try {
    const buf = new SharedArrayBuffer(4);
    const view = new Int32Array(buf);
    Atomics.wait(view, 0, 0, ms);
  } catch {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      // Fallback busy wait only if SharedArrayBuffer is unavailable
    }
  }
}

/**
 * @purpose Extracts numbered `A1:`, `A2:`, ... answer strings from Antigravity ask_question step content.
 * @invariant Preserves multi-line answer text and ignores leading metadata lines (`Created At:`, `Completed At:`).
 */
export function parseAskQuestionAnswers(content) {
  const answers = new Map();
  if (typeof content !== 'string' || !content.trim()) return answers;

  const lines = content.split(/\r?\n/);
  let currentIndex = null;
  let buffer = [];

  const flush = () => {
    if (currentIndex !== null) {
      answers.set(currentIndex, buffer.join('\n').trim());
    }
    currentIndex = null;
    buffer = [];
  };

  for (const line of lines) {
    const match = line.match(/^A(\d+):\s*(.*)$/);
    if (match) {
      flush();
      currentIndex = Number(match[1]);
      buffer.push(match[2]);
    } else if (currentIndex !== null) {
      buffer.push(line);
    }
  }
  flush();
  return answers;
}

/**
 * @purpose Reads ask_question `A1:`..`An:` content from step `output.txt` and transcript JSONL files with flush retries.
 * @sideEffects Reads `<brainDir>/steps/<stepIdx>/output.txt`, `transcriptPath`, and sibling `transcript.jsonl` from disk.
 */
function readTranscriptStepContent(
  transcriptPath,
  stepIdx,
  { retryCount = 20, retryDelayMs = 100, conversationId = null } = {}
) {
  const hasTranscriptPath = typeof transcriptPath === 'string' && transcriptPath.trim().length > 0;
  const transcriptPaths = [];
  if (hasTranscriptPath) {
    const normalizedTranscriptPath = transcriptPath.trim();
    transcriptPaths.push(normalizedTranscriptPath);
    const siblingTranscriptPath = path.join(path.dirname(normalizedTranscriptPath), 'transcript.jsonl');
    if (path.resolve(siblingTranscriptPath) !== path.resolve(normalizedTranscriptPath)) {
      transcriptPaths.push(siblingTranscriptPath);
    }
  }

  const stepOutputPaths = [];
  if (stepIdx !== null && stepIdx !== undefined && String(stepIdx).trim() !== '') {
    if (hasTranscriptPath) {
      const brainDir = path.dirname(path.dirname(transcriptPath.trim()));
      stepOutputPaths.push(path.join(brainDir, 'steps', String(stepIdx), 'output.txt'));
    } else if (typeof conversationId === 'string' && conversationId.trim().length > 0) {
      stepOutputPaths.push(
        path.join(
          os.homedir(),
          '.gemini',
          'antigravity',
          'brain',
          conversationId.trim(),
          '.system_generated',
          'steps',
          String(stepIdx),
          'output.txt'
        )
      );
    }
  }

  if (transcriptPaths.length === 0 && stepOutputPaths.length === 0) return null;
  const attempts = Math.max(1, Number(retryCount) || 1);

  for (let attempt = 0; attempt < attempts; attempt += 1) {
    for (const stepOutputPath of stepOutputPaths) {
      if (!fs.existsSync(stepOutputPath)) continue;
      try {
        const raw = fs.readFileSync(stepOutputPath, 'utf8');
        if (/^A\d+:/m.test(raw)) {
          return raw;
        }
      } catch {
        // Retry if file is mid-flush
      }
    }

    for (const candidateTranscriptPath of transcriptPaths) {
      if (!fs.existsSync(candidateTranscriptPath)) continue;
      try {
        const raw = fs.readFileSync(candidateTranscriptPath, 'utf8');
        const lines = raw.split(/\r?\n/).filter((l) => l.trim().length > 0);
        for (const line of lines) {
          let entry;
          try {
            entry = JSON.parse(line);
          } catch {
            continue;
          }
          const entryStep = entry?.step_index ?? entry?.stepIdx;
          if (entryStep === stepIdx && typeof entry?.content === 'string') {
            if (/^A\d+:/m.test(entry.content)) {
              return entry.content;
            }
          }
        }
      } catch {
        // Retry if file is mid-flush
      }
    }

    if (attempt + 1 < attempts) {
      sleepSync(retryDelayMs);
    }
  }
  return null;
}

/**
 * @purpose Matches an operator answer string against declared options, handling commas inside options and write-ins.
 * @invariant Every declared option lands in either `selected` or `excluded` (never dropped); unmatched text goes to `writeIn`.
 */
const SKIPPED_ANSWER_RE = /^\s*(?:\(?\s*skipped\s*\)?|\[skipped\]|no answer)\s*$/i;

/**
 * @purpose Normalizes array or JSON-stringified ask_question `questions` payload arguments.
 */
function normalizeQuestionsArg(rawQuestions) {
  if (Array.isArray(rawQuestions)) return rawQuestions;
  if (typeof rawQuestions === 'string' && rawQuestions.trim()) {
    try {
      const parsed = JSON.parse(rawQuestions);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
}

/**
 * @purpose Matches an operator answer string against declared options, handling skipped answers, commas inside options, and write-ins.
 * @invariant Skipped answers yield `skipped: true` and `writeIn: null` (never APPROVED); multi-select answers only split when all delimited segments match declared options.
 */
export function matchQuestionAnswer(answerText, options = [], isMultiSelect = false) {
  const normalizedOptions = Array.isArray(options)
    ? options.map((o) => String(o)).filter((o) => o.length > 0)
    : [];

  if (typeof answerText !== 'string' || !answerText.trim()) {
    return {
      selected: [],
      excluded: [...normalizedOptions],
      writeIn: null,
      skipped: false,
    };
  }

  const trimmed = answerText.trim();

  if (SKIPPED_ANSWER_RE.test(trimmed)) {
    return {
      selected: [],
      excluded: [...normalizedOptions],
      writeIn: null,
      skipped: true,
    };
  }

  // Fast exact match (handles single-select and single-choice multi-select cleanly, even with commas)
  if (normalizedOptions.includes(trimmed)) {
    return {
      selected: [trimmed],
      excluded: normalizedOptions.filter((o) => o !== trimmed),
      writeIn: null,
      skipped: false,
    };
  }

  if (!isMultiSelect || normalizedOptions.length === 0) {
    const cleanedWriteIn = trimmed.replace(/^(?:Other|Write-in):\s*/i, '').trim() || trimmed;
    return {
      selected: [],
      excluded: [...normalizedOptions],
      writeIn: cleanedWriteIn,
      skipped: false,
    };
  }

  // Greedy longest-first left-to-right option matching so commas inside option labels never split an option,
  // while rejecting partial matches like "No, actually do X" so free-text stays a write-in.
  const sortedByLengthDesc = [...normalizedOptions].sort((a, b) => b.length - a.length);
  const selected = [];
  let remaining = trimmed;
  let allMatched = true;

  while (remaining.length > 0) {
    let matchedOpt = null;
    for (const opt of sortedByLengthDesc) {
      if (
        remaining === opt ||
        remaining.startsWith(`${opt},`) ||
        remaining.startsWith(`${opt};`) ||
        remaining.startsWith(`${opt}\n`)
      ) {
        matchedOpt = opt;
        break;
      }
    }

    if (!matchedOpt) {
      allMatched = false;
      break;
    }

    if (!selected.includes(matchedOpt)) {
      selected.push(matchedOpt);
    }
    remaining = remaining.slice(matchedOpt.length);
    if (remaining.startsWith(',') || remaining.startsWith(';') || remaining.startsWith('\n')) {
      remaining = remaining.slice(1);
    }
    remaining = remaining.trim();
  }

  if (allMatched && selected.length > 0) {
    return {
      selected,
      excluded: normalizedOptions.filter((o) => !selected.includes(o)),
      writeIn: null,
      skipped: false,
    };
  }

  if (selected.length > 0 && /^(?:Other|Write-in):\s*/i.test(remaining)) {
    const extractedWriteIn = remaining.replace(/^(?:Other|Write-in):\s*/i, '').trim();
    return {
      selected,
      excluded: normalizedOptions.filter((o) => !selected.includes(o)),
      writeIn: extractedWriteIn || null,
      skipped: false,
    };
  }

  const cleanedWriteIn = trimmed.replace(/^(?:Other|Write-in):\s*/i, '').trim() || trimmed;
  return {
    selected: [],
    excluded: [...normalizedOptions],
    writeIn: cleanedWriteIn,
    skipped: false,
  };
}

/**
 * @purpose Extracts ticketId (AGE-N) from payload fields, user prompt text, or ask_question prompts when not explicitly provided.
 */
function inferTicketIdFromPayload(payload, explicitTicketId = null, rawQuestions = []) {
  if (explicitTicketId) return explicitTicketId;
  if (payload?.ticketId) return payload.ticketId;
  const userText = `${payload?.lastUserInput || ''}`;
  const userMatch = userText.match(/\b(AGE-\d+)\b/i);
  if (userMatch) return userMatch[1].toUpperCase();

  const questionsList =
    Array.isArray(rawQuestions) && rawQuestions.length > 0
      ? rawQuestions
      : normalizeQuestionsArg(payload?.toolCall?.args?.questions);
  const questionsText = questionsList.map((q) => q?.question || '').join('\n');
  const questionMatch = questionsText.match(/\b(AGE-\d+)\b/i);
  return questionMatch ? questionMatch[1].toUpperCase() : null;
}

/**
 * @purpose Appends a decision summary tuple to .state/decisions-ledger.json atomically.
 * @sideEffects Reads and writes <stateDir>/decisions-ledger.json.
 */
function updateDecisionsLedger(stateDir, record) {
  if (!stateDir) return;
  const ledgerPath = path.join(stateDir, 'decisions-ledger.json');
  let ledger = { version: 1, updatedAt: new Date().toISOString(), decisions: [] };
  if (fs.existsSync(ledgerPath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(ledgerPath, 'utf8'));
      if (Array.isArray(parsed?.decisions)) ledger.decisions = parsed.decisions;
    } catch {
      ledger.decisions = [];
    }
  }

  const firstItem = record.items[0] || null;
  const summaryParts = [];
  if (firstItem) {
    if (firstItem.selected.length > 0) summaryParts.push(firstItem.selected.join('; '));
    if (firstItem.writeIn) summaryParts.push(`Write-in: ${firstItem.writeIn}`);
    if (firstItem.skipped) summaryParts.push('(skipped)');
  }

  const tuple = {
    decisionId: record.decisionId,
    conversationId: record.conversationId,
    stepIdx: record.stepIdx,
    ticketId: record.ticketId,
    domainId: record.domainId,
    source: record.source,
    recordedAt: record.recordedAt,
    questionCount: record.items.length,
    summary: summaryParts.join(' | ') || '(no selection)',
    sha256: record.sha256,
  };

  ledger.decisions = [tuple, ...ledger.decisions.filter((d) => d.decisionId !== record.decisionId)];
  if (ledger.decisions.length > 500) {
    ledger.decisions = ledger.decisions.slice(0, 500);
  }
  ledger.updatedAt = new Date().toISOString();
  writeJsonAtomically(ledgerPath, ledger);
}

/**
 * @purpose Parses a PostToolUse ask_question payload + transcript/step output, seals an immutable SHA-256 decision record, and persists it to .state/decisions/ and .state/decisions-ledger.json.
 * @primitive DecisionRecord
 * @invariant Never mutates an existing decision file; seals payload with canonical SHA-256 before writing; throws without sealing if ask_question_hook yields 0 answers and no payload.answers array.
 * @sideEffects Reads transcriptPath, sibling transcript.jsonl, steps/<stepIdx>/output.txt, and pipeline manifest; writes .state/decisions/<id>.json and .state/decisions-ledger.json.
 */
export function captureAskQuestionDecision({
  payload,
  stateDir,
  ticketId = null,
  domainId = null,
  source = 'ask_question_hook',
  nowFn = Date.now,
  retryCount = 20,
  retryDelayMs = 100,
} = {}) {
  if (!payload || typeof payload !== 'object') {
    throw new Error('captureAskQuestionDecision requires a PostToolUse payload object.');
  }
  if (!stateDir || typeof stateDir !== 'string') {
    throw new Error('captureAskQuestionDecision requires stateDir.');
  }

  const rawQuestions = normalizeQuestionsArg(payload?.toolCall?.args?.questions);
  if (rawQuestions.length === 0) {
    throw new Error('ask_question payload is missing toolCall.args.questions array.');
  }

  const stepIdx = typeof payload.stepIdx === 'number' ? payload.stepIdx : null;
  const conversationId = payload.conversationId || null;

  const inlineResultText =
    typeof payload.result === 'string'
      ? payload.result
      : (typeof payload.result?.content === 'string' ? payload.result.content : null);
  const inlineAnswersMap = inlineResultText ? parseAskQuestionAnswers(inlineResultText) : new Map();
  const hasInlineAnswers = inlineAnswersMap.size > 0 || Array.isArray(payload.answers);

  let answersMap = new Map();
  const transcriptContent = readTranscriptStepContent(payload.transcriptPath, stepIdx, {
    retryCount: hasInlineAnswers ? 1 : retryCount,
    retryDelayMs,
    conversationId,
  });

  if (transcriptContent) {
    answersMap = parseAskQuestionAnswers(transcriptContent);
  } else if (inlineAnswersMap.size > 0) {
    answersMap = inlineAnswersMap;
  }

  if (source === 'ask_question_hook' && answersMap.size === 0 && !Array.isArray(payload.answers)) {
    throw new Error(
      `ask_question_hook captured 0 answers for conversation '${conversationId || 'unknown'}' step ${stepIdx ?? 'null'}; aborting without sealing an empty decision record.`
    );
  }

  const items = rawQuestions.map((q, index) => {
    const questionText = String(q?.question || '');
    const isMultiSelect = Boolean(q?.is_multi_select ?? q?.isMultiSelect);
    const options = Array.isArray(q?.options) ? q.options.map((o) => String(o)) : [];
    const rawAnswer = answersMap.has(index + 1)
      ? answersMap.get(index + 1)
      : (Array.isArray(payload.answers) && typeof payload.answers[index] === 'string'
        ? payload.answers[index]
        : null);

    const matched = matchQuestionAnswer(rawAnswer, options, isMultiSelect);
    return {
      question: questionText,
      isMultiSelect,
      options,
      selected: matched.selected,
      excluded: matched.excluded,
      writeIn: matched.writeIn,
      skipped: Boolean(matched.skipped),
    };
  });

  const nowMs = Number(nowFn());
  const tsSec = Math.floor(nowMs / 1000);
  const decisionsDir = path.join(stateDir, 'decisions');
  fs.mkdirSync(decisionsDir, { recursive: true });

  let decisionId = `dec-${tsSec}-${crypto.randomBytes(3).toString('hex')}`;
  let recordPath = path.join(decisionsDir, `${decisionId}.json`);
  while (fs.existsSync(recordPath)) {
    decisionId = `dec-${tsSec}-${crypto.randomBytes(3).toString('hex')}`;
    recordPath = path.join(decisionsDir, `${decisionId}.json`);
  }

  const resolvedTicketId = inferTicketIdFromPayload(payload, ticketId, rawQuestions);
  const candidateWorkspace = payload.cwd || (Array.isArray(payload.workspacePaths) ? payload.workspacePaths[0] : null);
  let resolvedDomainId =
    domainId ||
    payload.domainId ||
    (candidateWorkspace ? inferDomainFromPath(candidateWorkspace, { stateDir, fallback: null }) : null);

  if (!resolvedDomainId && resolvedTicketId) {
    const manifestPath = path.join(stateDir, 'pipeline', resolvedTicketId, 'manifest.json');
    if (fs.existsSync(manifestPath)) {
      try {
        const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
        resolvedDomainId = manifest?.domainId || manifest?.domain || null;
      } catch {
        // Ignore malformed pipeline manifest
      }
    }
  }

  const unsignedRecord = {
    decisionId,
    conversationId,
    stepIdx,
    ticketId: resolvedTicketId,
    domainId: resolvedDomainId,
    source,
    recordedAt: new Date(nowMs).toISOString(),
    items,
  };

  const sha256 = computeDecisionSha256(unsignedRecord);
  const sealedRecord = {
    ...unsignedRecord,
    sha256,
  };

  writeJsonAtomically(recordPath, sealedRecord);
  updateDecisionsLedger(stateDir, sealedRecord);

  return {
    decisionId,
    recordPath,
    record: sealedRecord,
  };
}

/**
 * @purpose Verifies an immutable decision record file's existence, ID consistency, and SHA-256 seal.
 * @invariant Never trusts an unverified or tampered decision record; uses constant-time digest comparison.
 */
export function verifyDecisionRecord({ stateDir, decisionId, record: inlineRecord = null } = {}) {
  if (!inlineRecord && (!decisionId || typeof decisionId !== 'string' || !SAFE_DECISION_ID_RE.test(decisionId))) {
    return {
      valid: false,
      decisionId: decisionId || null,
      record: null,
      expectedSha256: null,
      actualSha256: null,
      error: `Invalid decisionId format '${decisionId || ''}'. Expected 'dec-<ts>-<hex>'.`,
    };
  }

  let parsed = inlineRecord;
  let targetPath = null;
  if (!parsed) {
    if (!stateDir || typeof stateDir !== 'string') {
      return {
        valid: false,
        decisionId,
        record: null,
        expectedSha256: null,
        actualSha256: null,
        error: 'verifyDecisionRecord requires stateDir when verifying by decisionId.',
      };
    }
    targetPath = path.join(stateDir, 'decisions', `${decisionId}.json`);
    if (!fs.existsSync(targetPath)) {
      return {
        valid: false,
        decisionId,
        record: null,
        expectedSha256: null,
        actualSha256: null,
        error: `Decision record '${decisionId}' not found at ${targetPath}.`,
      };
    }
    try {
      parsed = JSON.parse(fs.readFileSync(targetPath, 'utf8'));
    } catch (err) {
      return {
        valid: false,
        decisionId,
        record: null,
        expectedSha256: null,
        actualSha256: null,
        error: `Corrupt JSON in decision record '${decisionId}': ${err.message}`,
      };
    }
  }

  if (!parsed || typeof parsed !== 'object' || typeof parsed.sha256 !== 'string') {
    return {
      valid: false,
      decisionId: decisionId || parsed?.decisionId || null,
      record: null,
      expectedSha256: null,
      actualSha256: null,
      error: `Decision record '${decisionId || ''}' is missing a valid sha256 seal.`,
    };
  }

  if (decisionId && parsed.decisionId !== decisionId) {
    return {
      valid: false,
      decisionId,
      record: null,
      expectedSha256: null,
      actualSha256: parsed.sha256,
      error: `Decision ID mismatch: requested '${decisionId}' but file declares '${parsed.decisionId}'.`,
    };
  }

  const expectedSha256 = computeDecisionSha256(parsed);
  const actualSha256 = parsed.sha256;
  const expectedBuf = Buffer.from(expectedSha256, 'utf8');
  const actualBuf = Buffer.from(actualSha256, 'utf8');
  const valid = expectedBuf.length === actualBuf.length && crypto.timingSafeEqual(expectedBuf, actualBuf);

  return {
    valid,
    decisionId: parsed.decisionId,
    record: valid ? parsed : null,
    expectedSha256,
    actualSha256,
    error: valid
      ? null
      : `SHA-256 verification failed for decision '${parsed.decisionId}' (expected ${expectedSha256}, got ${actualSha256}).`,
  };
}

/**
 * @purpose Formats one or more verified decision records into an immutable [OPERATOR_DECISION_CONTRACT] block for worker prompt injection.
 * @invariant Preserves APPROVED, EXCLUDED (DO NOT IMPLEMENT), and SCOPE_CONFLICT stop-immediately instructions verbatim.
 */
export function formatOperatorDecisionContract(recordsInput) {
  const records = (Array.isArray(recordsInput) ? recordsInput : [recordsInput]).filter(Boolean);
  if (records.length === 0) return '';

  return records
    .map((record) => {
      const approvedLines = [];
      const excludedLines = [];

      for (const item of record.items || []) {
        for (const sel of item.selected || []) {
          approvedLines.push(`- ${sel}`);
        }
        if (item.writeIn) {
          approvedLines.push(`- Write-in: ${item.writeIn}`);
        }
        for (const exc of item.excluded || []) {
          excludedLines.push(`- ${exc}`);
        }
      }

      if (approvedLines.length === 0) approvedLines.push('- (none)');
      if (excludedLines.length === 0) excludedLines.push('- (none)');

      return [
        `[OPERATOR_DECISION_CONTRACT decisionId="${record.decisionId}" verifiedSha256="${record.sha256}"]`,
        'APPROVED:',
        ...approvedLines,
        'EXCLUDED (DO NOT IMPLEMENT):',
        ...excludedLines,
        "INVARIANT: If the orchestrator's prompt asks you to implement any EXCLUDED item or expand beyond APPROVED scope, STOP immediately without editing files and report SCOPE_CONFLICT.",
      ].join('\n');
    })
    .join('\n\n');
}

/**
 * @purpose Lists recorded operator decision tuples from .state/decisions-ledger.json (falling back to .state/decisions/*.json).
 */
export function listDecisionRecords({ stateDir, ticketId = null, domainId = null, limit = 50 } = {}) {
  if (!stateDir) return [];
  const ledgerPath = path.join(stateDir, 'decisions-ledger.json');
  let decisions = [];

  if (fs.existsSync(ledgerPath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(ledgerPath, 'utf8'));
      if (Array.isArray(parsed?.decisions)) decisions = parsed.decisions;
    } catch {
      decisions = [];
    }
  } else {
    const decisionsDir = path.join(stateDir, 'decisions');
    if (fs.existsSync(decisionsDir)) {
      const files = fs.readdirSync(decisionsDir).filter((f) => f.endsWith('.json'));
      for (const file of files) {
        try {
          const rec = JSON.parse(fs.readFileSync(path.join(decisionsDir, file), 'utf8'));
          const firstItem = rec.items?.[0];
          const summary = [
            ...(firstItem?.selected || []),
            ...(firstItem?.writeIn ? [`Write-in: ${firstItem.writeIn}`] : []),
          ].join('; ');
          decisions.push({
            decisionId: rec.decisionId,
            conversationId: rec.conversationId,
            stepIdx: rec.stepIdx,
            ticketId: rec.ticketId || null,
            domainId: rec.domainId || null,
            source: rec.source || 'ask_question_hook',
            recordedAt: rec.recordedAt,
            questionCount: Array.isArray(rec.items) ? rec.items.length : 0,
            summary: summary || '(no selection)',
            sha256: rec.sha256,
          });
        } catch {
          // Skip malformed files in listing
        }
      }
      decisions.sort((a, b) => String(b.recordedAt || '').localeCompare(String(a.recordedAt || '')));
    }
  }

  return decisions
    .filter((d) => (!ticketId || d.ticketId === ticketId) && (!domainId || d.domainId === domainId))
    .slice(0, limit);
}
