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

export function ensureValidBundle(
  dir,
  {
    fallbackTitle,
    fallbackDescription,
    fallbackEntry = "index.md",
    contentType = "text/markdown",
  },
) {
  const entries = readdirSync(dir);
  if (entries.length === 0) {
    throw new Error(`Bundle directory is empty: ${dir}`);
  }
  const manifestPath = join(dir, ".bundle.yaml");
  const typePath = join(dir, ".bundle-type.yaml");

  if (!existsSync(manifestPath)) {
    let entryFile = fallbackEntry;
    if (!existsSync(join(dir, entryFile))) {
      const mdFiles = entries.filter((f) => f.endsWith(".md"));
      if (mdFiles.length === 1) {
        entryFile = mdFiles[0];
      } else {
        throw new Error(
          `Missing .bundle.yaml and ${fallbackEntry} in ${dir}. Create ${fallbackEntry} or provide .bundle.yaml.`,
        );
      }
    }
    writeBundleManifest(dir, {
      title: fallbackTitle,
      description: fallbackDescription,
      entry: entryFile,
      contentType,
    });
  } else {
    if (!existsSync(typePath)) {
      writeFileSync(
        typePath,
        `contentType: ${yamlQuote(contentType)}\n`,
        "utf8",
      );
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

export function scaffoldProjectBundle(ledgerDir, { slug, goal }) {
  mkdirSync(ledgerDir, { recursive: true });
  mkdirSync(join(ledgerDir, "events"), { recursive: true });
  mkdirSync(join(ledgerDir, "snapshots"), { recursive: true });
  mkdirSync(join(ledgerDir, "objects"), { recursive: true });
  mkdirSync(join(ledgerDir, "roles"), { recursive: true });
  mkdirSync(join(ledgerDir, "templates"), { recursive: true });
  mkdirSync(join(ledgerDir, "tasks"), { recursive: true });
  const wikiDir = join(ledgerDir, "wiki");
  mkdirSync(wikiDir, { recursive: true });

  const currentSegment = join(ledgerDir, "events", "current.jsonl");
  if (!existsSync(currentSegment)) {
    writeFileSync(currentSegment, "", "utf8");
  }

  writeBundleManifest(ledgerDir, {
    title: `Silvermoon Project: ${slug}`,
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
    "- `snapshots/` — Rebuildable raw-state checkpoints (`000500.json`, ...).",
    "- `objects/` — Immutable content-addressed object store (`<cid>/...`).",
    "- `roles/` — Latest working views of project roles.",
    "- `templates/` — Latest working views of project task templates.",
    "- `wiki/` — Shared project wiki IPAB artifact bundle.",
    "- `tasks/` — Task working directories (`context/<role>.md` and `<deliverable>/`).",
    "",
  ].join("\n");
  writeFileSync(join(ledgerDir, "README.md"), projectReadme, "utf8");

  writeBundleManifest(wikiDir, {
    title: `${slug} Wiki`,
    description: `Shared knowledge and decisions for project ${slug}.`,
    entry: "index.md",
  });

  const wikiIndex = [
    `# ${slug} Wiki`,
    "",
    `Project goal: ${goal}`,
    "",
    "Record shared architecture notes, domain glossaries, decisions, and references here.",
    "",
  ].join("\n");
  writeFileSync(join(wikiDir, "index.md"), wikiIndex, "utf8");
}

export function scaffoldTaskBundle(
  ledgerDir,
  { id, title, kind, parentId, description },
) {
  const taskDir = join(ledgerDir, "tasks", String(id));
  mkdirSync(taskDir, { recursive: true });
  mkdirSync(join(taskDir, "context"), { recursive: true });

  writeBundleManifest(taskDir, {
    title: `${id}: ${title}`,
    description: description || `${kind} task ${id}`,
    entry: "README.md",
  });

  const readmePath = join(taskDir, "README.md");
  if (!existsSync(readmePath)) {
    const lines = [
      `# ${id}: ${title}`,
      "",
      `- **Kind**: ${kind}`,
      `- **Parent**: ${parentId || "None"}`,
      "",
      description || "See stage deliverables in this task directory.",
      "",
    ];
    writeFileSync(readmePath, lines.join("\n"), "utf8");
  }
  return taskDir;
}

export function scaffoldStageBundle(dir, { taskId, stageId, stageLabel }) {
  mkdirSync(dir, { recursive: true });
  writeBundleManifest(dir, {
    title: `Task ${taskId} — ${stageLabel} (${stageId})`,
    description: `Stage deliverable bundle for task ${taskId} (${stageId}).`,
    entry: "index.md",
  });
  const indexPath = join(dir, "index.md");
  if (!existsSync(indexPath)) {
    writeFileSync(
      indexPath,
      `# Task ${taskId}: ${stageLabel} (${stageId})\n\n`,
      "utf8",
    );
  }
}

export function ensureValidStageBundle(dir, { taskId, stageId, stageLabel }) {
  ensureValidBundle(dir, {
    fallbackTitle: `Task ${taskId} — ${stageLabel} (${stageId})`,
    fallbackDescription: `Stage deliverable bundle for task ${taskId} (${stageId}).`,
    fallbackEntry: "index.md",
  });
}

/**
 * Split optional leading YAML frontmatter (`---\n...\n---`) from Markdown,
 * stripping a leading UTF-8 BOM and normalizing CRLF to LF.
 */
export function splitFrontmatter(markdown) {
  const normalized = String(markdown || "")
    .replace(/^\uFEFF/, "")
    .replace(/\r\n/g, "\n");
  const match = normalized.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  if (!match) {
    return { hasFrontmatter: false, header: null, body: normalized };
  }
  return { hasFrontmatter: true, header: match[1], body: match[2] };
}

/**
 * Parse simple YAML frontmatter (`---\nkey: value\n---`) from Markdown.
 */
export function parseFrontmatter(markdown) {
  const { hasFrontmatter, header, body } = splitFrontmatter(markdown);
  if (!hasFrontmatter) {
    return { meta: {}, body };
  }
  const meta = {};
  const lines = header.split("\n");
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const colonIdx = trimmed.indexOf(":");
    if (colonIdx <= 0) continue;
    const key = trimmed.slice(0, colonIdx).trim();
    let val = trimmed.slice(colonIdx + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    meta[key] = val;
  }
  return { meta, body };
}
