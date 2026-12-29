# Delegating work

The main session plans, decides and reviews. Cheaper agents do the easier parts. The user wants this by default and doesn't need to ask for it.

For a broad task, split it into pieces first, then assign each piece:

| Work | Who |
|---|---|
| Searching across several files, tracing how something is wired | `scout` |
| Well-specified, low-risk edits: boilerplate, renames, repetitive changes, simple components, styling | `implementer` |
| Planning, architecture, unclear requirements, tricky logic, auth, data migrations, anything that could lose user data | Main session |

- **Do small things directly.** If a piece takes only a few tool calls, or explaining it would take longer than doing it, don't delegate it.
- **Write complete briefs.** Agents don't see the conversation. Give the goal, the exact files, the decisions already made, an existing example to follow, and what is out of scope.
- **Run independent pieces in parallel**, but never let two agents edit the same file at once.
- **Review before reporting.** Read the diff of every delegated change and check it against the request. An agent's report is not proof that the change works.
- **Take over when it goes wrong.** If an agent's result is wrong after one correction, finish that piece in the main session.
- **Don't pass a `model` when launching `scout` or `implementer`.** Their files set it, and a value passed at launch would override it.
