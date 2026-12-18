// lib/member/menuFacts.ts — decides whether a plain member's own pages (appointments, meetings, injuries, incidents)
// are worth showing: only when there is something in them for that person.
import type { Db } from "mongodb";
import { childrenOf } from "@/lib/access/guardians";
import { audienceRefs } from "@/lib/meetings/server";
import { invitedMeetings } from "@/lib/meetings/audience";
import type { MenuFacts } from "@/lib/member/menuFactsRules";

export async function menuFacts(db: Db, session: { clubId?: string | null; associationId?: string | null }, me: string): Promise<MenuFacts> {
  const member = await db.collection("members").findOne({ memberId: me }, { projection: { roleHoldings: 1, membership: 1, clubId: 1 } });
  const holdings = Array.isArray(member?.roleHoldings) ? member!.roleHoldings.length : 0;
  const kids = (await childrenOf(db, me)).map((k) => String(k.memberId));
  const [invite, injury, incident, meetings] = await Promise.all([
    holdings ? null : db.collection("role_appointments").findOne({ memberId: me }, { projection: { _id: 1 } }),
    db.collection("member_injuries").findOne({ memberId: { $in: [me, ...kids] } }, { projection: { _id: 1 } }),
    db.collection("club_incidents").findOne({ reportedBy: me }, { projection: { _id: 1 } }),
    member ? audienceRefs(db, member as never, session).then((refs) => invitedMeetings(db, refs)) : Promise.resolve([]),
  ]);
  return { appointments: holdings > 0 || !!invite, meetings: meetings.length > 0, injuries: !!injury, incidents: !!incident };
}
