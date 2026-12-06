import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { betterAuth } from "better-auth";
import { emailOTP } from "better-auth/plugins";
import { expo } from "@better-auth/expo";
import { authDb, schema } from "@boroughbuddy/db";
import { v7 } from "uuid";
import { sendSignInCode } from "./mailer.js";

const secret = process.env.AUTH_SECRET;
if (!secret || secret.length < 32) {
  throw new Error("AUTH_SECRET must contain at least 32 characters");
}

const baseURL = process.env.AUTH_BASE_URL ?? "http://localhost:4000";
const trustedOrigins = [
  process.env.CLIENT_ORIGIN ?? "http://localhost:8081",
  "boroughbuddy://",
  "exp://",
];

export const auth = betterAuth({
  appName: "Borough Buddy",
  baseURL,
  secret,
  trustedOrigins,
  logger: { disabled: true },
  database: drizzleAdapter(authDb, {
    provider: "pg",
    schema: {
      user: schema.users,
      session: schema.sessions,
      account: schema.accounts,
      verification: schema.verifications,
    },
  }),
  emailAndPassword: { enabled: false },
  advanced: {
    database: {
      generateId: () => v7(),
    },
  },
  plugins: [
    emailOTP({
      otpLength: 6,
      expiresIn: 300,
      allowedAttempts: 3,
      async sendVerificationOTP({ email, otp, type }) {
        if (type === "sign-in") {
          await sendSignInCode(email, otp);
        }
      },
    }),
    expo(),
  ],
});
