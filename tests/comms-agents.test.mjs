// cspell:ignore українська
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { tmpdir } from "node:os";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const temporaryRoot = tmpdir();
const cli = join(root, "scripts/comms-agents.mjs");
const BLOCK_BYTE_LIMIT = 2 * 1024;

function fixture(t) {
  mkdirSync(temporaryRoot, { recursive: true });
  const directory = mkdtempSync(join(temporaryRoot, "instructions-test-"));
  t.after(() => {
    assert.equal(dirname(directory), temporaryRoot);
    assert.ok(basename(directory).startsWith("instructions-test-"));
    rmSync(directory, { recursive: true, force: true });
  });
  const target = join(directory, "project with spaces", "AGENTS.md");
  function run(...args) {
    const result = spawnSync(process.execPath, [cli, ...args], {
      cwd: directory,
      encoding: "utf8",
      timeout: 10_000,
    });
    assert.ifError(result.error);
    return result;
  }
  function write(content) {
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, content);
  }
  return { target, run, write, directory };
}

test("writes all three preferences without installing a skill", (t) => {
  const { target, run, directory } = fixture(t);
  const result = run("add", "--file", target);
  assert.equal(result.status, 0, result.stderr);
  const output = readFileSync(target, "utf8");
  assert.match(output, /^## Always preserve$/m);
  assert.match(output, /^## Brief replies$/m);
  assert.match(output, /^## Natural voice$/m);
  assert.match(output, /^## Clear technical writing$/m);
  assert.ok(!output.includes("MIT License"));
  assert.ok(!output.includes("Copyright (c)"));
  assert.ok(!output.includes("Permission is hereby granted"));
  assert.ok(!output.includes("description:"));
  assert.ok(!existsSync(join(directory, ".agents")));
  assert.ok(!existsSync(join(directory, ".claude")));
  // The temporary file used for the atomic write is gone.
  assert.deepEqual(readdirSync(dirname(target)), ["AGENTS.md"]);
});

test("add ref previews and writes just two sentences in the managed section", (t) => {
  const { directory, run } = fixture(t);
  const target = join(directory, "CLAUDE.md");
  const original = "# Project rules\n";
  writeFileSync(target, original);
  const preview = run("add", "ref", "--dry-run");
  assert.equal(preview.status, 0, preview.stderr);
  assert.ok(preview.stderr.includes(`dry run for ${target}`));
  assert.equal(readFileSync(target, "utf8"), original);
  const lines = preview.stdout.split("\n");
  assert.match(lines[1], /^<!-- comms version: .+ -->$/);
  assert.deepEqual(lines, [
    "<!-- comms:start -->",
    lines[1],
    "",
    "Keep replies brief, write naturally, and explain technical details in plain language while preserving meaning, precision, and uncertainty.",
    "Read and follow the `comms` skill for replies, new prose, and requested edits.",
    "",
    "<!-- comms:end -->",
    "",
    "# Project rules",
    "",
  ]);
  assert.equal(run("add", "ref").status, 0);
  assert.equal(readFileSync(target, "utf8"), preview.stdout);
  assert.match(run("add", "ref").stdout, /No changes/);
  assert.deepEqual(readdirSync(directory), ["CLAUDE.md"]);
});

test("add and add ref replace each other in place and share remove", (t) => {
  const { target, run, write } = fixture(t);
  const before = "\uFEFF# Before\r\n\r\n";
  const after = "# After\r\nKeep this.";
  const compact = run("add", "--file", target, "--dry-run");
  assert.equal(compact.status, 0, compact.stderr);
  const original = before + compact.stdout.replaceAll("\n", "\r\n") + after;
  write(original);
  assert.equal(run("add", "ref", "--file", target).status, 0);
  const updated = readFileSync(target, "utf8");
  assert.ok(updated.startsWith(before + "<!-- comms:start -->"));
  assert.ok(updated.endsWith("<!-- comms:end -->\r\n\r\n" + after));
  assert.ok(updated.includes("Read and follow the `comms` skill"));
  assert.ok(!updated.includes("# Communication"));
  assert.ok(!/(?<!\r)\n/.test(updated));
  assert.equal(run("add", "--file", target).status, 0);
  assert.equal(readFileSync(target, "utf8"), original);
  assert.equal(run("add", "ref", "--file", target).status, 0);
  assert.equal(readFileSync(target, "utf8"), updated);
  assert.equal(run("remove", "--file", target).status, 0);
  assert.equal(readFileSync(target, "utf8"), before + after);
});

for (const original of [
  "# Project\n\nKeep these rules.\n",
  "\uFEFF# Project\r\n\r\nKeep café and українська exactly.",
  "# Project without a final newline",
  "# Project\n\n",
  "\uFEFF",
  "",
]) {
  test(`add, repeat, update and remove preserve existing bytes: ${JSON.stringify(original)}`, (t) => {
    const { target, run, write } = fixture(t);
    write(original);
    assert.equal(run("add", "--file", target).status, 0);
    const installed = readFileSync(target);
    // Count the entire addition, including markers and the target's line endings.
    const addedBytes = installed.length - Buffer.byteLength(original);
    assert.ok(addedBytes < BLOCK_BYTE_LIMIT, `comms added ${addedBytes} bytes`);
    const offset = original.startsWith("\uFEFF") ? 1 : 0;
    assert.ok(installed.toString().endsWith(original.slice(offset)));
    assert.ok(installed.toString().indexOf("<!-- comms:start -->") === offset);
    assert.equal(run("add", "--file", target).status, 0);
    assert.deepEqual(readFileSync(target), installed);
    write(
      installed
        .toString()
        .replace("# Communication", "# Old communication rules"),
    );
    assert.equal(run("add", "--file", target).status, 0);
    assert.deepEqual(readFileSync(target), installed);
    if (original.includes("\r\n")) {
      assert.ok(!/(?<!\r)\n/.test(installed.toString()));
      assert.ok(installed.toString().startsWith("\uFEFF"));
    }
    assert.equal(run("remove", "--file", target).status, 0);
    assert.deepEqual(readFileSync(target), Buffer.from(original));
    assert.equal(run("remove", "--file", target).status, 0);
    assert.deepEqual(readFileSync(target), Buffer.from(original));
  });
}

test("shrinks a full skill section in place and removes it cleanly", (t) => {
  const { target, run, write } = fixture(t);
  run("add", "--file", target);
  const block = readFileSync(target, "utf8");
  const skill = readFileSync(join(root, "skills/comms/SKILL.md"), "utf8");
  const body = skill.slice(skill.indexOf("\n---", 4) + 4).trim();
  const oldBlock = [
    "<!-- comms:start -->",
    "<!-- comms version: 0.4.0; source: https://github.com/yuriih380/comms -->",
    "",
    body,
    "",
    "<!-- comms:end -->",
    "",
    "",
  ].join("\n");
  assert.ok(Buffer.byteLength(block) < Buffer.byteLength(oldBlock));
  write("# Before\n\n" + oldBlock + "# After\n");
  assert.equal(run("add", "--file", target).status, 0);
  assert.equal(
    readFileSync(target, "utf8"),
    "# Before\n\n" + block + "# After\n",
  );
  assert.equal(run("remove", "--file", target).status, 0);
  assert.equal(readFileSync(target, "utf8"), "# Before\n\n# After\n");
});

test("previews add and removal without touching the filesystem", (t) => {
  const { target, run, write } = fixture(t);
  const preview = run("add", "--file", target, "--dry-run");
  assert.equal(preview.status, 0, preview.stderr);
  assert.ok(preview.stdout.includes("# Communication"));
  assert.ok(!existsSync(dirname(target)));
  write(preview.stdout + "# My rules\n");
  const original = readFileSync(target);
  const removal = run("remove", "--file", target, "--dry-run");
  assert.equal(removal.status, 0, removal.stderr);
  assert.equal(removal.stdout, "# My rules\n");
  assert.deepEqual(readFileSync(target), original);
  // The preview names its target on stderr and keeps stdout an exact preview.
  for (const result of [preview, removal]) {
    assert.ok(result.stderr.includes(`dry run for ${target}`), result.stderr);
    assert.ok(!result.stdout.includes(target));
  }
});

test("removing from a missing file does not create it", (t) => {
  const { target, run } = fixture(t);
  assert.equal(run("remove", "--file", target).status, 0);
  assert.ok(!existsSync(dirname(target)));
});

test("rejects ambiguous sections and invalid UTF-8 without changing bytes", (t) => {
  const { target, run, write } = fixture(t);
  for (const original of [
    Buffer.from("# Rules\n<!-- comms:start -->\nIncomplete"),
    Buffer.from("<!-- comms:end -->\n<!-- comms:start -->"),
    Buffer.from(
      "<!-- comms:start --><!-- comms:end --><!-- comms:start --><!-- comms:end -->",
    ),
    // A marker quoted in a code block still counts, so the command stops.
    Buffer.from("# Rules\n\n```html\n<!-- comms:start -->\n```\n"),
    Buffer.from([0xff, 0xfe, 0x41, 0x00]),
  ]) {
    write(original);
    for (const args of [["add"], ["add", "ref"], ["remove"]]) {
      const result = run(...args, "--file", target);
      assert.equal(result.status, 1, result.stdout);
      assert.deepEqual(readFileSync(target), original);
    }
  }
});

test("requires an explicit action and rejects empty paths and unknown flags", (t) => {
  const { target, run } = fixture(t);
  for (const args of [
    [],
    ["add", "--file", ""],
    ["add", "--file", "   "],
    ["add", "--file", target, "--global"],
    ["add", "extra", "--file", target],
    ["add", "ref", "extra", "--file", target],
    ["remove", "ref", "--file", target],
    ["ref", "--file", target],
    ["update", "--file", target],
  ]) {
    assert.equal(run(...args).status, 1);
  }
  const help = run("--help");
  assert.equal(help.status, 0);
  assert.match(help.stdout, /add ref/);
  assert.ok(!existsSync(target));
});

for (const gitMarker of ["directory", "file"]) {
  for (const filename of ["AGENTS.md", "CLAUDE.md"]) {
    test(`defaults to ${filename} at the Git root from a nested package (.git ${gitMarker})`, (t) => {
      const { directory } = fixture(t);
      if (gitMarker === "directory") mkdirSync(join(directory, ".git"));
      else
        writeFileSync(join(directory, ".git"), "gitdir: /worktree/metadata\n");
      const nested = join(directory, "packages", "app", "src");
      mkdirSync(nested, { recursive: true });
      writeFileSync(join(dirname(nested), "package.json"), "{}");
      const target = join(directory, filename);
      const original = "# Project\n\nKeep these rules.";
      writeFileSync(target, original);
      const run = (...args) =>
        spawnSync(process.execPath, [cli, ...args], {
          cwd: nested,
          encoding: "utf8",
          timeout: 10_000,
        });
      const preview = run("add", "--dry-run");
      assert.equal(preview.status, 0, preview.stderr);
      assert.ok(preview.stdout.startsWith("<!-- comms:start -->"));
      assert.ok(preview.stdout.endsWith("<!-- comms:end -->\n\n" + original));
      assert.equal(readFileSync(target, "utf8"), original);
      assert.equal(run("add").status, 0);
      assert.equal(readFileSync(target, "utf8"), preview.stdout);
      assert.ok(!existsSync(join(nested, "AGENTS.md")));
      assert.ok(!existsSync(join(dirname(nested), "AGENTS.md")));
      assert.equal(run("add").status, 0);
      assert.equal(readFileSync(target, "utf8"), preview.stdout);
      assert.equal(run("remove").status, 0);
      assert.equal(readFileSync(target, "utf8"), original);
      if (filename === "CLAUDE.md") {
        assert.ok(!existsSync(join(directory, "AGENTS.md")));
      }
      assert.equal(run("add", "--file", "CUSTOM.md").status, 0);
      assert.ok(existsSync(join(nested, "CUSTOM.md")));
      assert.equal(readFileSync(target, "utf8"), original);
    });
  }
}

test("prefers AGENTS.md when both files exist and honors explicit targets", (t) => {
  const { directory, run } = fixture(t);
  const agents = join(directory, "AGENTS.md");
  const claude = join(directory, "CLAUDE.md");
  writeFileSync(agents, "# Agent rules\n");
  writeFileSync(claude, "# Claude rules\n");
  assert.equal(run("add").status, 0);
  assert.ok(readFileSync(agents, "utf8").includes("<!-- comms:start -->"));
  assert.equal(readFileSync(claude, "utf8"), "# Claude rules\n");
  assert.equal(run("remove").status, 0);
  assert.equal(readFileSync(agents, "utf8"), "# Agent rules\n");
  assert.equal(run("add", "--file", "CLAUDE.md").status, 0);
  assert.ok(readFileSync(claude, "utf8").includes("<!-- comms:start -->"));
  assert.equal(readFileSync(agents, "utf8"), "# Agent rules\n");
});

for (const packageRoot of [false, true]) {
  test(`falls back to CLAUDE.md outside Git (package root: ${packageRoot})`, (t) => {
    const { directory, run } = fixture(t);
    const target = join(directory, "CLAUDE.md");
    const original = "\uFEFF# Claude rules\r\nKeep these rules.";
    writeFileSync(target, original);
    let cwd = directory;
    if (packageRoot) {
      writeFileSync(join(directory, "package.json"), "{}");
      cwd = join(directory, "src");
      mkdirSync(cwd);
    }
    const invoke = (...args) =>
      spawnSync(process.execPath, [cli, ...args], {
        cwd,
        encoding: "utf8",
        timeout: 10_000,
      });
    const preview = invoke("add", "--dry-run");
    assert.equal(preview.status, 0, preview.stderr);
    assert.equal(readFileSync(target, "utf8"), original);
    assert.equal(invoke("add").status, 0);
    assert.equal(readFileSync(target, "utf8"), preview.stdout);
    assert.ok(!/(?<!\r)\n/.test(preview.stdout));
    assert.ok(preview.stdout.startsWith("\uFEFF<!-- comms:start -->"));
    writeFileSync(
      target,
      preview.stdout.replace("# Communication", "# Old rules"),
    );
    assert.equal(invoke("add").status, 0);
    assert.equal(readFileSync(target, "utf8"), preview.stdout);
    assert.equal(invoke("remove", "--dry-run").stdout, original);
    assert.equal(readFileSync(target, "utf8"), preview.stdout);
    assert.equal(invoke("remove").status, 0);
    assert.equal(readFileSync(target, "utf8"), original);
    assert.ok(!existsSync(join(directory, "AGENTS.md")));
    assert.ok(!existsSync(join(cwd, "AGENTS.md")));
    assert.equal(run("add", "--file", "AGENTS.md").status, 0);
    assert.ok(existsSync(join(directory, "AGENTS.md")));
    assert.equal(readFileSync(target, "utf8"), original);
  });
}

test("rejects an invalid default target without falling back to another file", (t) => {
  const { directory, run } = fixture(t);
  mkdirSync(join(directory, "AGENTS.md"));
  const claude = join(directory, "CLAUDE.md");
  writeFileSync(claude, "# Claude rules\n");
  const result = run("add");
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Target must be a regular file/);
  assert.equal(readFileSync(claude, "utf8"), "# Claude rules\n");
});

test("uses the nearest package root outside Git, then falls back to the current directory", (t) => {
  const { directory, run } = fixture(t);
  assert.equal(run("remove").status, 0);
  assert.ok(!existsSync(join(directory, "AGENTS.md")));
  assert.equal(run("add").status, 0);
  assert.ok(existsSync(join(directory, "AGENTS.md")));
  writeFileSync(join(directory, "package.json"), "{}");
  const packageRoot = join(directory, "app");
  const nested = join(packageRoot, "src");
  mkdirSync(nested, { recursive: true });
  writeFileSync(join(packageRoot, "package.json"), "{}");
  const result = spawnSync(process.execPath, [cli, "add"], {
    cwd: nested,
    encoding: "utf8",
    timeout: 10_000,
  });
  assert.equal(result.status, 0, result.stderr);
  assert.ok(existsSync(join(packageRoot, "AGENTS.md")));
  assert.ok(!existsSync(join(nested, "AGENTS.md")));
});

test("rejects a symlink target and leaves the linked file unchanged", (t) => {
  const { directory, run } = fixture(t);
  const real = join(directory, "real.md");
  const link = join(directory, "AGENTS.md");
  writeFileSync(real, "# Linked rules\n");
  try {
    symlinkSync(real, link);
  } catch (error) {
    // Windows needs a privilege to create symlinks.
    if (error.code === "EPERM") return t.skip("cannot create symlinks here");
    throw error;
  }
  for (const args of [["add"], ["add", "--file", link], ["remove"]]) {
    const result = run(...args);
    assert.equal(result.status, 1, result.stdout);
    assert.match(result.stderr, /Target must be a regular file/);
  }
  assert.equal(readFileSync(real, "utf8"), "# Linked rules\n");
  assert.ok(!existsSync(join(directory, "CLAUDE.md")));
});

test(
  "keeps the file mode of an existing target",
  { skip: process.platform === "win32" && "Windows has no POSIX file modes" },
  (t) => {
    const { target, run, write } = fixture(t);
    write("# Project\n");
    chmodSync(target, 0o664);
    assert.equal(run("add", "--file", target).status, 0);
    assert.equal(statSync(target).mode & 0o777, 0o664);
    assert.equal(run("remove", "--file", target).status, 0);
    assert.equal(statSync(target).mode & 0o777, 0o664);
  },
);

test("says which file it uses when the default target is outside the current directory", (t) => {
  const { directory } = fixture(t);
  mkdirSync(join(directory, ".git"));
  const nested = join(directory, "packages", "app");
  mkdirSync(nested, { recursive: true });
  const run = (cwd, ...args) =>
    spawnSync(process.execPath, [cli, ...args], {
      cwd,
      encoding: "utf8",
      timeout: 10_000,
    });
  const target = join(directory, "AGENTS.md");
  const outside = run(nested, "add");
  assert.equal(outside.status, 0, outside.stderr);
  assert.ok(outside.stderr.includes(target), outside.stderr);
  assert.match(outside.stderr, /Pass --file to choose another file/);
  assert.ok(existsSync(target));
  // No notice when the file is in the current directory or was named.
  assert.equal(run(directory, "remove").stderr, "");
  assert.equal(run(nested, "add", "--file", "AGENTS.md").stderr, "");
});

test("does not treat the home folder or a folder above it as the project root", (t) => {
  const { directory } = fixture(t);
  // The fixture folder contains the home folder, as a drive root would.
  const home = join(directory, "users", "me");
  const project = join(home, "work", "app");
  const elsewhere = join(directory, "projects", "app");
  for (const folder of [project, elsewhere]) {
    mkdirSync(folder, { recursive: true });
  }
  mkdirSync(join(directory, ".git"));
  mkdirSync(join(home, ".git"));
  const run = (cwd, ...args) =>
    spawnSync(process.execPath, [cli, ...args], {
      cwd,
      encoding: "utf8",
      timeout: 10_000,
      env: { ...process.env, HOME: home, USERPROFILE: home },
    });
  // Below the home folder: its Git marker is ignored.
  assert.equal(run(project, "add").status, 0);
  assert.ok(existsSync(join(project, "AGENTS.md")));
  assert.ok(!existsSync(join(home, "AGENTS.md")));
  // Beside the home folder: the marker in the shared parent is ignored.
  assert.equal(run(elsewhere, "add").status, 0);
  assert.ok(existsSync(join(elsewhere, "AGENTS.md")));
  assert.ok(!existsSync(join(directory, "AGENTS.md")));
  // A package root below the home folder still counts.
  writeFileSync(join(home, "work", "package.json"), "{}");
  assert.equal(run(project, "remove").status, 0);
  assert.equal(run(project, "add").status, 0);
  assert.ok(existsSync(join(home, "work", "AGENTS.md")));
  assert.ok(!existsSync(join(home, "AGENTS.md")));
  // Started in the home folder itself, the command uses it.
  assert.equal(run(home, "add").status, 0);
  assert.ok(existsSync(join(home, "AGENTS.md")));
});

test("updates and removes a legacy prepended section without moving it", (t) => {
  const { target, run, write } = fixture(t);
  run("add", "--file", target);
  const block = readFileSync(target, "utf8");
  const original = "# Existing project rules\n";
  write(
    block.replace(/comms version: [^;]+;/, "comms version: 0.2.0;") + original,
  );
  assert.equal(run("add", "--file", target).status, 0);
  assert.equal(readFileSync(target, "utf8"), block + original);
  assert.equal(run("remove", "--file", target).status, 0);
  assert.equal(readFileSync(target, "utf8"), original);
});

for (const newline of ["\n", "\r\n"]) {
  test(`replaces the old comms section and its MIT notice without duplicates (${JSON.stringify(newline)})`, (t) => {
    const { target, run, write } = fixture(t);
    const license = readFileSync(join(root, "LICENSE"), "utf8")
      .trim()
      .replace(/\r?\n/g, newline);
    const before = `\uFEFF# Project${newline}${newline}`;
    // The project's own license is outside our section and must survive.
    const after = `# Project license${newline}${license}${newline}`;
    const oldBlock = [
      "<!-- comms:start -->",
      "<!-- comms version: 0.3.0; source: https://github.com/yuriih380/comms -->",
      "",
      "# Old communication rules",
      "",
      "<!--",
      license,
      "-->",
      "<!-- comms:end -->",
      "",
      "",
    ].join(newline);
    const original = before + oldBlock + after;
    write(original);
    const preview = run("add", "--file", target, "--dry-run");
    assert.equal(preview.status, 0, preview.stderr);
    assert.equal(readFileSync(target, "utf8"), original);
    assert.equal(run("add", "--file", target).status, 0);
    const updated = readFileSync(target, "utf8");
    assert.equal(updated, preview.stdout);
    assert.ok(updated.startsWith(before));
    assert.ok(updated.endsWith(after));
    const section = updated.slice(before.length, -after.length);
    assert.ok(section.includes("# Communication"));
    assert.ok(!section.includes("Old communication rules"));
    assert.ok(!section.includes("comms version: 0.3.0;"));
    assert.ok(!section.includes(license));
    assert.ok(!section.includes("MIT License"));
    assert.equal(updated.split("<!-- comms:start -->").length - 1, 1);
    assert.equal(updated.split("<!-- comms:end -->").length - 1, 1);
    assert.equal(run("add", "--file", target).status, 0);
    assert.equal(readFileSync(target, "utf8"), updated);
    assert.equal(run("remove", "--file", target).status, 0);
    assert.equal(readFileSync(target, "utf8"), before + after);
  });
}
