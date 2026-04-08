import { afterEach, describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../app.js";
import { createTestRepository } from "../db.js";

function setup() {
  const repository = createTestRepository();
  const { app } = createApp({ repository });
  return { app, repository };
}

describe("Finance Tracker API", () => {
  let currentRepository;

  afterEach(() => {
    currentRepository?.close();
    currentRepository = null;
  });

  it("returns bootstrap data", async () => {
    const { app, repository } = setup();
    currentRepository = repository;

    const response = await request(app).get("/api/bootstrap");

    expect(response.status).toBe(200);
    expect(response.body.transactions.length).toBeGreaterThan(0);
    expect(response.body.categories.length).toBeGreaterThan(0);
    expect(response.body.telegram.connected).toBe(true);
  });

  it("creates and deletes a transaction", async () => {
    const { app, repository } = setup();
    currentRepository = repository;

    const createResponse = await request(app).post("/api/transactions").send({
      amount: 45000,
      type: "expense",
      category: "Makanan",
      date: "2026-04-08",
      note: "Makan siang",
      source: "manual",
    });

    expect(createResponse.status).toBe(201);
    expect(createResponse.body.transaction.category).toBe("Makanan");

    const deleteResponse = await request(app).delete(`/api/transactions/${createResponse.body.transaction.id}`);
    expect(deleteResponse.status).toBe(204);
  });

  it("updates telegram settings", async () => {
    const { app, repository } = setup();
    currentRepository = repository;

    const response = await request(app).patch("/api/telegram").send({
      connected: false,
      dailyDigest: false,
      monthlySummary: true,
    });

    expect(response.status).toBe(200);
    expect(response.body.telegram.connected).toBe(false);
    expect(response.body.telegram.dailyDigest).toBe(false);
    expect(response.body.telegram.monthlySummary).toBe(true);
  });

  it("extracts an OCR draft from uploaded receipt", async () => {
    const { app, repository } = setup();
    currentRepository = repository;

    const response = await request(app)
      .post("/api/ocr/extract")
      .attach("receipt", Buffer.from("fake-image"), "warung-makanan-125000.jpg");

    expect(response.status).toBe(201);
    expect(response.body.draft.merchant).toContain("Warung");
    expect(response.body.draft.total).toBe(125000);
  });
});
