# 0034. The release notes read the release doc for their prose

Status: accepted. Amends [0019](0019-website-reads-release-please.md) for prose.

## Context

[0019](0019-website-reads-release-please.md) takes release text only from release-please's
`CHANGELOG.md`, and numbers only from git. But the design's release entry holds more than change rows:

- a summary;
- highlights;
- "Also in";
- requirements;
- known limits.

The glossary's **Release** names these parts, and release-please writes none of them.

The repository already holds them. Each release has a release doc, `docs/development/releases/<version>.md`: the human
summary that goes above release-please's generated notes on the GitHub release. It is reviewed in a pull request like
any other doc, and it is the text a reader sees on GitHub. The handoff builds the entry from both sources (HANDOFF §16,
steps 1 and 2), and the content research names the human summary as its own input
([research 09](../design/website/research/09-repo-fit-tests-and-content.md), §3.1).

## Decision

- **Prose comes from the release doc.** The release notes take a release's summary, highlights, "Also in",
  requirements and known limits from `docs/development/releases/<version>.md`. The text is kept as written. Bold, code
  spans and https links are rendered; everything else is escaped.
- **Change rows come only from `CHANGELOG.md`**, as 0019 decides.
- **Git still supplies numbers only:**
  - the release state, from the tag `v<version>`;
  - commit counts and commits per day;
  - the compare range;
  - the root commit's date and short hash.
- **A release without a doc shows its change rows alone.** A doc that exists but lacks a part, carries an unknown part
  or is headed for another version fails the build, naming the file.
- **The doc's own install block is not read.** The install commands are current facts (`facts.commands`), not history.

## Consequences

- `docs/development/releases` joins the site inputs (`site/build/site-data`). A change to a release doc runs the
  website's CI jobs (the CI map's rule `site-release-docs`) and moves the release notes' lastmod.
- `release-please-config.json` is a site input too: its `bootstrap-sha` starts the first release's range.
- The release doc's sentences sit inside the page's quoted history, like the change rows, so the site's own facts
  check does not read them as current claims.
- Writing a release doc is now part of a release that wants a summary on the site. Without one, the entry still
  builds, with change rows only.
