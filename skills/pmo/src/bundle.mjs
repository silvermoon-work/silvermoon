import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";

function yamlQuote(value) {
  return JSON.stringify(String(value ?? ""));
}

export function writeBundleManifest(
  dir,
  { title, description, entry, contentType = "text/markdown" },
) {
  mkdirSync(dir, { recursive: true });
  const bundleYaml = [
    `title: ${yamlQuote(title)}`,
    description ? `description: ${yamlQuote(description)}` : null,
    `entry: ${yamlQuote(entry)}`,
    `type: ".bundle-type.yaml"`,
    "",
  ]
    .filter((line) => line !== null)
    .join("\n");

  const bundleTypeYaml = `contentType: ${yamlQuote(contentType)}\n`;

  writeFileSync(join(dir, ".bundle.yaml"), bundleYaml, "utf8");
  writeFileSync(join(dir, ".bundle-type.yaml"), bundleTypeYaml, "utf8");
}

export function scaffoldProjectBundle(ledgerDir, { slug, goal }) {
  mkdirSync(ledgerDir, { recursive: true });
  mkdirSync(join(ledgerDir, "events"), { recursive: true });
  mkdirSync(join(ledgerDir, "snapshots"), { recursive: true });
  mkdirSync(join(ledgerDir, "work-items"), { recursive: true });
  const wikiDir = join(ledgerDir, "wiki");
  mkdirSync(wikiDir, { recursive: true });
  const currentSegment = join(ledgerDir, "events", "current.jsonl");
  if (!existsSync(currentSegment)) {
    writeFileSync(currentSegment, "", "utf8");
  }

  writeBundleManifest(ledgerDir, {
    title: `PMO Project: ${slug}`,
    description: goal,
    entry: "README.md",
  });

  const projectReadme = [
    `# Project: ${slug}`,
    "",
    `> ${goal}`,
    "",
    "## Ledger Layout",
    "",
    "- `events/` — Segmented append-only event log (`000001-000500.jsonl`, ..., `current.jsonl`).",
    "- `snapshots/` — Rebuildable raw-state checkpoints (`000500.json`, ...) aligned to sealed event segments.",
    "- `work-items/` — Individual work-item IPAB artifact bundles (`1/`, `2/`, ...).",
    "- `wiki/` — Shared project wiki IPAB artifact bundle.",
    "",
  ].join("\n");
  writeFileSync(join(ledgerDir, "README.md"), projectReadme, "utf8");

  writeBundleManifest(wikiDir, {
    title: `${slug} Wiki`,
    description: `Reference documentation and shared knowledge for project ${slug}.`,
    entry: "index.md",
  });

  const wikiIndex = [
    `# ${slug} Wiki`,
    "",
    `Project goal: ${goal}`,
    "",
    "Add shared architecture notes, domain glossaries, decisions, and references in this bundle.",
    "",
  ].join("\n");
  writeFileSync(join(wikiDir, "index.md"), wikiIndex, "utf8");
}

export function scaffoldWorkItemBundle(
  ledgerDir,
  { id, title, kind, parentId, description },
) {
  const wiDir = join(ledgerDir, "work-items", id);
  mkdirSync(wiDir, { recursive: true });

  writeBundleManifest(wiDir, {
    title: `${id}: ${title}`,
    description: description || `${kind} work item ${id}`,
    entry: "README.md",
  });

  const readmePath = join(wiDir, "README.md");
  if (!existsSync(readmePath)) {
    const lines = [
      `# ${id}: ${title}`,
      "",
      `- **Kind**: ${kind}`,
      `- **Parent**: ${parentId || "None"}`,
      "",
      description ? description : "See stage deliverables in this bundle.",
      "",
    ];
    writeFileSync(readmePath, lines.join("\n"), "utf8");
  }
  return wiDir;
}

export function scaffoldStageBundle(dir, { workItemId, stageId, stageLabel }) {
  mkdirSync(dir, { recursive: true });
  writeBundleManifest(dir, {
    title: `Work Item ${workItemId} — ${stageLabel} (${stageId})`,
    description: `Stage deliverable bundle for work item ${workItemId} (${stageId}).`,
    entry: "index.md",
  });
  const indexPath = join(dir, "index.md");
  if (!existsSync(indexPath)) {
    writeFileSync(
      indexPath,
      `# Work Item ${workItemId}: ${stageLabel} (${stageId})\n\n`,
      "utf8",
    );
  }
}

export function ensureValidStageBundle(
  dir,
  { workItemId, stageId, stageLabel },
) {
  const entries = readdirSync(dir);
  if (entries.length === 0) {
    throw new Error(`Stage draft directory is empty: ${dir}`);
  }
  const manifestPath = join(dir, ".bundle.yaml");
  const typePath = join(dir, ".bundle-type.yaml");

  if (!existsSync(manifestPath)) {
    let entryFile = "index.md";
    if (!existsSync(join(dir, entryFile))) {
      const mdFiles = entries.filter((f) => f.endsWith(".md"));
      if (mdFiles.length === 1) {
        entryFile = mdFiles[0];
      } else {
        throw new Error(
          `Missing .bundle.yaml and index.md in ${dir}. Create index.md or provide a custom .bundle.yaml.`,
        );
      }
    }
    writeBundleManifest(dir, {
      title: `Work Item ${workItemId} — ${stageLabel} (${stageId})`,
      description: `Stage deliverable bundle for work item ${workItemId} (${stageId}).`,
      entry: entryFile,
    });
  } else {
    if (!existsSync(typePath)) {
      writeFileSync(typePath, 'contentType: "text/markdown"\n', "utf8");
    }
    const raw = readFileSync(manifestPath, "utf8");
    const match = raw.match(/^\s*entry:\s*(.+?)\s*$/m);
    if (!match) {
      throw new Error(
        `Invalid .bundle.yaml in ${dir}: missing required "entry" field.`,
      );
    }
    const entryVal = match[1].replace(/^["']|["']$/g, "");
    if (!existsSync(join(dir, entryVal))) {
      throw new Error(
        `Invalid .bundle.yaml in ${dir}: entry "${entryVal}" does not exist.`,
      );
    }
  }
}
