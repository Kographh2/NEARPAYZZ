import { beforeAll, expect, it } from "vitest";
import { GET as balanceGet } from "@/app/v1/balance/route";
import { GET as transactionGet } from "@/app/v1/transactions/[id]/route";
import { POST as qrisCreate } from "@/app/v1/qris/create/route";
import { describeDb } from "./db-gate";
import {
  bootstrapDb,
  createApiKeyFor,
  createLicenseFor,
  createProjectFor,
  createUser,
  insertPendingTransaction,
} from "./helpers";

interface ErrorBody {
  error: { code: string; message: string };
}
interface CreateBody {
  data: { id: string; externalId: string; status: string };
  reused: boolean;
}

function apiRequest(path: string, key: string): Request {
  return new Request(`http://localhost${path}`, {
    headers: { authorization: `Bearer ${key}` },
  });
}

beforeAll(async () => {
  if (!process.env.TEST_DATABASE_URL) return;
  await bootstrapDb();
});

describeDb("developer API auth & isolation", () => {
  it("rejects requests when the license is expired", async () => {
    const user = await createUser();
    const { projectId } = await createProjectFor(user.userId);
    const { rawKey } = await createApiKeyFor(projectId);
    await createLicenseFor(user.userId, { status: "active", expiresInMs: -1000 });

    const response = await balanceGet(apiRequest("/v1/balance", rawKey));
    expect(response.status).toBe(403);
    const body = (await response.json()) as ErrorBody;
    expect(body.error.code).toBe("LICENSE_REQUIRED");
  });

  it("does not leak transactions across projects", async () => {
    const userA = await createUser();
    const projectA = await createProjectFor(userA.userId);
    const keyA = (await createApiKeyFor(projectA.projectId)).rawKey;
    await createLicenseFor(userA.userId);

    const userB = await createUser();
    const projectB = await createProjectFor(userB.userId);
    const keyB = (await createApiKeyFor(projectB.projectId)).rawKey;
    await createLicenseFor(userB.userId);
    const txnB = await insertPendingTransaction({
      userId: userB.userId,
      projectId: projectB.projectId,
    });

    const foreign = await transactionGet(
      apiRequest(`/v1/transactions/${txnB.transactionId}`, keyA),
      { params: Promise.resolve({ id: txnB.transactionId }) },
    );
    expect(foreign.status).toBe(404);

    const own = await transactionGet(
      apiRequest(`/v1/transactions/${txnB.transactionId}`, keyB),
      { params: Promise.resolve({ id: txnB.transactionId }) },
    );
    expect(own.status).toBe(200);
    const ownBody = (await own.json()) as { data: { id: string } };
    expect(ownBody.data.id).toBe(txnB.transactionId);
  });
});

describeDb("POST /v1/qris/create", () => {
  it("stores and replays idempotent create requests", async () => {
    const user = await createUser();
    const { projectId } = await createProjectFor(user.userId);
    const { rawKey } = await createApiKeyFor(projectId);
    await createLicenseFor(user.userId);

    const payload = {
      externalId: "order-idem-1",
      amount: 50_000,
      description: "Idempotency test",
    };
    const makeRequest = (idempotencyKey: string) =>
      new Request("http://localhost/v1/qris/create", {
        method: "POST",
        headers: {
          authorization: `Bearer ${rawKey}`,
          "content-type": "application/json",
          "idempotency-key": idempotencyKey,
        },
        body: JSON.stringify(payload),
      });

    const first = await qrisCreate(makeRequest("idem-key-0001"));
    expect(first.status).toBe(201);
    const firstBody = (await first.json()) as CreateBody;
    expect(firstBody.reused).toBe(false);
    expect(firstBody.data.status).toBe("pending");

    const replay = await qrisCreate(makeRequest("idem-key-0001"));
    expect(replay.status).toBe(201);
    const replayBody = (await replay.json()) as CreateBody;
    expect(replayBody.data.id).toBe(firstBody.data.id);

    const sameExternalId = await qrisCreate(makeRequest("idem-key-0002"));
    expect(sameExternalId.status).toBe(200);
    const reusedBody = (await sameExternalId.json()) as CreateBody;
    expect(reusedBody.reused).toBe(true);
    expect(reusedBody.data.id).toBe(firstBody.data.id);
  });

  it("rejects invalid amounts", async () => {
    const user = await createUser();
    const { projectId } = await createProjectFor(user.userId);
    const { rawKey } = await createApiKeyFor(projectId);
    await createLicenseFor(user.userId);

    const response = await qrisCreate(
      new Request("http://localhost/v1/qris/create", {
        method: "POST",
        headers: {
          authorization: `Bearer ${rawKey}`,
          "content-type": "application/json",
          "idempotency-key": "idem-key-invalid",
        },
        body: JSON.stringify({ externalId: "bad-1", amount: -5 }),
      }),
    );
    expect(response.status).toBe(400);
    const body = (await response.json()) as ErrorBody;
    expect(body.error.code).toBe("VALIDATION_ERROR");
  });
});
