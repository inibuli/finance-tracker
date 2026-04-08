import { afterEach, describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../app.js";
import { createTestRepository } from "../db.js";

const clientKey = "test-workspace";

function api(app) {
  return {
    get(path) {
      return request(app).get(path).set("x-client-key", clientKey);
    },
    post(path) {
      return request(app).post(path).set("x-client-key", clientKey);
    },
    put(path) {
      return request(app).put(path).set("x-client-key", clientKey);
    },
    patch(path) {
      return request(app).patch(path).set("x-client-key", clientKey);
    },
    delete(path) {
      return request(app).delete(path).set("x-client-key", clientKey);
    },
  };
}

function setup() {
  const repository = createTestRepository();
  const { app } = createApp({ repository });
  return { app, repository };
}

describe("Finance Tracker API", () => {
  let currentRepository;

  afterEach(async () => {
    await currentRepository?.close();
    currentRepository = null;
  });

  it("returns workspace bootstrap data", async () => {
    const { app, repository } = setup();
    currentRepository = repository;

    const response = await api(app).get("/api/bootstrap");

    expect(response.status).toBe(200);
    expect(response.body.transactions).toEqual([]);
    expect(response.body.categories.length).toBeGreaterThan(0);
    expect(response.body.telegram.connected).toBe(false);
    expect(response.body.telegram.linkCode).toMatch(/^FT-/);
  });

  it("creates and deletes a transaction", async () => {
    const { app, repository } = setup();
    currentRepository = repository;

    const createResponse = await api(app).post("/api/transactions").send({
      amount: 45000,
      type: "expense",
      category: "Makanan",
      date: "2026-04-08",
      note: "Makan siang",
      source: "manual",
    });

    expect(createResponse.status).toBe(201);
    expect(createResponse.body.transaction.category).toBe("Makanan");

    const deleteResponse = await api(app).delete(`/api/transactions/${createResponse.body.transaction.id}`);
    expect(deleteResponse.status).toBe(204);
  });

  it("updates telegram settings", async () => {
    const { app, repository } = setup();
    currentRepository = repository;

    const response = await api(app).patch("/api/telegram").send({
      dailyDigest: false,
      monthlySummary: true,
    });

    expect(response.status).toBe(200);
    expect(response.body.telegram.dailyDigest).toBe(false);
    expect(response.body.telegram.monthlySummary).toBe(true);
  });

  it("extracts an OCR draft from uploaded receipt", async () => {
    const { app, repository } = setup();
    currentRepository = repository;

    const response = await request(app)
      .post("/api/ocr/extract")
      .set("x-client-key", clientKey)
      .attach("receipt", Buffer.from("fake-image"), "warung-makanan-125000.jpg");

    expect(response.status).toBe(201);
    expect(response.body.draft.merchant).toContain("Warung");
    expect(response.body.draft.total).toBe(125000);
  });

  it("links telegram and stores chat transactions", async () => {
    const { app, repository } = setup();
    currentRepository = repository;

    const bootstrap = await api(app).get("/api/bootstrap");
    const linkCode = bootstrap.body.telegram.linkCode;

    const startResponse = await request(app)
      .post("/api/telegram/webhook")
      .send({
        message: {
          text: `/start ${linkCode}`,
          chat: { id: 12345 },
          from: { first_name: "Test", username: "tester" },
        },
      });

    expect(startResponse.status).toBe(200);

    const transactionResponse = await request(app)
      .post("/api/telegram/webhook")
      .send({
        message: {
          text: "parkir 5000",
          chat: { id: 12345 },
          from: { first_name: "Test", username: "tester" },
        },
      });

    expect(transactionResponse.status).toBe(200);

    const latestBootstrap = await api(app).get("/api/bootstrap");
    expect(latestBootstrap.body.telegram.connected).toBe(true);
    expect(latestBootstrap.body.transactions.length).toBe(1);
    expect(latestBootstrap.body.transactions[0].source).toBe("telegram");
  });
});
