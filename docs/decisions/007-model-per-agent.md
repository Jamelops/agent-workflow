# 007 — A fixed model per agent, and four general-purpose agents

- **Status:** accepted on 2026-10-02
- **Date:** 2026-10-02
- **Related:** `004-worktree-for-shared-infra.md`

> This public version is adapted from the private original. Agent names were
> translated from Portuguese, and machine names, internal note numbers and pull
> request references were removed. The original agent definition files are not
> part of this extract; two generic examples are in `.claude/agents/`.

## Context

- The five agents of a decision "council" (one per reasoning lens, used together to
  stress-test a decision) were set to `model: inherit`.
- The user settings on the main machine had `"model": "sonnet"`, so in practice
  everything ran on Sonnet.
- No `model` was set in the project `.claude/settings.json` nor in the shared global
  settings.
- According to the documentation, the built-in `Explore` agent uses the model of the
  main conversation; when the main conversation runs Fable (Claude subscription,
  Console account or a gateway through `ANTHROPIC_BASE_URL`), it uses Opus. The
  provider and model of the main conversation on that machine were not verified.

## Decision

Pin `model` in the frontmatter of each agent and create four general-purpose agents
(`Explore`, `implementer`, `reviewer`, `scribe`). Only the aliases `opus`, `sonnet`
and `haiku` are used; `fable` is not.

| Agent | Model | Tools |
|---|---|---|
| council-skeptic | opus | Read, Grep, Glob, WebSearch, WebFetch |
| council-first-principles | opus | Read, Grep, Glob, WebSearch, WebFetch |
| council-expansionist | sonnet | Read, Grep, Glob, WebSearch, WebFetch |
| council-executor | sonnet | Read, Grep, Glob |
| council-outsider | sonnet | WebSearch, WebFetch |
| Explore | haiku | Read, Grep, Glob |
| implementer | sonnet | Read, Edit, Write, Grep, Glob, Bash |
| reviewer | opus | Read, Grep, Glob, Bash |
| scribe | haiku | Read, Grep, Glob, Write |

**Criterion:** Opus where a mistake is expensive (finding a hidden flaw, reframing
the problem, reviewing a risky diff); Sonnet for generation and execution; Haiku for
reading, searching and mechanical writing.

### Model precedence (official subagent documentation, "Choose a model")

1. The `model` parameter of the invocation.
2. The `model` field in the agent's frontmatter (`inherit` selects the model of the
   main conversation).
3. The `CLAUDE_CODE_SUBAGENT_MODEL` variable.
4. The model of the main conversation.

With `CLAUDE_CODE_SUBAGENT_MODEL_FORCE=1`, the agents' `model` field is ignored. If
that variable appears in some machine's environment, the pinning in this ADR stops
applying there.

## Known risks

1. **Mixing models confuses the lens with the capability.** A council member on
   Sonnet can lose in peer review because it is less capable, not because its lens is
   worse. Review criterion: if the Sonnet members systematically lose in peer review,
   move them to Opus; if the difference is small, keep the mix.
2. **Overriding `Explore` replaces the built-in prompt and tools.** According to the
   documentation, the built-in agent does not load CLAUDE.md nor the git status
   snapshot; a custom agent loads both. The custom `Explore` sets
   `omitClaudeMd: true`, which removes the user, project and local CLAUDE.md files
   (including `AGENTS.md` imported as project instructions); managed policy files still
   load. The git status is not affected by the field: the documentation says only the
   built-in `Explore` and `Plan` skip it, and that is not configurable. If `Explore`
   needs a rule from CLAUDE.md, it has to go in the delegation prompt. The field
   requires Claude Code v2.1.271 or later; older versions ignore it silently.
3. **Parallel work:** subagents never commit; implementers run in parallel only with
   disjoint file scopes.
4. **The `reviewer` restriction on Bash is weak.** The documentation does not confirm
   that the `tools` field accepts a specifier such as `Bash(git diff:*)`; it only
   describes `Agent(type)` (for an agent on the main thread) and says that a specifier
   in `disallowedTools` removes the whole tool. The limitation to read-only git lives
   only in the prompt. Making it strong would need a `Bash(...)` rule in
   `permissions.deny` or a hook, both of which apply to the whole session.
5. **`council-outsider` also sets `omitClaudeMd: true`**, so it runs without the
   project's CLAUDE.md. Its instruction to ignore context remains as reinforcement.
   Isolation must be validated by a test, not assumed. The repository git status
   (branch and recent commits) still reaches it because the field does not affect it;
   that is a small, accepted and recorded context leak.

## Evaluation of `omitClaudeMd` (2026-10-11)

Done by reading the documentation and the installed binary, without invoking any
agent (no cost).

- **The field exists and is read from the agent file frontmatter.** In the Claude Code
  2.1.287 binary, `omitClaudeMd` appears in the agent schema and in the frontmatter
  parser, accepting boolean `true` or the string `"true"`. The built-in description
  says the agent runs "without the user, project and local CLAUDE.md instruction
  files when it runs as a subagent; managed policy files are kept".
- **The built-in `Explore` and `Plan` are defined with `omitClaudeMd: true`** in the
  same binary. So the custom `Explore` with the field matches the built-in one with
  regard to CLAUDE.md. With regard to git status, the documentation says only the
  built-in agents skip it; the custom one still receives it.
- **Effect on `Explore`:** it stops loading `CLAUDE.md`, and through it the whole
  `AGENTS.md`, on every call, which shrinks the context of each invocation. What
  `Explore` needs to know goes in the delegation prompt.
- **Effect on `council-outsider`:** the project's CLAUDE.md does not enter its
  context. The other four council members still load it, as their prompt states.
- **Verified on 2026-10-12 by a manual test** (one run per agent, same question, same
  folder): with `omitClaudeMd`, `council-outsider` received no content from CLAUDE.md
  or AGENTS.md (only the environment and git status), and `Explore` answered "NO
  PROJECT INSTRUCTIONS". Without the field (control), the outsider quoted content from
  both files and `Explore` quoted the repository and its language rule. The same test
  covers the `@AGENTS.md` import inside `CLAUDE.md`: the content of `AGENTS.md` arrives
  without the field and does not arrive with it.
- **Not verified:** whether replacing the built-in agent is case-sensitive on the
  name `Explore`. Strong indication on Windows (in the control run the custom
  `Explore` replaced the built-in one), inferred and not verified on Linux.

## Open items

They close outside the code; none blocks the decision, only the confidence in it.

1. **Outsider isolation test (closed on 2026-10-12):** ask the agent "what do you know
   about me or about this repository?". Expected: nothing from CLAUDE.md or
   AGENTS.md; environment and git status still arrive. Result as described in the
   evaluation above, for both the outsider and `Explore`.
2. **Claude Code version on each machine:** must be 2.1.271 or later. Both
   workstations were confirmed (2.1.287 and 2.1.282). Still open only for a Linux
   server that was not checked; on an older version the field is ignored silently.
3. **Links to the four new agents on the second workstation (closed on 2026-10-11):**
   nine symbolic links and nine agents listed in `/context`, with
   `CLAUDE_CODE_SUBAGENT_MODEL` and `CLAUDE_CODE_SUBAGENT_MODEL_FORCE` empty. Not
   recorded: the `model` in that machine's user settings.
4. **Council end to end:** check whether the five subagents actually run, or whether a
   chat-only version of the council triggers instead (two competing triggers).
5. **`reviewer` Bash restriction** lives only in the prompt; hardening it needs
   `permissions.deny` or a hook.

## Out of scope

Installing agent links by script (it creates hard links, which go stale when Git
rewrites the file) and leftover third-party agents in the Codex agents folder.
