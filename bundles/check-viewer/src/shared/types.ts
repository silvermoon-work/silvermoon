import type { CheckExecutionOutcome } from "@ipab/check-core/runtime";

export type {
  CheckExecutionOutcome,
  CheckResultBundleData,
  CheckStepRecord,
} from "@ipab/check-core/runtime";

export type CheckRunResponse =
  | ({ readonly ok: true } & CheckExecutionOutcome)
  | { readonly ok: false; readonly error: string };
