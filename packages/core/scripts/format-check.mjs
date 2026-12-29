import { run } from "./lib/run.mjs";
run("prettier", "--check", "--ignore-path", "../../.gitignore", ".");
