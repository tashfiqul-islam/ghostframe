# 0027. The 404 answers with a real 404 status, and Lighthouse audits its file

Status: accepted.

## Context

A missing page must answer with a 404 status; a 200 there would be the real SEO bug. The Lighthouse budget is 100 in
all four categories on every page, 404 included.

The SEO research said a correct 404 scores SEO 92, because Lighthouse's `http-status-code` audit fails on any 4xx, and
proposed exempting that one audit on that one page. That was wrong. Run in the walking skeleton on 2026-11-28,
Lighthouse 13.6.0 does not score a page that answers 404 at all: it stops with `ERRORED_DOCUMENT_REQUEST` ("unable to
reliably load the page"), and every category, `http-status-code` included, is null. The research read the audit's
documentation, not a run.

## Decision

The 404 page is checked in two parts, with no exemption anywhere:

- a browser test requests a missing URL and asserts the 404 status and the 404 page's heading;
- Lighthouse audits the same page at `/404.html`, where it is a file served with status 200, and holds it to 100 in
  all four categories like every other page.

## Consequences

- Workers static assets serves the 404 page with a 404 status for missing paths (`not_found_handling: "404-page"`).
  It also serves the page as a file with status 200, at `/404`. Under `html_handling: "auto-trailing-slash"`, `/404.html`
  redirects to `/404` (Cloudflare's html-handling docs, read 2026-12-02). The local test server Lighthouse audits
  serves `/404.html` itself with status 200, so the audited bytes are the same. The deployed check confirms each of
  these with `curl` (`site/tests/deployed.ts`).
- If a later Lighthouse version scores 404 responses, the browser test still holds the status; nothing needs to
  change.
