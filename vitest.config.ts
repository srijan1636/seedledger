import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
    fileParallelism: false,
    testTimeout: 60000,
    env: {
      // Tests use their own database so your real data is never touched
      DATABASE_URL:
        "postgresql://postgres:postgres123@localhost:5432/seedledger_test",
    },
  },
});
