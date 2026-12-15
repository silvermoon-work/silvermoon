import type { CheckpointProblem } from "./bundle.js";

export interface CheckStepRecord {
  readonly id: string;
  readonly title: string;
  readonly pass: boolean;
  readonly problems?: readonly CheckpointProblem[];
}

export type CheckExecutionOutcome =
  | {
      readonly pass: true;
      readonly checkpoint: string;
      readonly passedCheckpoints: readonly string[];
      readonly steps: readonly CheckStepRecord[];
    }
  | {
      readonly pass: false;
      readonly checkpoint: string;
      readonly passedCheckpoints: readonly string[];
      readonly problems: readonly [CheckpointProblem, ...CheckpointProblem[]];
      readonly steps: readonly CheckStepRecord[];
    };

export type CheckResultBundleData =
  | {
      readonly check: "check";
      readonly checkpoint: string;
      readonly pass: true;
    }
  | {
      readonly check: "check";
      readonly checkpoint: string;
      readonly pass: false;
      readonly problems: readonly [CheckpointProblem, ...CheckpointProblem[]];
    };
