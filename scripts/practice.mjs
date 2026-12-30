// The practice copy of the app: this computer's own database with made-up people and money, never the live one.
//   node scripts/practice.mjs          fills the practice database again and starts the app on http://localhost:3310
// Open http://localhost:3311 to pick whose page to see. Docker must be running, with the local database of this project
// (supabase start). Google Sheets, the bots, voice and notifications are switched off here.
import { execFileSync, spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { createServerClient } from "@supabase/ssr";

const APP = 3310;
const CHOOSER = 3311;
const PASSWORD = "Phase1-Dev-Passw0rd"; // the made-up accounts of supabase/seed.sql, on this computer only
const PEOPLE = [
  ["requester", "Requester, holding cash"],
  ["fresh", "Requester, no cash"],
  ["custodian", "Custodian"],
  ["approver", "Approver"],
  ["accounting", "Accounting"],
  ["admin", "Admin"],
];

const status = execFileSync("supabase", ["status", "-o", "env"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
const read = (name) => new RegExp(`^${name}="(.*)"$`, "m").exec(status)?.[1];
const url = read("API_URL");
const anon = read("ANON_KEY");
const service = read("SERVICE_ROLE_KEY");
if (!url || !["127.0.0.1", "localhost"].includes(new URL(url).hostname) || !anon || !service) throw new Error("The practice database is not running on this computer.");

execFileSync("docker", ["exec", "-i", "supabase_db_PCFWebApp", "psql", "-q", "-U", "postgres", "-d", "postgres", "-v", "ON_ERROR_STOP=1"], { input: readFileSync(new URL("./sql/practice-fill.sql", import.meta.url)), stdio: ["pipe", "ignore", "inherit"] });

const app = spawn("node_modules/.bin/next", ["dev", "--hostname", "localhost", "--port", String(APP)], {
  stdio: "inherit",
  // these win over .env.local, which holds the live address and keys
  env: {
    ...process.env,
    PRACTICE: "1",
    NEXT_PUBLIC_SUPABASE_URL: url,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: anon,
    SUPABASE_SERVICE_ROLE_KEY: service,
    SUPABASE_DB_PASSWORD: "",
    GROQ_API_KEY: "",
    GROQ_API_KEY_2: "",
    GROKBOT_WEBHOOK_URL: "",
    GROKBOT_WEBHOOK_SECRET: "",
    NOTIFICATIONS_ENABLED: "false",
    NODE_OPTIONS: "--max-old-space-size=3072",
  },
});
const chooser = createServer(async (request, response) => {
  const who = new URL(request.url, `http://localhost:${CHOOSER}`).searchParams.get("as");
  if (!PEOPLE.some(([email]) => email === who)) {
    response.setHeader("content-type", "text/html; charset=utf-8");
    response.end(`<!doctype html><meta name="viewport" content="width=device-width"><title>Practice copy</title>
<style>body{font:16px -apple-system,sans-serif;background:#f4f4f1;color:#121614;max-width:30rem;margin:12vh auto;padding:0 1rem}h1{font-size:30px;letter-spacing:-.03em;margin:0}a{display:block;background:#fff;border-radius:1.25rem;padding:1rem 1.25rem;margin:.6rem 0;color:inherit;text-decoration:none;font-weight:600}a:hover{background:#eaeae5}p{color:#5f6561}</style>
<h1>Whose page do you want to see?</h1><p>Practice copy. The people and the money are made up.</p>${PEOPLE.map(([email, name]) => `<a href="/?as=${email}">${name}</a>`).join("")}`);
    return;
  }
  const jar = new Map();
  const client = createServerClient(url, anon, { cookies: { getAll: () => [], setAll: (list) => list.forEach((cookie) => jar.set(cookie.name, cookie.value)) } });
  const { error } = await client.auth.signInWithPassword({ email: `${who}@practice.local`, password: PASSWORD });
  if (error) {
    response.statusCode = 500;
    response.end(error.message);
    return;
  }
  // cookies are shared between the ports of localhost; the parts of the last person's session are cleared first
  const old = (request.headers.cookie ?? "").split(/;\s*/).map((part) => part.split("=")[0]).filter((name) => name.startsWith("sb-") && !jar.has(name));
  response.writeHead(302, {
    location: `http://localhost:${APP}/dashboard`,
    "set-cookie": [...old.map((name) => `${name}=; Path=/; Max-Age=0`), ...[...jar].filter(([, value]) => value).map(([name, value]) => `${name}=${encodeURIComponent(value)}; Path=/; SameSite=Lax`)],
  });
  response.end();
}).listen(CHOOSER, "localhost");

const stop = () => {
  chooser.close();
  app.kill();
  process.exit();
};
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
app.on("exit", stop);
