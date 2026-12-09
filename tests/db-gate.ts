import { describe } from "vitest";

export const hasTestDatabase = Boolean(process.env.TEST_DATABASE_URL);
export const describeDb = hasTestDatabase ? describe : describe.skip;
