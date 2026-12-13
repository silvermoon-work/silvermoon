import { parseData } from "@ipab/bundle/data";
import type { ContentType } from "@ipab/bundle";
import { createReadStream } from "node:fs";
import { Readable } from "node:stream";

export async function readInput(
  argv: readonly string[],
  signal: AbortSignal,
): Promise<unknown> {
  if (argv.length === 0) return readJson(Readable.toWeb(process.stdin), signal);
  if (argv.length !== 2 || argv[0] !== "--input" || !argv[1])
    throw new Error(
      "Usage: --input <file>. IPAB sessions require an explicit JSON input file.",
    );
  const stream = createReadStream(argv[1]);
  try {
    return await readJson(Readable.toWeb(stream), signal);
  } finally {
    stream.destroy();
  }
}

export async function readJson(
  stream: ReadableStream<Uint8Array>,
  signal: AbortSignal,
  contentType: ContentType = "application/json",
): Promise<unknown> {
  const parts: Uint8Array[] = [];
  let bytes = 0;
  await stream.pipeTo(
    new WritableStream<Uint8Array>({
      write(part) {
        bytes += part.byteLength;
        if (bytes > 1024 * 1024) throw new Error("Check JSON exceeds 1 MiB.");
        parts.push(part);
      },
    }),
    { signal },
  );
  return parseData(Buffer.concat(parts), contentType);
}
export function jsonStream(bytes: Uint8Array): ReadableStream<Uint8Array> {
  return new ReadableStream({
    start(controller) {
      controller.enqueue(bytes);
      controller.close();
    },
  });
}
