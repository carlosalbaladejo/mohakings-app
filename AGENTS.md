# MohaKings League

- GitHub contains source code, schema-only migrations, assets created for the app, and wholly fictional test/demo fixtures. Never commit real rosters, scores, points, goals, assists, publications, photographs, database files, backups, or deployment credentials. Keep imports and media in the local state directory or in Cloudflare D1 when the user explicitly authorizes that deployment.
- Keep local and Cloudflare state separate. Do not copy test fixtures into production.
- Run `npm test` before a deployment. If the Worker or D1 changes, also run the contract tests against Wrangler with disposable local storage (see README). Verify deployed routes after release.
