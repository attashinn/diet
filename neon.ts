import { defineConfig } from "@neon/config/v1";

export default defineConfig({
  auth: true,
  dataApi: true,
  buckets: {
    avatars: {},
    assignments: {},
    materials: {},
  },
  functions: {
    api: {
      name: "diet-portal-api",
      source: "functions/api/index.ts",
      env: {
        ...(process.env.RESEND_API_KEY ? { RESEND_API_KEY: process.env.RESEND_API_KEY } : {}),
        ...(process.env.FROM_EMAIL ? { FROM_EMAIL: process.env.FROM_EMAIL } : {}),
      },
    },
  },
  branch: (branch) => {
    if (branch.isDefault) {
      return {};
    }
    if (!branch.exists) {
      return { ttl: "7d" };
    }
    return {};
  },
});
