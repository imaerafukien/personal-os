import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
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

  // Step 6: Post comments on PR and Issue
  let prCommented = false;
  let issueCommented = false;

  withTempFile(markdown, (tmpMdFile) => {
    const mdPath = tmpMdFile.replace(/\\/g, '/');

    if (prNumber) {
      run(`gh pr comment ${prNumber} --repo ${repoSlug} --body-file "${mdPath}"`);
      prCommented = true;
    }

    if (issueNumber) {
      run(`gh issue comment ${issueNumber} --repo ${repoSlug} --body-file "${mdPath}"`);
      issueCommented = true;
    }
  });

  return {
    uploadedCount: images.length,
    branch,
    imageUrls,
    markdown,
    prCommented,
    issueCommented,
    dryRun: false,
  };
}
