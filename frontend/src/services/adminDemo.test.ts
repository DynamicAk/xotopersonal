import assert from "node:assert/strict";
import test from "node:test";
import { createDemoAdminApi } from "./adminDemo.ts";

test("the demo admin answers like the server: review moves the counts, a type change sticks, a reload starts again", async () => {
  const api = createDemoAdminApi();
  const before = (await api.listApplications()).counts;
  assert.equal(before.pending, 3);
  await api.review("demo-t-0001", { decision: "approve", reason: "Fine." });
  const after = await api.listApplications();
  assert.deepEqual([after.counts.pending, after.counts.approved], [2, 2]);
  assert.equal((await api.listApplications("approved")).items.length, 2);
  await api.setApplicantType("demo-c-0002", "therapist");
  assert.equal(((await api.listApplications()).items.find((i) => i.professional_id === "demo-c-0002") as unknown as { applicant_type: string }).applicant_type, "therapist");
  // A fresh instance is untouched: nothing is kept between page loads.
  assert.equal((await createDemoAdminApi().listApplications()).counts.pending, 3);
  assert.ok((await api.listUsers()).items.some((u) => (u as { account_status: string }).account_status === "suspended"));
});
