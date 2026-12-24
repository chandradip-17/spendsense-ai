/**
 * A stand-in for a Neon branch, so accounts can be tested without a real one.
 * Sign-in is the real Better Auth library, which Neon Auth is built on. The
 * database runs the real migration. Only for tests: emailed codes are readable
 * at /codes, and everything is forgotten when it stops.
 */
import { createServer } from "node:http";
import { betterAuth } from "better-auth";
import { memoryAdapter } from "better-auth/adapters/memory";
import { toNodeHandler } from "better-auth/node";
import { emailOTP, jwt } from "better-auth/plugins";
import { createDatabase } from "./database.mjs";

const PORT = Number(process.env.NEON_PORT) || 3311;
const APP = process.env.APP_ORIGIN || "http://localhost:3310";

const db = await createDatabase();
const codes = new Map();

const auth = betterAuth({
  baseURL: `http://localhost:${PORT}`,
  basePath: "/neondb/auth",
  secret: "only-for-tests-only-for-tests-only-for-tests",
  database: memoryAdapter({ user: [], session: [], account: [], verification: [], jwks: [] }),
  trustedOrigins: [APP],
  rateLimit: { enabled: false },
  telemetry: { enabled: false },
  advanced: { cookiePrefix: "neon-auth", useSecureCookies: true, database: { generateId: () => crypto.randomUUID() } },
  emailAndPassword: { enabled: true, requireEmailVerification: true, revokeSessionsOnPasswordReset: true },
  emailVerification: { sendOnSignUp: true, sendOnSignIn: true, autoSignInAfterVerification: true },
  databaseHooks: {
    user: {
      create: {
        after: async (user) => {
          await db.query('insert into neon_auth."user" (id) values ($1)', [user.id]);
        },
      },
    },
  },
  plugins: [
    emailOTP({
      overrideDefaultEmailVerification: true,
      sendVerificationOTP: async ({ email, otp }) => {
        codes.set(email, otp);
      },
    }),
    jwt({ jwt: { definePayload: () => ({ role: "authenticated" }) } }),
  ],
});
const authHandler = toNodeHandler(auth);

/** Calls a database function as the token's user, the way the Data API does. */
async function rpc(name, token, args) {
  const { payload } = await auth.api.verifyJWT({ body: { token } });
  if (!payload) return [401, { code: "PGRST301", message: "Invalid token" }];
  if (!/^\w+$/.test(name) || !Object.keys(args).every((k) => /^\w+$/.test(k))) return [404, { code: "PGRST202", message: "No such function" }];
  const values = Object.values(args).map((v) => (typeof v === "object" ? JSON.stringify(v) : v));
  const params = Object.keys(args).map((k, i) => `${k} => $${i + 1}`);
  try {
    const result = await db.transaction(async (tx) => {
      await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify(payload)]);
      await tx.exec("set local role authenticated");
      return (await tx.query(`select public.${name}(${params.join(", ")}) as result`, values)).rows[0].result;
    });
    return result === "" ? [204] : [200, result];
  } catch (error) {
    return [400, { code: error.code ?? "XX000", message: error.message }];
  }
}

createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  const send = (status, body) => {
    res.writeHead(status, { "Content-Type": "application/json" });
    res.end(status === 204 ? undefined : JSON.stringify(body));
  };
  if (url.pathname.startsWith("/neondb/auth/")) return authHandler(req, res);
  if (url.pathname === "/codes") return send(200, codes.get(url.searchParams.get("email")) ?? null);
  const name = url.pathname.match(/^\/neondb\/rest\/v1\/rpc\/(\w+)$/)?.[1];
  if (!name || req.method !== "POST") return send(404, { message: "Not found" });
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const token = req.headers.authorization?.replace(/^Bearer /, "");
  if (!token) return send(401, { code: "PGRST302", message: "Missing token" });
  send(...(await rpc(name, token, JSON.parse(Buffer.concat(chunks).toString()))));
}).listen(PORT, () => console.log(`Neon stand-in on http://localhost:${PORT}`));
