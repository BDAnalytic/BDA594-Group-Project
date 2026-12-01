# Patch notes: Comprehensive About Us section
Task TASK-005 · branch orch/task-005 · 2026-12-01

## For users

The dashboard links to a seven-section About page with its own theme toggle.
Readers can jump to sections using sticky contents on desktop or a picker on mobile.
Readers can inspect pipeline steps and open multiple dataset cards independently.
The page explains comparable offense counts, research limitations, team roles, and course affiliation.
Artificial intelligence drafts carry the literal suffix ` -AI`.

## For developers

`frontend/about-content.js` holds the research copy, statistics, methodology steps, and dataset references.
`frontend/about.js` validates the content and fetches coverage metadata and police-area boundaries.
Long export filenames can force horizontal scrolling on phones.
`frontend/about.css` wraps those filenames within the methodology panel.
The spatial draft can overstate which Los Angeles records give only police areas.
`frontend/about-content.js` attributes that limit to the victims dataset used for comparisons.
`frontend/README.md` explains how to edit the page and lists what the team still needs to supply.

## Checks

All 294 frontend tests pass.
Both About JavaScript modules pass syntax checks.
The staged diff passes the whitespace check.
All three city counts and the combined total match the compatibility report.

## Known gaps

Browser checks remain for scrolling, contrast, responsive layout, connector alignment, dataset cards, and keyboard activation.
Two postal-code dataset sources remain unverified.
