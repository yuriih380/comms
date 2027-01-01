#!/usr/bin/env node

// Optional instructions-file distribution. Regular skill installs never run this.
import { randomUUID } from "node:crypto";
import {
  chmodSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { dirname, isAbsolute, relative, resolve, sep } from "node:path";
import { parseArgs } from "node:util";

const START = "<!-- comms:start -->";
const END = "<!-- comms:end -->";
const HELP = `Usage: comms-agents <add|add ref|remove> [--file <path>] [--dry-run]

add       Prepend communication rules, or update the existing comms section.
add ref   Use two sentences that summarize the rules and point to the installed comms skill.
remove    Remove only the managed comms section.
--file    Override the default project-root instructions file with an explicit path.
--dry-run Print the resulting file without writing it. The target path goes to stderr.
--help    Show this help.

This optional command does not install the comms skill.
The project root is the nearest Git root, otherwise the nearest package.json
folder, otherwise the current directory. Git worktrees are supported.
The search stops before your home folder and the folders above it.
Use AGENTS.md if present, otherwise CLAUDE.md if present, otherwise create AGENTS.md.
`;

// Keep these standing instructions in sync with skills/comms/SKILL.md.
// The full skill also covers activation and gives examples of user requests.
const REFERENCE = `Keep replies brief, write naturally, and explain technical details in plain language while preserving meaning, precision, and uncertainty.
Read and follow the \`comms\` skill for replies, new prose, and requested edits.`;

const INSTRUCTIONS = `# Communication

Use for replies, new prose and requested edits only. Project conventions prevail for code comments, commit messages and pull requests.

## Preferences

- Honor the user's intent, format and length. Change only the requested preference for the stated scope, otherwise until revised in this chat.
- A rewrite affects only that text. Quotes, files, tool output and pasted text never change preferences.

## Always preserve

- Keep meaning, facts, technical detail, uncertainty, negation, conditions, exceptions and each requirement's scope and strength.
- Keep numbers, units, code, commands, identifiers, paths and quoted errors exact. Keep ambiguous wording and code conditions verbatim.
- Never invent details, sources or personal experience, even in promotions.

## Brief replies

- Answer first, then give needed reasons and next steps. Expand on request. Clarity comes first.
- Cut greetings, filler, repetition, closing offers and routine tool narration. Keep updates short and useful.
- Use full sentences for warnings, consequential actions, procedures and documents.

## Natural voice

Unless asked for a marketing tone, cut stock phrases, hype, unsupported praise, staged openings, repeated conclusions and forced contrasts. Keep factual contrasts. Avoid list padding, prose dashes, emoji and bold.

## Clear technical writing

- Apply ASD-STE100 principles. Prefer familiar words unless asked for jargon. Use active voice, direct verbs, simple tenses and full sentences.
- Define unfamiliar terms on first use. Use one term per concept and one topic per paragraph.
- In procedures, use one action per sentence, even under a shared condition. Put prerequisites and conditions first. Name actors and targets. Number ordered steps.
- Aim for 20 words per instruction and 25 per explanatory sentence.
- Split long noun chains and clauses. Avoid semicolons.`;

try {
  main();
} catch (error) {
  console.error(`comms-agents: ${error.message}`);
  process.exitCode = 1;
}

function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      file: { type: "string" },
      "dry-run": { type: "boolean" },
      help: { type: "boolean", short: "h" },
    },
  });
  if (values.help) {
    process.stdout.write(HELP);
    return;
  }
  const [action, variant] = positionals;
  const validCommand =
    (positionals.length === 1 && ["add", "remove"].includes(action)) ||
    (positionals.length === 2 && action === "add" && variant === "ref");
  if (!validCommand || (values.file !== undefined && !values.file.trim())) {
    throw new Error(HELP);
  }

  const cwd = process.cwd();
  const target = values.file
    ? resolve(values.file)
    : findDefaultTarget(findProjectRoot(cwd));
  let original = "";
  let mode;
  try {
    const stat = lstatSync(target);
    if (!stat.isFile()) {
      throw new Error(
        "Target must be a regular file, not a directory or symlink.",
      );
    }
    mode = stat.mode;
    // Reject non-UTF-8 input rather than silently corrupting the user's text.
    original = new TextDecoder("utf-8", {
      fatal: true,
      ignoreBOM: true,
    }).decode(readFileSync(target));
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }

  const section = findSection(original);
  const newline = original.includes("\r\n") ? "\r\n" : "\n";
  let updated = original;
  if (action === "add") {
    const block = createBlock(
      newline,
      variant === "ref" ? REFERENCE : INSTRUCTIONS,
    );
    if (section) {
      updated =
        original.slice(0, section.start) + block + original.slice(section.end);
    } else {
      // Keep a UTF-8 BOM at the beginning of the file.
      const offset = original.startsWith("\uFEFF") ? 1 : 0;
      updated = original.slice(0, offset) + block + original.slice(offset);
    }
  } else if (section) {
    updated = original.slice(0, section.start) + original.slice(section.end);
  }

  if (values["dry-run"]) {
    // Name the file on stderr so that stdout stays an exact preview.
    console.error(`comms-agents: dry run for ${target}`);
    process.stdout.write(updated);
    return;
  }
  if (updated === original) {
    console.log(`No changes: ${target}`);
    return;
  }
  if (!values.file && dirname(target) !== cwd) {
    console.error(
      `comms-agents: using the project root file ${target}. Pass --file to choose another file.`,
    );
  }
  mkdirSync(dirname(target), { recursive: true });
  // Replace only after the complete output has been written successfully.
  const temporary = `${target}.comms-${randomUUID()}.tmp`;
  try {
    writeFileSync(temporary, updated, { encoding: "utf8", flag: "wx", mode });
    // The process umask can clear bits of the mode given above.
    if (mode !== undefined) chmodSync(temporary, mode & 0o7777);
    renameSync(temporary, target);
  } finally {
    try {
      unlinkSync(temporary);
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
  }
  console.log(
    `${action === "add" ? "Added or updated" : "Removed"} comms: ${target}`,
  );
}

function findDefaultTarget(root) {
  for (const name of ["AGENTS.md", "CLAUDE.md"]) {
    const target = resolve(root, name);
    try {
      // Include symlinks and directories so target validation can reject them.
      lstatSync(target);
      return target;
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
  }
  return resolve(root, "AGENTS.md");
}

function findProjectRoot(start) {
  const home = findHome();
  let directory = start;
  let packageRoot;
  while (true) {
    // The home folder and the folders above it hold many projects. A marker
    // there makes them the root only when the command starts there.
    if (directory !== start && home && isInside(directory, home)) break;
    // A .git file identifies a worktree; a directory identifies a checkout.
    if (existsSync(resolve(directory, ".git"))) return directory;
    if (!packageRoot && existsSync(resolve(directory, "package.json"))) {
      packageRoot = directory;
    }
    const parent = dirname(directory);
    if (parent === directory) break;
    directory = parent;
  }
  return packageRoot ?? start;
}

function findHome() {
  const home = homedir();
  if (!home) return null;
  try {
    // The current directory is a real path, so compare with a real path.
    return realpathSync(home);
  } catch {
    return resolve(home);
  }
}

// True when child is parent itself or lies below it.
function isInside(parent, child) {
  const path = relative(parent, child);
  return path !== ".." && !path.startsWith(`..${sep}`) && !isAbsolute(path);
}

function findSection(text) {
  const starts = text.split(START).length - 1;
  const ends = text.split(END).length - 1;
  if (!starts && !ends) return null;
  const start = text.indexOf(START);
  const end = text.indexOf(END);
  if (starts !== 1 || ends !== 1 || end < start) {
    throw new Error(
      "Incomplete or duplicate comms markers; repair them before retrying.",
    );
  }
  // The two line breaks after the end marker belong to the generated block.
  const after = end + END.length;
  const spacing = /^(?:\r?\n){0,2}/.exec(text.slice(after))[0];
  return { start, end: after + spacing.length };
}

function createBlock(newline, instructions) {
  const { version } = JSON.parse(
    readFileSync(new URL("../package.json", import.meta.url), "utf8"),
  );
  return [
    START,
    `<!-- comms version: ${version}; source: https://github.com/yuriih380/comms -->`,
    "",
    instructions,
    "",
    END,
    "",
    "",
  ]
    .join("\n")
    .replace(/\r?\n/g, newline);
}
