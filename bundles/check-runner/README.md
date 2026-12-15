# IPAB Check Runner (private)

Standalone headless Node App, package `@ipab/check-runner`, displayed in IPAB
Sessions as **IPAB Check Runner**. It has no Web resources, HTTP listener,
browser launch, React or Vite build. Its only runtime dependency is the
[UI-free Check Core](../../packages/check-core).

```powershell
pnpm build
$ipab = ".\silvermoon\cli\node_modules\@ipab\cli\dist\main.js"
node $ipab fs set apps/check-runner --source .\bundles\check-runner\dist\app.car
node $ipab --json exec --wait --no-open /apps/check-runner run <check-content-cid> --input <absolute-input.json>
```

`run --folder <path> --input <file>` also accepts a trusted local Check Bundle.
IPAB Sessions require an explicit input file because they do not forward STDIN.
The shared CLI supports STDIN only outside Sessions. Input remains one UTF-8
JSON value limited to 1 MiB. Running Checks is not a security sandbox.

Business failures complete normally so IPAB commits the Result Bundle and
returns its `outputCid`. Execution errors, invalid input, cancellation and
output faults fail the Session. Silvermoon maps business failure to its existing
exit code and renders its existing JSON or progressive report.

Silvermoon embeds this CAR as `app.check-runner.car` and retains
`ipab://local/.silvermoon/apps/check`. Existing managed Viewer mappings upgrade
conditionally using the injection ledger; user-owned mappings are preserved with
a stderr warning while Silvermoon executes the built-in Runner by exact CID. No
online Swarm or additional runtime download is required.

The [Viewer](../check-viewer) retains viewing, interactive execution and its
legacy headless `run` mode. Both Apps use the same Core, but CLI checks no
longer build or run the Viewer. Old Session history and Result Bundles are not
rewritten.
