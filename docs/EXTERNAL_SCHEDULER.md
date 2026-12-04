# Hourly ingest without GitHub's scheduler

GitHub's `schedule` trigger has stopped firing for this repository. The ingest workflow also accepts `workflow_dispatch`, so any free external scheduler can start it.

Setup, done once by the repository owner:

1. Create a fine-grained personal access token for `Imdavid21/Tokos-DEX` with repository permission Actions: Read and write. Nothing else.
2. In cron-job.org (free), create a job that runs every hour.
3. URL: `https://api.github.com/repos/Imdavid21/Tokos-DEX/actions/workflows/ingest.yml/dispatches`
4. Method POST, body `{"ref":"main"}`.
5. Headers: `Authorization: Bearer <token>`, `Accept: application/vnd.github+json`, `X-GitHub-Api-Version: 2022-11-28`, `Content-Type: application/json`.
6. A response of 204 means the run was queued. The workflow's `concurrency` group stops two runs from overlapping.

Keep the token in the scheduler only. It must not appear in the repository.
