---
status: accepted
---

# Separate the agent workflow from website tutorials

The website explains xray to developers. A coding agent needs the steps for the installed version, often without network access. Requiring several tutorials for a routine capture spends context on HUD controls and explanations. Linking only to the latest docs risks giving the agent instructions for another release.

[`SKILL.md`](../../skills/xray/SKILL.md) covers setup, placement, capture and verification. Each phase links to an optional [agent reference](../../skills/xray/references/) for less common cases. The skill describes the browser capabilities each task needs so agents can use the tools available in their environment.

Technical guides that both audiences need have one source in [the bundled guides](../../skills/xray/references/guides/). The site renders those alongside [website guides](../../apps/website/src/content/docs/guides/) and the [glossary](../../apps/website/src/content/docs/glossary.md).

The package and site distribute the same skill files for a given revision. Website links in the skill provide background. A change to the standard workflow needs a check against both `SKILL.md` and the public guides.
