// @vitest-environment node
/**
 * Issue #7523 — SupraTik is the ONE scheduler: the SupraTik page
 * carries the feeds filter ("all feeds") and the bulk buttons
 * ("pause all feeds", "run all feeds"). Feed jobs are schedulable
 * from one and only one place: SupraTik. The per-job Run Now button
 * is immediate execution, not a schedule — it stays on the single
 * job page; every schedule control lives only in SupraTik.
 *
 * This pin covers the classification the filter and the bulk
 * scopes read: a `runPipelineJobSchedule` row whose payload names
 * one of the 13 seeded feed jobs classifies as `feeds`, so the
 * filter shows it and the bulk pause / resume / trigger scopes
 * select it. A retired job id, a non-feed job, and a row with no
 * job id never classify as feeds; delayed still wins as queued.
 */
import { describe, expect, it } from "vitest";
import {
  classifyScheduleKind,
  countSchedulesByKind,
} from "../src/services/scheduleKinds";
import { isBulkScheduleScope } from "../src/services/unifiedScheduleManagement";
import {
  FEED_JOB_IDS,
  FEED_SCHEDULE_FILTER_ID,
  FEED_SCHEDULE_FILTER_LABEL,
  isFeedJobSchedule,
} from "@supra/tik";
import { SCHEDULE_LIST_FILTER_LABELS } from "../src/config/scheduleListModes";

describe("SupraTik feed schedules (#7523)", () => {
  it("names the feeds filter id and label", () => {
    expect(FEED_SCHEDULE_FILTER_ID).toBe("feeds");
    expect(FEED_SCHEDULE_FILTER_LABEL).toBe("Feeds");
    expect(SCHEDULE_LIST_FILTER_LABELS.feeds).toBe("Feeds");
  });

  it("the seeded feed list is exactly the 13 parameterized jobs", () => {
    expect(FEED_JOB_IDS).toHaveLength(13);
    for (const jobId of FEED_JOB_IDS) {
      expect(isFeedJobSchedule(jobId)).toBe(true);
    }
    expect(isFeedJobSchedule("supraflo-seeding")).toBe(false);
  });

  it("a pipeline-job schedule for a feed job classifies as feeds", () => {
    for (const jobId of FEED_JOB_IDS) {
      expect(
        classifyScheduleKind({
          callback: "runPipelineJobSchedule",
          payload: { jobId },
        }),
      ).toBe("feeds");
    }
  });

  it("a retired or non-feed job never classifies as feeds", () => {
    expect(
      classifyScheduleKind({
        callback: "runPipelineJobSchedule",
        payload: { jobId: "yahoo-sp500-quotes" },
      }),
    ).toBe("other");
    expect(
      classifyScheduleKind({
        callback: "runPipelineJobSchedule",
        payload: { jobId: "autonomousMarketScreen" },
      }),
    ).toBe("other");
    expect(classifyScheduleKind({ callback: "runPipelineJobSchedule" })).toBe(
      "other",
    );
    expect(
      classifyScheduleKind({
        callback: "runPipelineJobSchedule",
        payload: {},
      }),
    ).toBe("other");
  });

  it("delayed still wins as queued, even for a feed job", () => {
    expect(
      classifyScheduleKind({
        callback: "runPipelineJobSchedule",
        type: "delayed",
        payload: { jobId: FEED_JOB_IDS[0] },
      }),
    ).toBe("queued");
  });

  it("counts feed schedules under feeds, and feeds is a bulk scope", () => {
    const counts = countSchedulesByKind([
      { callback: "runPipelineJobSchedule", payload: { jobId: FEED_JOB_IDS[0] } },
      { callback: "runPipelineJobSchedule", payload: { jobId: FEED_JOB_IDS[1] } },
      { callback: "autonomousMarketScreen" },
    ]);
    expect(counts.feeds).toBe(2);
    expect(counts.stocks).toBe(1);
    expect(isBulkScheduleScope("feeds")).toBe(true);
    expect(isBulkScheduleScope("bogus")).toBe(false);
  });
});
