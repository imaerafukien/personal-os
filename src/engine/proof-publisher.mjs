import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { execSync } from 'node:child_process';

const IMAGE_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif']);

/**
 * Converts a filename like '03-multi-broker-autosplit.png' into 'Multi Broker Autosplit'.
 */
export function toHumanTitle(filename) {
  if (!filename || typeof filename !== 'string') return '';
  const withoutExt = filename.replace(/\.[^/.]+$/, '');
  const withoutLeadingNum = withoutExt.replace(/^\d+[-_.]?/, '');
  const words = withoutLeadingNum.split(/[-_]+/).filter(Boolean);
  if (words.length === 0) return withoutExt;
  return words
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

/**
 * Reads dirPath, returns sorted array of image files (.png, .jpg, .jpeg, .webp, .gif)
 * with { name, fullPath, sizeBytes }.
 */
export function collectProofImages(dirPath) {
  if (!dirPath || typeof dirPath !== 'string') {
    throw new Error('Missing or invalid dirPath');
  }
  if (!fs.existsSync(dirPath)) {
    throw new Error(`Directory does not exist: ${dirPath}`);
  }
  const stat = fs.statSync(dirPath);
  if (!stat.isDirectory()) {
    throw new Error(`Path is not a directory: ${dirPath}`);
  }

  const entries = fs.readdirSync(dirPath);
  const images = [];

  for (const entry of entries) {
    const ext = path.extname(entry).toLowerCase();
    if (IMAGE_EXTENSIONS.has(ext)) {
      const fullPath = path.join(dirPath, entry);
      const fileStat = fs.statSync(fullPath);
      if (fileStat.isFile()) {
        images.push({
          name: entry,
          fullPath,
          sizeBytes: fileStat.size,
        });
      }
    }
  }

  images.sort((a, b) =>
    a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' })
  );

  return images;
}

/**
 * Validates screenshot quality and invariants:
 * 1. No Duplicate Screenshots Invariant (SHA-256 hash collision detection)
 * 2. Minimum Viewport Dimensions Invariant (min 320x480, rejects broken crops)
 * 3. Desktop-First Primary Invariant: Non-mobile-named screenshots must be >= 1024 width
 *    unless allowMobileOnly: true is set or all screenshots are mobile-named.
 */
export function validateProofImages(
  images,
  { requireDesktopPrimary, allowMobileOnly = false } = {}
) {
  if (!Array.isArray(images) || images.length === 0) {
    throw new Error('No images provided for validation');
  }

  const seenHashes = new Map();
  const mobileNameRegex = /mobile|tablet|pwa|phone|portrait|iphone/i;

  for (const img of images) {
    const fullPath = img.fullPath;
    const buffer =
      img.buffer || (fullPath && fs.existsSync(fullPath) ? fs.readFileSync(fullPath) : null);
    if (!buffer) {
      throw new Error(`Image file not found: ${fullPath || img.name}`);
    }

    const hash = crypto.createHash('sha256').update(buffer).digest('hex');
    img.sha256 = hash;

    if (seenHashes.has(hash)) {
      const prevName = seenHashes.get(hash);
      throw new Error(
        `Duplicate screenshot detected: ${prevName} and ${img.name} are byte-for-byte identical (sha256: ${hash}). Each proof screenshot must capture its distinct UI state.`
      );
    }
    seenHashes.set(hash, img.name);

    const ext = path.extname(img.name).toLowerCase();
    if (ext === '.png') {
      if (buffer.length < 24) {
        throw new Error(
          `Image ${img.name} is not a valid PNG (file size ${buffer.length} bytes is less than the 24-byte PNG IHDR header).`
        );
      }
      const width = buffer.readUInt32BE(16);
      const height = buffer.readUInt32BE(20);
      img.width = width;
      img.height = height;

      if (width < 320 || height < 480) {
        throw new Error(
          `Image ${img.name} has invalid viewport dimensions (${width}x${height}). Minimum allowed dimensions are 320x480 (detected broken crop).`
        );
      }

      const isMobileNamed = mobileNameRegex.test(img.name);
      if (!isMobileNamed && !allowMobileOnly && width < 1024) {
        throw new Error(
          `Screenshot ${img.name} captured at cramped viewport (${width}x${height}). Primary feature proof screenshots must be desktop-first (width >= 1024, e.g. 1440x900) unless named with mobile/tablet/pwa/phone/portrait or --mobile-only is specified.`
        );
      }
    }
  }

  if (requireDesktopPrimary) {
    const hasDesktop = images.some((img) => img.width && img.width >= 1024);
    if (!hasDesktop) {
      throw new Error(
        'Primary feature verification requires at least one desktop screenshot with width >= 1024 (e.g. 1440x900). None found.'
      );
    }
  }

  return images;
}

/**
 * Generates clean GitHub-Flavored Markdown for verification proof.
 */
export function formatProofMarkdown({
  ticketId,
  repoSlug,
  branch = 'verification-assets',
  prNumber = null,
  issueNumber = null,
  summary = '',
  images = [],
} = {}) {
  const lines = [];

  lines.push(`## 📸 Live Verification Proof (${ticketId})`);
  lines.push('');

  const crossRefs = [];
  if (prNumber) {
    crossRefs.push(`**Pull Request**: [#${prNumber}](https://github.com/${repoSlug}/pull/${prNumber})`);
  }
  if (issueNumber) {
    crossRefs.push(`**Issue**: [#${issueNumber}](https://github.com/${repoSlug}/issues/${issueNumber})`);
  }
  if (crossRefs.length > 0) {
    lines.push(crossRefs.join(' | '));
    lines.push('');
  }

  if (summary && summary.trim()) {
    lines.push(summary.trim());
    lines.push('');
  }

  lines.push('### Verification Steps');
  lines.push('| # | Verification Step | Direct Image Link |');
  lines.push('|---|---|---|');

  for (let i = 0; i < images.length; i++) {
    const img = images[i];
    const remotePath = img.remotePath || `proofs/${ticketId}/${img.name}`;
    const humanTitle = img.title || toHumanTitle(img.name);
    const directLink = `[🖼️ View ${img.name}](https://github.com/${repoSlug}/blob/${branch}/${remotePath})`;
    lines.push(`| ${i + 1} | ${humanTitle} | ${directLink} |`);
  }
  lines.push('');

  lines.push('### Visual Gallery');
  lines.push('');

  for (let i = 0; i < images.length; i++) {
    const img = images[i];
    const remotePath = img.remotePath || `proofs/${ticketId}/${img.name}`;
    const humanTitle = img.title || toHumanTitle(img.name);
    const blobUrl = `https://github.com/${repoSlug}/blob/${branch}/${remotePath}`;
    const rawUrl = `https://github.com/${repoSlug}/blob/${branch}/${remotePath}?raw=true`;

    lines.push(`### ${i + 1}. ${humanTitle}`);
    lines.push(`[🔗 Open Full-Resolution Screenshot](${blobUrl})`);
    lines.push('');
    lines.push(`<img src="${rawUrl}" alt="${humanTitle}" width="720" />`);
    lines.push('');
  }

  return lines.join('\n');
}

function withTempJson(data, fn) {
  const tmpPath = path.join(
    os.tmpdir(),
    `mise-gh-${Date.now()}-${Math.random().toString(36).slice(2)}.json`
  );
  fs.writeFileSync(tmpPath, JSON.stringify(data), 'utf8');
  try {
    return fn(tmpPath);
  } finally {
    try {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    } catch {
      // ignore temp file cleanup errors
    }
  }
}

function withTempFile(content, fn) {
  const tmpPath = path.join(
    os.tmpdir(),
    `mise-gh-${Date.now()}-${Math.random().toString(36).slice(2)}.md`
  );
  fs.writeFileSync(tmpPath, content, 'utf8');
  try {
    return fn(tmpPath);
  } finally {
    try {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    } catch {
      // ignore temp file cleanup errors
    }
  }
}

/**
 * Posts or updates a verification proof comment on an issue or PR.
 * Upserts by checking existing comments starting with "## 📸 Live Verification Proof (<ticketId>)".
 */
export function postOrUpdateComment({ repoSlug, number, ticketId, markdown, isPr = false, run }) {
  let existingCommentId = null;
  try {
    const stdout = run(`gh api repos/${repoSlug}/issues/${number}/comments`);
    const comments = JSON.parse(stdout);
    if (Array.isArray(comments)) {
      const prefix = `## 📸 Live Verification Proof (${ticketId})`;
      const found = comments.find(
        (c) => c && typeof c.body === 'string' && c.body.trimStart().startsWith(prefix)
      );
      if (found && found.id) {
        existingCommentId = found.id;
      }
    }
  } catch {
    existingCommentId = null;
  }

  if (existingCommentId) {
    const patchPayload = { body: markdown };
    withTempJson(patchPayload, (tmpFile) => {
      const cmd = `gh api repos/${repoSlug}/issues/comments/${existingCommentId} --method PATCH --input "${tmpFile.replace(/\\/g, '/')}"`;
      run(cmd);
    });
    return { commented: true, updated: true, commentId: existingCommentId };
  } else {
    withTempFile(markdown, (tmpMdFile) => {
      const mdPath = tmpMdFile.replace(/\\/g, '/');
      const cmd = isPr
        ? `gh pr comment ${number} --repo ${repoSlug} --body-file "${mdPath}"`
        : `gh issue comment ${number} --repo ${repoSlug} --body-file "${mdPath}"`;
      run(cmd);
    });
    return { commented: true, updated: false, commentId: null };
  }
}

/**
 * @purpose Atomically stamps `proofPublished` metadata into `.state/pipeline/<ticketId>/manifest.json` after `mise publish-proof` succeeds.
 * @primitive ProofGate
 * @invariant Preserves existing manifest fields while writing `{ prNumber, issueNumber, uploadedCount, branch, publishedAt }` and clearing any stale `proofGateWarning`.
 * @sideEffects Reads/writes `<stateDir>/pipeline/<ticketId>/manifest.json`.
 */
export function recordProofPublishedManifest({
  stateDir,
  ticketId,
  prNumber = null,
  issueNumber = null,
  uploadedCount = 0,
  branch = 'verification-assets',
  publishedAt = new Date().toISOString(),
} = {}) {
  if (!stateDir || !ticketId) {
    throw new Error('recordProofPublishedManifest requires stateDir and ticketId');
  }
  const ticketDir = path.join(stateDir, 'pipeline', ticketId);
  const manifestPath = path.join(ticketDir, 'manifest.json');
  let manifest = {
    ticketId,
    domainId: null,
    currentStage: 'STAGE_1_CONTEXT',
    awaitingExecutiveDecision: false,
    executiveGate: null,
    nextStage: null,
    stages: {},
    history: [],
  };
  if (fs.existsSync(manifestPath)) {
    try {
      manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    } catch {
      // fall back to initialized manifest
    }
  }
  manifest.proofPublished = {
    prNumber: prNumber || null,
    issueNumber: issueNumber || null,
    uploadedCount: Number(uploadedCount) || 0,
    branch,
    publishedAt,
  };
  if (Object.hasOwn(manifest, 'proofGateWarning')) {
    delete manifest.proofGateWarning;
  }
  fs.mkdirSync(ticketDir, { recursive: true });
  const suffix = crypto.randomBytes(4).toString('hex');
  const tmpPath = `${manifestPath}.${Date.now()}.${suffix}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(manifest, null, 2), 'utf8');
  fs.renameSync(tmpPath, manifestPath);
  return manifest;
}

/**
 * Uploads local verification screenshots to dedicated orphan Git branch
 * on GitHub using the GitHub Git Data REST API and posts comments on PR and Issue.
 */
export function publishVerificationProof({
  repoSlug,
  ticketId,
  imagesDir,
  prNumber = null,
  issueNumber = null,
  summary = '',
  branch = 'verification-assets',
  dryRun = false,
  execFn = null,
  stateDir = null,
  requireDesktopPrimary,
  allowMobileOnly = false,
} = {}) {
  if (!repoSlug || typeof repoSlug !== 'string' || !repoSlug.includes('/')) {
    throw new Error('Missing or invalid repoSlug (expected "owner/repo")');
  }
  if (!ticketId || typeof ticketId !== 'string') {
    throw new Error('Missing or invalid ticketId');
  }
  if (!imagesDir || typeof imagesDir !== 'string') {
    throw new Error('Missing or invalid imagesDir');
  }

  const images = collectProofImages(imagesDir);
  if (images.length === 0) {
    throw new Error(`No proof images found in imagesDir: ${imagesDir}`);
  }

  validateProofImages(images, { requireDesktopPrimary, allowMobileOnly });

  for (const img of images) {
    img.remotePath = `proofs/${ticketId}/${img.name}`;
  }

  const markdown = formatProofMarkdown({
    ticketId,
    repoSlug,
    branch,
    prNumber,
    issueNumber,
    summary,
    images,
  });

  const imageUrls = images.map(
    (img) => `https://github.com/${repoSlug}/blob/${branch}/${img.remotePath}`
  );

  if (dryRun) {
    return {
      uploadedCount: images.length,
      branch,
      imageUrls,
      markdown,
      prCommented: false,
      issueCommented: false,
      dryRun: true,
    };
  }

  const run =
    execFn ||
    ((cmd) =>
      execSync(cmd, {
        encoding: 'utf8',
        stdio: ['pipe', 'pipe', 'pipe'],
        maxBuffer: 10 * 1024 * 1024,
      }));

  // Step 1: Upload Blobs
  for (const img of images) {
    const fileBuffer = fs.readFileSync(img.fullPath);
    const base64Content = fileBuffer.toString('base64');
    const blobPayload = {
      content: base64Content,
      encoding: 'base64',
    };

    const blobSha = withTempJson(blobPayload, (tmpFile) => {
      const cmd = `gh api repos/${repoSlug}/git/blobs --method POST --input "${tmpFile.replace(/\\/g, '/')}"`;
      const stdout = run(cmd);
      const res = JSON.parse(stdout);
      return res.sha;
    });

    img.blobSha = blobSha;
  }

  // Step 2: Check if branch exists
  let branchRef = null;
  let baseCommitSha = null;
  let baseTreeSha = null;

  try {
    const refRes = JSON.parse(
      run(`gh api repos/${repoSlug}/git/ref/heads/${branch}`)
    );
    branchRef = refRes;
    baseCommitSha = refRes.object ? refRes.object.sha : null;
  } catch {
    // Branch does not exist yet (404)
    branchRef = null;
    baseCommitSha = null;
  }

  if (baseCommitSha) {
    const commitInfo = JSON.parse(
      run(`gh api repos/${repoSlug}/git/commits/${baseCommitSha}`)
    );
    baseTreeSha = commitInfo.tree ? commitInfo.tree.sha : null;
  }

  // Step 3: Create Tree
  const treeEntries = images.map((img) => ({
    path: img.remotePath,
    mode: '100644',
    type: 'blob',
    sha: img.blobSha,
  }));

  const treePayload = baseTreeSha
    ? { base_tree: baseTreeSha, tree: treeEntries }
    : { tree: treeEntries };

  const newTreeSha = withTempJson(treePayload, (tmpFile) => {
    const cmd = `gh api repos/${repoSlug}/git/trees --method POST --input "${tmpFile.replace(/\\/g, '/')}"`;
    const stdout = run(cmd);
    const res = JSON.parse(stdout);
    return res.sha;
  });

  // Step 4: Create Commit
  const commitPayload = {
    message: `Upload visual verification proof for ${ticketId}`,
    tree: newTreeSha,
    parents: baseCommitSha ? [baseCommitSha] : [],
  };

  const newCommitSha = withTempJson(commitPayload, (tmpFile) => {
    const cmd = `gh api repos/${repoSlug}/git/commits --method POST --input "${tmpFile.replace(/\\/g, '/')}"`;
    const stdout = run(cmd);
    const res = JSON.parse(stdout);
    return res.sha;
  });

  // Step 5: Update or Create Ref
  if (branchRef) {
    // Update existing branch ref
    const patchPayload = {
      sha: newCommitSha,
      force: false,
    };
    withTempJson(patchPayload, (tmpFile) => {
      const cmd = `gh api repos/${repoSlug}/git/refs/heads/${branch} --method PATCH --input "${tmpFile.replace(/\\/g, '/')}"`;
      run(cmd);
    });
  } else {
    // Create new branch ref
    const postPayload = {
      ref: `refs/heads/${branch}`,
      sha: newCommitSha,
    };
    withTempJson(postPayload, (tmpFile) => {
      const cmd = `gh api repos/${repoSlug}/git/refs --method POST --input "${tmpFile.replace(/\\/g, '/')}"`;
      run(cmd);
    });
  }

  // Step 6: Post comments on PR and Issue (Upsert support)
  let prCommented = false;
  let issueCommented = false;
  let prCommentUpdated = false;
  let issueCommentUpdated = false;
  let prCommentId = null;
  let issueCommentId = null;

  if (prNumber) {
    const prRes = postOrUpdateComment({
      repoSlug,
      number: prNumber,
      ticketId,
      markdown,
      isPr: true,
      run,
    });
    prCommented = prRes.commented;
    prCommentUpdated = prRes.updated;
    prCommentId = prRes.commentId;
  }

  if (issueNumber) {
    const issueRes = postOrUpdateComment({
      repoSlug,
      number: issueNumber,
      ticketId,
      markdown,
      isPr: false,
      run,
    });
    issueCommented = issueRes.commented;
    issueCommentUpdated = issueRes.updated;
    issueCommentId = issueRes.commentId;
  }

  let proofPublished = null;
  if (stateDir) {
    const publishedAt = new Date().toISOString();
    recordProofPublishedManifest({
      stateDir,
      ticketId,
      prNumber,
      issueNumber,
      uploadedCount: images.length,
      branch,
      publishedAt,
    });
    proofPublished = {
      prNumber: prNumber || null,
      issueNumber: issueNumber || null,
      uploadedCount: images.length,
      branch,
      publishedAt,
    };
  }

  return {
    uploadedCount: images.length,
    branch,
    imageUrls,
    markdown,
    prCommented,
    issueCommented,
    prCommentUpdated,
    issueCommentUpdated,
    prCommentId,
    issueCommentId,
    proofPublished,
    dryRun: false,
  };
}
