import nodemailer from "nodemailer";

const host = process.env.SMTP_HOST ?? "localhost";
const port = Number(process.env.SMTP_PORT ?? 1025);
const secure = process.env.SMTP_SECURE === "true";
const from =
  process.env.SMTP_FROM ?? "Borough Buddy <hello@boroughbuddy.local>";

const transport = nodemailer.createTransport({
  host,
  port,
  secure,
});

export async function sendSignInCode(
  email: string,
  code: string,
): Promise<void> {
  await transport.sendMail({
    from,
    to: email,
    subject: "Your Borough Buddy sign-in code",
    text:
      "Your sign-in code is " +
      code +
      ". It expires in 5 minutes. If you did not request it, you can ignore this email.",
    html:
      '<p>Your Borough Buddy sign-in code is:</p><p style="font-size:28px;font-weight:700;letter-spacing:8px">' +
      code +
      "</p><p>It expires in 5 minutes. If you did not request it, you can ignore this email.</p>",
  });
}
