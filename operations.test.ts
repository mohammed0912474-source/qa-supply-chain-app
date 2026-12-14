import { describe, expect, it } from "vitest";

import {
  completedMonthlyRecords,
  filterSectionRecords,
  SAMPLE_RECORDS,
  sectionMetrics,
  allContainersReleased,
  type SupplyRecord,
} from "./operations";

describe("QA Supply Chain operations", () => {
  it("excludes in-progress records from section analytics", () => {
    const metrics = sectionMetrics(SAMPLE_RECORDS, "trucks");

    expect(metrics.operations).toBe(1);
    expect(metrics.quantity).toBe(650);
    expect(metrics.processed).toBe(638);
    expect(metrics.nc).toBe(8);
    expect(metrics.loss).toBe(4);
  });

  it("counts containers from the explicit container count field", () => {
    const metrics = sectionMetrics(SAMPLE_RECORDS, "shipments");

    expect(metrics.operations).toBe(2);
    expect(metrics.containers).toBe(10);
    expect(metrics.quantity).toBe(2240);
  });

  it("keeps processed quantity independent from NC quantity", () => {
    const record: SupplyRecord = {
      ...SAMPLE_RECORDS[0],
      id: "test-nc",
      reference: "BL-NC-TEST",
      quantity: 100,
      processedQuantity: 88,
      ncQuantity: 12,
      lossQuantity: 0,
    };
    const metrics = sectionMetrics([record], "shipments");

    expect(metrics.processed).toBe(88);
    expect(metrics.nc).toBe(12);
    expect(metrics.processingRate).toBe(88);
  });

  it("filters trucks by vehicle number or product and month", () => {
    const records = filterSectionRecords(SAMPLE_RECORDS, {
      section: "trucks",
      query: "4521",
      month: "2026-10",
    });

    expect(records.map((record) => record.reference)).toEqual(["TR-1024"]);
  });

  it("filters reback by product and containers by container number", () => {
    const reback = filterSectionRecords(SAMPLE_RECORDS, {
      section: "reback",
      query: "طبية",
      month: "2026-10",
    });
    const containers = filterSectionRecords(SAMPLE_RECORDS, {
      section: "containers",
      query: "MSCU 8031",
      month: "2026-10",
    });

    expect(reback.map((record) => record.reference)).toEqual(["NC-440"]);
    expect(containers.map((record) => record.reference)).toEqual(["CNT-8031"]);
  });

  it("returns only completed records for the selected monthly file", () => {
    const monthRecords = completedMonthlyRecords(SAMPLE_RECORDS, "2026-10");

    expect(monthRecords).toHaveLength(6);
    expect(monthRecords.some((record) => record.reference === "TR-1023")).toBe(false);
  });

  it("excludes completed but unapproved records from analytics", () => {
    const pendingApproval = { ...SAMPLE_RECORDS[0], id: "pending-approval", approved: false };
    expect(sectionMetrics([pendingApproval], "shipments").operations).toBe(0);
  });

  it("requires every container to be released before a bill is released", () => {
    const record = { ...SAMPLE_RECORDS[0], containers: [
      { id: "c1", containerNo: "A", quantity: 10, released: true },
      { id: "c2", containerNo: "B", quantity: 20, released: false },
    ], released: false };
    expect(allContainersReleased(record)).toBe(false);
    expect(allContainersReleased({ ...record, containers: record.containers.map((container) => ({ ...container, released: true })) })).toBe(true);
  });
});
