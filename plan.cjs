const { spawn } = require("node:child_process");
const { extract } = require("tar");
const path = require("node:path");
let ready;
exports.handler = async (event) => {
  if (event.httpMethod !== "POST")
    return { statusCode: 405, body: "POST required" };
  if (!event.body || event.body.length > 4096)
    return { statusCode: 400, body: "Invalid request" };
  ready ||= extract({ file: path.resolve("runtime/server.tgz"), cwd: "/tmp" });
  await ready;
  return new Promise((resolve, reject) => {
    const child = spawn(
      "/tmp/python/bin/python3.12",
      ["-B", "server.py", "--function"],
      { timeout: 26000, env: { LANG: "C.UTF-8", PATH: "/usr/bin:/bin" } },
    );
    let output = "";
    child.stdout.on("data", (d) => (output += d));
    child.stderr.pipe(process.stderr);
    child.on("error", reject);
    child.on("close", (code) => {
      if (code !== 0)
        return resolve({
          statusCode: 502,
          body: JSON.stringify({
            error: "Planning timed out. Try wider spacing.",
          }),
        });
      resolve({
        statusCode: Number(output.slice(0, 3)),
        headers: { "Content-Type": "application/json" },
        body: output.slice(4),
      });
    });
    child.stdin.end(event.body);
  });
};
