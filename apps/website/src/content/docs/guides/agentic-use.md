---
title: Agentic use
slug: guides/agents
description: Install the xray skill so your coding agent can capture and verify Plates in the browser.
---

Give your coding agent the xray skill to place `<Skeleton>` boundaries, capture Plates in the browser, refresh them after layout changes, or investigate layout shifts.

To capture and verify Plates, the agent needs access to your Vite dev app and browser automation that can navigate, run JavaScript, resize the viewport, and take screenshots. If those tools aren't available, the agent can still place `<Skeleton>` boundaries and leave [manual capture](/guides/hud-light-box/) to you.

## The agent skill

`@hueest/xray` bundles the skill and its references for the version you installed. The agent can follow the whole capture workflow offline.

With pnpm 12.11 or later, approve the package to link the skill into your project's agent folders:

```sh
pnpm approve @hueest/xray
```

With npm, sync skills from `node_modules` into `.agents/skills` (pass `-a claude-code` for `.claude/skills`):

```sh
npx skills sync
```

Without the package installed, you can get the latest skill from this site:

```sh
pnpx skills add xray-js.dev
```

The [skill](/.well-known/agent-skills/xray/SKILL.md) covers setup, placement, capture, and verification. Each phase links to a short reference. [llms.txt](/llms.txt) lists them all.
