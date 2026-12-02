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

Auto's [routing model preference](../../../README.md#what-it-adds) follows OpenCode's agent and session overrides. Its Build handoffs and the automatic cleanup passes require `openai/gpt-6.2-sol#high`, including resumed Build children. Standalone Build and manual cleanup keep OpenCode's normal model precedence.

Auto attempts the bundled [`/deslop uncommitted`](deslop-command.md) sequence at most once per parent session, after it confirms that a fresh Build child successfully completed an `implement <path>` handoff. The plan can come from Draft or already exist. The scope includes pre-existing uncommitted edits and stays `uncommitted` even on a clean default branch. The sidebar reports progress and the parent receives a terminal status.

Edits stay unstaged by default. If you ask for implementation and a commit, Auto hands the commit to Build after cleanup succeeds so it includes the cleaned changes. The same sequencing applies to a requested push, publish, or deploy of the new work.

If cleanup fails, is interrupted, or cannot be confirmed, Auto reports the blocker and leaves any requested delivery pending. Review partial edits and use `/deslop uncommitted` manually if needed. Later review edits go to Build without starting another cleanup.

Auto honors OpenCode's native delegation permissions, agent modes, and [configured depth](../../../README.md#configure-subagent-depth). For scaffold tasks, see [`/init-harness-engineering`](init-harness-engineering-command.md#behavior).

Sources: [`src/agents/auto.ts`](../../../src/agents/auto.ts) and [`src/agents/auto-run.ts`](../../../src/agents/auto-run.ts).
