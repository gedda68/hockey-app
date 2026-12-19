import { describe, expect, it, vi } from "vitest";
import { writableDb } from "../helpers/writableDb";

vi.mock("@/lib/finance/clubNotices", () => ({ notifyClub: vi.fn(async () => undefined), CLUB_NOTICES_COL: "club_notices" }));

import { daysToClose, sendEntryReminders } from "@/lib/teamEntryReminders";
import { notifyClub } from "@/lib/finance/clubNotices";

const NOW = new Date("2027-02-22T02:00:00Z");

describe("entry reminders", () => {
  it("counts days to the closing date and ignores closed windows", () => {
    expect(daysToClose({ status: "open", closesAt: "2027-03-01" }, NOW)).toBe(7);
    expect(daysToClose({ status: "open", closesAt: "2027-02-23" }, NOW)).toBe(1);
    expect(daysToClose({ status: "closed", closesAt: "2027-03-01" }, NOW)).toBeNull();
    expect(daysToClose({ status: "open" }, NOW)).toBeNull();
  });

  it("reminds only clubs with no live entry, a week out", async () => {
    vi.mocked(notifyClub).mockClear();
    const db = writableDb({
      competition_entry_windows: [{ seasonCompetitionId: "sc1", associationId: "bha", status: "open", closesAt: "2027-03-01" }],
      season_competitions: [{ seasonCompetitionId: "sc1", name: "Winter", owningAssociationId: "bha" }],
      clubs: [{ id: "c1", parentAssociationId: "bha" }, { id: "c2", parentAssociationId: "bha" }],
      competition_team_entries: [{ seasonCompetitionId: "sc1", clubId: "c1", status: "submitted" }],
    });
    const r = await sendEntryReminders(db as never, NOW);
    expect(r.sent).toBe(1);
    expect(vi.mocked(notifyClub).mock.calls[0][1]).toBe("c2");
  });

  it("sends nothing on other days", async () => {
    vi.mocked(notifyClub).mockClear();
    const db = writableDb({ competition_entry_windows: [{ seasonCompetitionId: "sc1", status: "open", closesAt: "2027-03-05" }], clubs: [{ id: "c2", parentAssociationId: "bha" }] });
    expect((await sendEntryReminders(db as never, NOW)).sent).toBe(0);
  });
});
