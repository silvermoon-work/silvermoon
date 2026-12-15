# Check Spec viewer App

A private IPAB Web App created from the standard
[Bundle Viewer template](../../templates/bundle-viewer). One shared React
callback renders the existing Check definition UI. Node loads the selected
Bundle and Markdown resources before SSR; the browser hydrates the same data. It
displays definitions and supports interactive Check execution. Execution and
Result Bundle packaging are shared through
[Check Core](../../packages/check-core); the [Check Runner](../check-runner) is
the independent headless App embedded by Silvermoon. Viewer execution does not
launch a second Runner Session.

## Local folder watch

The single source argument accepts an existing local directory or an exact CID.
`--folder PATH` remains an explicit disambiguation option. An invalid or
inaccessible directory fails rather than falling back. Only folders auto-update;
mutable local content aliases and the former `resolvePin` host API are removed.

After rebuilding and importing the viewer App once, supply a local Bundle folder
instead of a content CID:

```powershell
$ipab = ".\silvermoon\cli\node_modules\@ipab\cli\dist\main.js"
node $ipab exec <viewer-app-cid> .\examples\check-spec
```

The folder must include `.bundle.yaml`, its referenced pure type file and entry
(usually `.bundle-type.yaml` and `check.yaml`), and the referenced Markdown
files. Relative folders resolve from the CLI's working directory. Add
`--no-open` before the App reference to open the reported Session URL manually.
You do not need to build or import the content folder after editing it.

While the page is connected, it checks for updates approximately once per
second. Each reload reads only the manifest, entry and actually referenced
Markdown files, checks their limits/type/semantics and rechecks the complete
selected file snapshot before publishing. This supports ordinary writes and
editor atomic replacements without relying on inode-based filesystem watching.
It does not watch application source or require rebuilding the App.

Changes update the existing page, preserving a selected Checkpoint if its ID
still exists. Deleted IDs return to the overview. Invalid edits hide the old
view and show an error; fixing the files restores the view automatically. The
hidden old component retains selection, but is never displayed as current
success. Closing all tabs stops the existing App lifecycle; folder polling does
not keep a disconnected service alive.

Folder mode is local development only, not a CID, pin or persistent Store
snapshot. It rejects symbolic-link resources and never uploads, imports or
modifies the folder. Use a trusted, stable local directory; path/race checks are
best-effort, not an OS sandbox against malicious same-user file replacement. CID
mode remains unchanged and immutable.

From the repository root:

```powershell
pnpm build
$ipab = ".\silvermoon\cli\node_modules\@ipab\cli\dist\main.js"
node $ipab fs set apps/check-viewer --source .\bundles\check-viewer\dist\app.car
node $ipab exec /apps/check-viewer .\examples\check-spec
```

To view an immutable Check Bundle, import its built CAR and use the exact
content CID printed by `fs set`:

```powershell
node $ipab fs set checks/example --source <check-bundle.car>
node $ipab exec --no-open /apps/check-viewer <check-content-cid>
```

Remove `--no-open` to launch the system browser. IPAB options precede the App
reference; arguments after it are passed to the App. The viewer accepts exactly
one folder or content CID and checks the exact Check type before serving.
`fs set` retains imported content through its Swarm path; importing alone is not
durable retention.

The Web App reports a JSON OpenDescriptor on stdout once it is listening so the
Daemon can mark its Session ready. Its compatible legacy `run` mode remains
available. Execution mode uses an input file because Daemon Sessions do not
forward STDIN:

```powershell
node $ipab --json exec --wait --no-open /apps/check-viewer run <check-content-cid> --input <absolute-input.json>
```

The JSON response contains this execution's `outputCid`. Inspect its lifecycle
with `session list` and `session show <session-id>`.

Root `pnpm build` uses `bundle assemble` on the prepared App recipe, grafting
its source CAR into `dist/app.car`, and also writes the separate source CAR
without importing either. Dependencies use the workspace, React is deduplicated
in both build targets, and the App stays private. No publishing, registration,
shared Store writes or automatic association happens during root build.

The authoritative App-supported definition is
[schemas/check.json](schemas/check.json). The example's `.bundle-type.yaml`
carries the same complete definition; a real CAR/SSR regression checks their
normalized type identity. Copy that definition for other Check bundles; do not
substitute the old Check JSON Schema (which describes a different data
contract). Entry schemas use standard JSON Schema Draft 2020-12; the Bundle
definition carries no entry default data.

Use [check.yaml](../../examples/check-spec/check.yaml) for short structural
data, with explicit [instructions](../../examples/check-spec/instructions)
Markdown files. Missing or invalid resources prevent startup; no blank
instruction fallback exists.
