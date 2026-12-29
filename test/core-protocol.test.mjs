import assert from "node:assert/strict";
import test from "node:test";
import Ajv from "ajv";
import schema from "../packages/core-protocol/schema.json" with { type: "json" };
import vectors from "../packages/core-protocol/vectors.json" with { type: "json" };
import { schema as generated } from "../scripts/lib/core-protocol.mjs";

const ajv = new Ajv({ inlineRefs: false });
ajv.addSchema(schema);
function valid(name, value) {
  return ajv.validate(`${schema.$id}#/definitions/${name}`, value);
}

test("发布的协议和测试向量使用同一组方法、客体与结果定义", () => {
  assert.deepEqual(schema, generated);
  for (const vector of vectors) {
    const { method, params, result, error } = vector;
    const type = { query: "Query", apply: "Apply", batch: "Batch" }[method];
    assert.ok(valid(type, params), vector.name);
    assert.ok(valid("Squad", vector.initial));
    assert.ok(valid("Squad", vector.final));
    assert.notEqual("result" in vector, "error" in vector);
    if (error) {
      assert.ok(valid("Error", error));
      assert.deepEqual(vector.initial, vector.final);
      continue;
    }
    assert.ok(valid(`${type}Result`, result), vector.name);
    if (method === "query") assert.ok(valid(`${params.type}Result`, result));
    if (method === "batch") {
      const reads = params.operations.filter((op) => op.kind === "query");
      assert.equal(reads.length, result.length);
      reads.forEach(({ query }, i) =>
        assert.ok(valid(`${query.type}Result`, result[i])),
      );
    }
  }
});

test("写请求必须共享主体和世代，纯读批次不接受写信封", () => {
  const read = { kind: "query", query: { type: "task.list" } };
  const write = {
    kind: "apply",
    action: { type: "task.create", taskId: "42" },
  };
  const auth = {
    actor: { kind: "assistant" },
    expectedGeneration: vectors[0].initial.generation,
  };
  assert.ok(valid("Batch", { operations: [read] }));
  assert.ok(!valid("Batch", { ...auth, operations: [read] }));
  assert.ok(!valid("Batch", { operations: [read, write] }));
  assert.ok(!valid("Batch", { ...auth, operations: [{ ...write, ...auth }] }));
  assert.ok(!valid("Batch", { operations: [] }));
  assert.ok(!valid("Query", { ...read.query, squad: "elsewhere" }));
});

test("签收必须绑定阶段、提交和门禁，代理审批必须有确认", () => {
  const target = {
    taskId: "42",
    stageId: "dev",
    gateId: "qa",
    submissionId: 4,
  };
  const review = {
    ...target,
    type: "task.stage.submission.review",
    via: "user-proxy",
    decision: "approve",
  };
  assert.ok(!valid("Action", review));
  assert.ok(!valid("Action", { ...review, confirmation: " " }));
  assert.ok(valid("Action", { ...review, confirmation: "同意" }));
  const check = {
    ...target,
    type: "task.stage.submission.check",
    decision: "fail",
    reason: "失败",
  };
  assert.ok(valid("Action", check));
  assert.ok(!valid("Action", { ...check, decision: "pass" }));
  assert.ok(
    !valid("Action", { ...check, submissionId: Number.MAX_SAFE_INTEGER + 1 }),
  );
  assert.ok(!valid("Action", { ...check, type: "task.submission.check" }));
  assert.ok(
    !valid("Query", {
      type: "task.stage.gate.get",
      taskId: "42",
      gateId: "qa",
    }),
  );
});

test("原始读取与交付物引用有不同路径约束", () => {
  assert.ok(valid("Query", { type: "read", path: "tasks/42/task.json" }));
  assert.ok(!valid("AssetPath", "tasks/42/task.json"));
  for (const path of ["../a", "a/../b", "/a", "a//b", "C:\\a", "\\\\host\\a"]) {
    assert.ok(!valid("Query", { type: "read", path }), path);
  }
  assert.ok(!valid("Action", { type: "task.create", taskId: "con.txt" }));
});
