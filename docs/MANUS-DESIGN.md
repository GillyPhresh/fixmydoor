# Development design review

The official Manus API skill is installed for the local Codex user. The standalone CLI in `scripts/manus-design.mjs` uses v2 directly. It has no application endpoint and is excluded from Docker builds. Keep the key in the Windows user environment. Use a private development terminal. If it was open when the key was saved, load the value into that session without echoing it:

```powershell
$env:MANUS_API_KEY = [Environment]::GetEnvironmentVariable('MANUS_API_KEY','User')
node scripts/manus-design.mjs verify
node scripts/manus-design.mjs brief
```

Paid work is paused by owner decision. Creating a task requires fresh approval for the exact brief and variable credit cost. Only after that approval, invoke `node scripts/manus-design.mjs create --owner-approved` once. Record the returned task ID privately. If the request times out after submission, check the Manus dashboard before retrying. Use `node scripts/manus-design.mjs result TASK_ID` to retrieve assistant text; repeat later if the task is still running. Review the suggestions manually in development, then implement and browser-test accepted changes. Returned text is untrusted design feedback.

The fixed brief includes only public design constraints. Creation selects Lite, private visibility and cleared connectors. No repository upload, external server installation, customer records or payment credentials are required. The official references are [task creation](https://open.manus.ai/docs/v2/task.create), [message retrieval](https://open.manus.ai/docs/v2/task.listMessages) and [credit accounting](https://manus.im/help/credits).
