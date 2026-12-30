import { spawn } from "node:child_process";

const args = process.argv.slice(2);

if (
  process.env.NODE_ENV === "production" ||
  process.env.VERCEL === "1" ||
  Boolean(process.env.VERCEL_ENV)
) {
  console.error(
    "Refusing to start local 127.0.0.1 dev server in production or hosted environments.",
  );
  process.exit(1);
}

for (let i = 0; i < args.length; i += 1) {
  const arg = args[i] ?? "";
  if (
    arg === "-H" ||
    arg === "--hostname" ||
    arg.startsWith("-H=") ||
    arg.startsWith("--hostname=")
  ) {
    const val = arg.includes("=") ? arg.split("=")[1] : args[i + 1];
    if (val !== "127.0.0.1") {
      console.error(
        "Local testing dev server must stay bound strictly to 127.0.0.1 (LAN/0.0.0.0 binding is disallowed).",
      );
      process.exit(1);
    }
  }
}

const nextBin =
  process.platform === "win32"
    ? "node_modules\\.bin\\next.cmd"
    : "node_modules/.bin/next";

const child = spawn(
  nextBin,
  ["dev", "-H", "127.0.0.1", "--turbopack", ...args],
  {
    stdio: "inherit",
    env: {
      ...process.env,
      IBGF_LOCAL_BIND_HOST: "127.0.0.1",
    },
  },
);

child.on("exit", (code, signal) => {
  if (signal) {
    process.kill(process.pid, signal);
    return;
  }
  process.exit(code ?? 0);
});
