import { publint } from "publint";
import { formatMessage } from "publint/utils";
import manifest from "../package.json" with { type: "json" };

const { messages } = await publint({ strict: true });
for (const message of messages) console.error(formatMessage(message, manifest));
if (messages.length) process.exitCode = 1;
else console.log("Package lint passed.");
