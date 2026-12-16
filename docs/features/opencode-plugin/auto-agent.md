# Auto Agent

Auto (`auto`) is the bundled default. See [agent setup](../../../README.md#choose-an-agent) to choose a different default or work with a specialist directly.

## Route a request

| To get | Ask for |
| ------ | ------- |
| An explanation or read-only verification | A factual answer or review. Auto hands it to Ask. |
| Alternatives and tradeoffs | Ideas or options. Auto hands them to Brainstorm. Selecting an option alone does not start implementation. |
| A plan or a checkpoint | A plan, or a pause to check or approve work before proceeding. Auto uses Draft for planning and waits for explicit authorization before Build. A checkpoint also applies to an existing named plan. |
| An implementation | A clear request to implement now. Auto requests a plan from Draft, verifies its path, and delegates to Build. A request to implement one named existing plan, or explicit approval of a reviewed plan, goes directly to Build after path verification. |
| A task that needs execution without an implementation plan | Ask Auto to carry out the task. Auto hands it directly to Build with your constraints and any requested skills, honors checkpoints, and skips automatic cleanup. If it is unclear whether you want action or advice, Auto asks first. |

To review a plan first, say **“Let me review the plan before you build.”** Auto waits for your approval. A child report cannot approve implementation.

Same-thread follow-ups reuse the relevant child where possible. If Draft asks a question, answer the native form when your client surfaces it, or open the linked child session.

## Follow implementation and cleanup

Generated plans are under `docs/exec-plans/active/`; you can name an existing Markdown plan anywhere in the worktree.

Auto's [routing model preference](../../../README.md#what-it-adds) follows OpenCode's agent and session overrides. Auto pins fresh and resumed Build handoffs and cleanup repairs to the [bundled Build model](deslop-command.md#follow-progress-and-review). Standalone Build follows OpenCode's normal model precedence.

Auto attempts the bundled [`/deslop uncommitted`](deslop-command.md) sequence at most once per parent session, for a fresh Build child given an `implement <path>` handoff. The plan can come from Draft or already exist. The scope includes pre-existing uncommitted edits and stays `uncommitted` even on a clean default branch. The sidebar reports progress and the parent receives a terminal status.

To send feedback to the same workflow while the initial Build is running, steer the Auto parent (press **Enter** while it is working in the TUI). Steering preserves that Build's cleanup eligibility. Queueing a parent prompt or prompting the Build child directly supersedes the workflow for automatic cleanup. Once Auto claims cleanup, even a new parent steer supersedes the run.

Cleanup starts only when the plugin confirms the child and one of these outcomes on the last line of its native report:

- `Auto build result: completed`: Development and required verification are complete. After `Auto cleanup status: complete.`, Auto sends any still-requested commit, push, publish, or deploy to Build.
- `Auto build result: verification-blocked`: Development is complete, but a missing prerequisite prevented required checks from finishing. Successful cleanup produces `Auto cleanup status: complete with verification blocked.` with a reference to the Build report. Auto summarizes passed and outstanding checks separately and leaves any requested delivery pending. Address the missing prerequisites and required checks in a user-directed follow-up.

Edits stay unstaged by default. A `blocked` or `failed` Build result, or an unconfirmed outcome, does not start cleanup.

Auto defers other Build handoffs while the plugin is confirming the initial Build or owns automatic cleanup. If cleanup is superseded, the gate stays active until the current cleanup child settles. When no gate is active, explicitly requested review edits can go to Build without starting another automatic cleanup, even if an earlier reply said cleanup was pending.

Auto honors OpenCode's native delegation permissions, agent modes, and [configured depth](../../../README.md#configure-subagent-depth). For scaffold tasks, see [`/init-harness-engineering`](init-harness-engineering-command.md#behavior).

### Recover from a cleanup failure

If a cleanup child settles normally and reports `Deslop result: failed` for the plugin's admitted prompt, Auto can start one linked `Repair /<pass>` child for that pass, subject to Build delegation permissions. Build uses the failed check and reported edit anchors to isolate the regression, then reruns the required checks. It blocks without edits if Build cannot distinguish the offending changes from pre-existing work or earlier passes. The sidebar keeps that pass running and preserves earlier successes.

Cleanup advances only after confirmed repair completion while the initiating Auto turn still applies. A superseded turn receives no completion notice for that run.

An unrepaired failure, interruption, blocker, or unconfirmed result stops cleanup and leaves requested delivery pending. Review the sidebar, linked reports, and partial edits; use `/deslop uncommitted` manually if needed.

Sources: [`src/agents/auto.ts`](../../../src/agents/auto.ts) and [`src/agents/auto-run.ts`](../../../src/agents/auto-run.ts).
