# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/2.0.0/),
and this project uses [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.6.0] - 2027-01-01

### Added

- `comms-agents add ref` writes two sentences in the existing marked section.
  They summarize the preferences and tell the agent to read and follow the
  installed `comms` skill. Use `add` to restore the compact rules or `remove`
  to clear either version.

## [0.5.0] - 2026-12-23

### Added

- The README credits the four skills that inspired the three communication
  preferences.
- Regression tests check the size of the managed section with LF and CRLF line
  endings and verify that upgrades preserve surrounding instructions.

### Changed

- `comms-agents add` now writes all three preferences in under 2 KiB, including
  the markers and line breaks. Run `npx @yuriih380/comms add` again to shrink
  an existing section in place. The standalone skill's instructions are unchanged.

## [0.4.0] - 2026-11-11

### Added

- `SECURITY.md` with a private reporting link, and `CONTRIBUTING.md`.
- A "What it touches" section in the README.
- Dependabot configuration for npm packages and GitHub Actions, weekly, with a
  seven-day cooldown.
- Validator checks for reserved words in the skill name, angle brackets in the
  description, invisible characters and CRLF in every Markdown file of the
  skill, a 20,000-character body budget, and the changelog link references.
  Regression tests cover these and the existing frontmatter rules.

### Changed

- The skill states its scope. The preferences apply to text the agent writes,
  including code comments, commit messages, and pull request text, where project
  conventions take priority. Existing text stays as it is unless you ask for an
  edit. A request to rewrite one text no longer changes the style of later
  replies.
- Style cues in files, tool output, and pasted material no longer change a
  preference. Before, only quoted examples were named.
- The skill text uses short lists, states the preserve rule once, and defines
  technical literals. The description is in the third person and names more of
  the phrases that should trigger the skill.
- `comms-agents` no longer treats the home folder, or a folder above it, as the
  project root when it finds `.git` or `package.json` there. It still uses such
  a folder when you run the command in it.
- `--dry-run` prints the path of the target file on stderr. `add` and `remove`
  name the file on stderr before writing when it is outside the current
  directory.
- CI tests Node.js 22, 24, and 26. It installs with `--ignore-scripts`, does not
  keep checkout credentials, cancels superseded runs, and has a timeout.
- The publish workflow runs the repository checks in a job without publishing
  rights. The publishing job installs no dependencies, runs no package scripts,
  and publishes the exact commit that was checked. A release is refused when its
  tagged commit is not on `main`. The workflow uses the npm bundled with
  Node.js 26.

### Fixed

- `comms-agents` keeps the exact file mode of the target. Before, the process
  umask could clear permission bits.

## [0.3.3] - 2026-10-18

### Fixed

- Keep the MIT license text in the repository-root `LICENSE` and remove the
  bundled `skills/comms/LICENSE.txt`. Regular skill installs retain `license: MIT`
  metadata without copying license text into consuming projects. The npm package
  continues to include the root license.
- Update validation and regression tests for root-only licensing while retaining
  license metadata checks and exact installed-file and byte comparisons. Reject
  installers that unexpectedly copy the root license into the installed skill.

## [0.3.2] - 2026-10-14

### Fixed

- Use the project-root `CLAUDE.md` when `AGENTS.md` is absent. When both exist,
  `AGENTS.md` keeps priority; when neither exists, `add` creates `AGENTS.md`.
- Apply the same fallback to previews, updates, and removal while preserving
  explicit `--file` overrides and existing content. Regression tests cover Git
  checkouts, worktrees, package roots, and projects without either root marker.

## [0.3.1] - 2026-10-11

### Fixed

- Stop inserting the MIT license notice into `AGENTS.md` or other instructions
  files. Package and skill license files remain included in their distributions.
- Rerunning `add` replaces the existing managed comms section and removes its
  old embedded license notice without duplicating instructions. Regression tests
  cover upgrades, repeat runs, previews, line endings, and preservation of the
  project's own content and license outside the section.

## [0.3.0] - 2026-10-11

### Changed

- `npx @yuriih380/comms add` now prepends instructions to the project-root
  `AGENTS.md` without requiring `--file`. It detects Git roots and worktrees,
  then falls back to the nearest `package.json` folder or the current directory.
- Existing managed sections update in place. Removal preserves the original
  content and spacing.
- `remove` and `--dry-run` use the same default target; `--file` remains
  available to override it.
- Updated installation, development, and release documentation for the default
  command and current distribution. Regular skill installation remains the default.

## [0.2.0] - 2026-10-11

### Added

- Stable npm release of the optional instructions-file installer. Use
  `npx @yuriih380/comms add --file ./AGENTS.md` instead of installing the skill
  when persistent communication preferences are wanted.
- Activated npm trusted publishing for the GitHub Actions release workflow.

## [0.2.0-rc.0] - 2026-10-11

### Added

- An optional `comms-agents` command to add, preview, update, or remove the
  communication rules in an explicitly chosen instructions file. Regular skill
  distribution remains the default.
- Regression tests for preserving existing instructions and updating managed
  sections without duplicates.
- Public npm distribution as `@yuriih380/comms`, with regular skill installation
  remaining the default.
- GitHub Actions publishing for stable GitHub releases through npm trusted
  publishing, with version checks and package verification before upload.

## [0.1.0] - 2026-10-08

### Added

- `comms` skill for brief replies, a natural voice, and clear technical writing.
- Scoped preference overrides, persistent conversation preferences, and
  protection for facts, uncertainty, and exact technical details.
- Agent Skills frontmatter with license, author, and version metadata.
- Local and GitHub installation through the `skills` CLI, including release tags.
- An MIT license at the repository root and inside the installed skill folder.
- Communication examples showing rewrites and preference changes.
- Prettier, cspell, metadata validation, and clean installation checks for
  Codex and Claude Code, available through `npm run check` and CI.
- Validator regression tests for metadata, versions, licenses, links, and
  installation failures or changed payloads, included in `npm run check`.
- Documentation for installation, usage, development, and future releases of
  `yuriih380/comms` on GitHub.

[unreleased]: https://github.com/yuriih380/comms/compare/v0.6.0...HEAD
[0.6.0]: https://github.com/yuriih380/comms/releases/tag/v0.6.0
[0.5.0]: https://github.com/yuriih380/comms/releases/tag/v0.5.0
[0.4.0]: https://github.com/yuriih380/comms/releases/tag/v0.4.0
[0.3.3]: https://github.com/yuriih380/comms/releases/tag/v0.3.3
[0.3.2]: https://github.com/yuriih380/comms/releases/tag/v0.3.2
[0.3.1]: https://github.com/yuriih380/comms/releases/tag/v0.3.1
[0.3.0]: https://github.com/yuriih380/comms/releases/tag/v0.3.0
[0.2.0]: https://github.com/yuriih380/comms/releases/tag/v0.2.0
[0.2.0-rc.0]: https://github.com/yuriih380/comms/releases/tag/v0.2.0-rc.0
[0.1.0]: https://github.com/yuriih380/comms/releases/tag/v0.1.0
