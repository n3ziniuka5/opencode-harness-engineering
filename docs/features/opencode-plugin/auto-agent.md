# Auto Agent

Auto (`auto`) is the bundled default. See [agent setup](../../../README.md#choose-an-agent) to choose a different default or work with a specialist directly.

## Route a request

| To get | Ask for |
| ------ | ------- |
| An explanation or read-only verification | A factual answer or review. Auto hands it to Ask. |
| Alternatives and tradeoffs | Ideas or options. Auto hands them to Brainstorm. Selecting an option alone does not start implementation. |
| A plan or a checkpoint | A plan, or a pause to check or approve work before proceeding. Auto uses Draft for planning and waits for explicit authorization before Build. A checkpoint also applies to an existing named plan. |
| An implementation | A clear request to implement now. Auto requests a plan from Draft, verifies its path, and delegates to Build. For a named existing plan, a reviewed plan you approved, or an explicitly authorized ordered sequence, Auto verifies only the selected paths and delegates directly to Build. |
| A task that needs execution without an implementation plan | Ask Auto to carry out the task. Auto hands it directly to Build with your constraints and any requested skills, honors checkpoints, and skips automatic cleanup. If it is unclear whether you want action or advice, Auto asks first. |

To review a plan first, say **“Let me review the plan before you build.”** Auto waits for your approval. A child report cannot approve implementation.

Same-thread follow-ups reuse the relevant child where possible. If Draft asks a question, answer the native form when your client surfaces it, or open the linked child session.

## Follow implementation and cleanup

Generated plans are under `docs/exec-plans/active/`; you can name an existing Markdown plan anywhere in the worktree.

Auto's [routing model preference](../../../README.md#what-it-adds) follows OpenCode's agent and session overrides. Auto pins fresh and resumed Build handoffs and cleanup repairs to the [bundled Build model](deslop-command.md#follow-progress-and-review). Standalone Build follows OpenCode's normal model precedence.

Auto attempts the bundled `/deslop uncommitted` sequence at most once per confirmed `implement <path>` Build admission. It uses the [manual `uncommitted` scope and candidate rules](deslop-command.md#select-a-scope), even on a clean default branch.

For an authorized sequence, Auto uses a fresh Build child per plan. It finishes implementation, determines the cleanup outcome, and completes any authorized delivery or branch preparation for that slice before starting the next.

To send feedback to the same workflow while the implementation Build is running, steer the Auto parent (press **Enter** while it is working in the TUI). Steering preserves that Build's cleanup eligibility. Before the cleanup claim, queueing a new parent prompt or steering the implementation child directly can invalidate the original handoff. Once Auto claims cleanup, ordinary parent input leaves it running. See [cleanup progress and cancellation](deslop-command.md#follow-progress-and-review) to interrupt a pass.

Cleanup notices identify the implementation Build session. Cleanup starts only when the plugin confirms the child and one of these outcomes on the last line of its native report:

- `Auto build result: completed`: Development and required verification are complete. Confirmed cleanup produces `Auto cleanup status: complete.`
- `Auto build result: verification-blocked`: Development is complete, but a missing prerequisite prevented required checks from finishing. Successful cleanup produces `Auto cleanup status: complete with verification blocked.` with a reference to the Build report. Auto summarizes passed and outstanding checks separately and leaves any requested delivery pending. Address the missing prerequisites and required checks in a user-directed follow-up.

Edits stay unstaged by default. A `blocked` or `failed` Build result, or an unconfirmed outcome, does not start cleanup.

Auto defers Build handoffs while the prior implementation is being confirmed or cleanup is preparing, running, or settling. A deferred handoff has not been submitted to Build; Auto can retry it after settlement if still authorized. If settlement is uncertain, Auto reports what is pending. Permissioned reads and read-only specialists remain available. Review edits can go to Build after settlement without starting another automatic cleanup.

Auto honors OpenCode's native delegation permissions, agent modes, and [configured depth](../../../README.md#configure-subagent-depth). For scaffold tasks, see [`/init-harness-engineering`](init-harness-engineering-command.md#behavior).

### Recover from a cleanup failure

If a cleanup child settles normally and reports `Deslop result: failed` for the plugin's admitted prompt, Auto can start one linked `Repair /<pass>` child for that pass, subject to Build delegation permissions. Build uses the failed check, reported edit anchors, and verifiable changes from that pass to isolate the regression, then reruns the required checks. It blocks without edits if Build cannot distinguish the offending changes from pre-existing work or earlier passes. The sidebar keeps that pass running and preserves earlier successes.

Cleanup advances only after confirmed repair completion while the initiating workflow still applies. If a parent interruption or workflow change invalidates that ownership, the plugin stops scheduling later passes and waits for owned work to settle.

An unrepaired failure, interruption, blocker, or unconfirmed result stops cleanup. If cleanup stops or the notice is missing, review the sidebar, available pass reports, and current diff. Use `/deslop uncommitted` manually if a rerun is useful.

### Deliver an authorized slice

Once cleanup writers settle, Auto accounts for the cleanup outcome and can resume the implementation Build for authorized delivery, even if a notice or pass marker is missing. Build checks the final diff, resolves any required check failures or missing prerequisites, and stages only the intended slice, preserving unrelated staged and unstaged work.

Delivery requires user authorization and still waits on any requested checkpoint, missing approval, outstanding required verification, or explicit cleanup success condition.

Sources: [`src/agents/auto.ts`](../../../src/agents/auto.ts) and [`src/agents/auto-run.ts`](../../../src/agents/auto-run.ts).
