// lib/training/people.ts — invented people for the training site. Deterministic, so a reset gives the same cast.
// Nobody here is real: names are made up, emails end in .invalid (which can never be delivered), phone numbers are in the
// reserved fictional range.

type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

const FIRST_F = ["Ava", "Isla", "Mia", "Zoe", "Ruby", "Chloe", "Grace", "Lucy", "Ella", "Hannah", "Sophie", "Matilda", "Imogen", "Poppy", "Tess"];
const FIRST_M = ["Noah", "Leo", "Jack", "Oscar", "Liam", "Ethan", "Henry", "Archie", "Max", "Lachlan", "Tom", "Finn", "Harry", "Sam", "Cooper"];
const LAST = ["Anderson", "Bennett", "Carter", "Dawson", "Ellis", "Fraser", "Gordon", "Hughes", "Irving", "Jensen", "Kerr", "Lowe", "Mason", "Nolan", "Owens", "Parker", "Quinn", "Reid", "Stone", "Turner", "Vale", "Walsh", "Young"];

function rng(seed: string) {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  let a = h >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

export interface TrainingClub { id: string; name?: string }
export interface PeopleOptions { adultsPerClub?: number; familiesPerClub?: number; now?: Date }

const pad = (n: number) => String(n).padStart(2, "0");
const dobFor = (now: Date, ageYears: number, r: () => number) => `${now.getUTCFullYear() - ageYears}-${pad(1 + Math.floor(r() * 12))}-${pad(1 + Math.floor(r() * 28))}`;

/**
 * Adults (players) and families (a parent with one or two children) for each club. Children are linked to their parent as
 * guardian, with a shared family id, so consent, nominations and the draft's family rules can all be practised.
 */
export function buildPeople(clubs: TrainingClub[], o: PeopleOptions = {}): Doc[] {
  const adults = o.adultsPerClub ?? 24, families = o.familiesPerClub ?? 6, now = o.now ?? new Date();
  const out: Doc[] = [];
  const stamp = now.toISOString();
  for (const club of clubs) {
    const r = rng(`train-${club.id}`);
    const tag = club.id.replace(/[^a-z0-9]/gi, "").slice(0, 8).toUpperCase();
    let n = 0;
    const person = (age: number, memberId: string, extra: Doc = {}): Doc => {
      const female = r() < 0.5;
      const first = (female ? FIRST_F : FIRST_M)[Math.floor(r() * 15)];
      const last = LAST[Math.floor(r() * LAST.length)];
      n++;
      return {
        memberId,
        personalInfo: { firstName: first, lastName: last, displayName: `${first} ${last}`, dateOfBirth: dobFor(now, age, r), gender: female ? "female" : "male" },
        contact: { email: `${first}.${last}.${tag}${n}@training.invalid`.toLowerCase(), mobile: `04${pad(Math.floor(r() * 100))}${String(Math.floor(r() * 1e6)).padStart(6, "0")}`.replace(/^04(\d{2})/, "0400") },
        membership: { clubId: club.id, status: "Active", memberNumber: memberId, joinDate: stamp.slice(0, 10) },
        clubId: club.id, status: "active", training: true, createdAt: stamp, updatedAt: stamp, ...extra,
      };
    };
    for (let i = 0; i < adults; i++) out.push(person(20 + Math.floor(r() * 26), `TRN-${tag}-A${pad(i + 1)}`));
    for (let f = 0; f < families; f++) {
      const familyId = `fam-trn-${tag}-${pad(f + 1)}`;
      const parent = person(34 + Math.floor(r() * 14), `TRN-${tag}-P${pad(f + 1)}`, { family: { familyId, isPrimaryContact: true } });
      out.push(parent);
      const kids = 1 + Math.floor(r() * 2);
      for (let k = 0; k < kids; k++) {
        const kid = person(8 + Math.floor(r() * 9), `TRN-${tag}-C${pad(f + 1)}${k + 1}`, { family: { familyId, isPrimaryContact: false } });
        kid.personalInfo.lastName = parent.personalInfo.lastName;
        kid.personalInfo.displayName = `${kid.personalInfo.firstName} ${parent.personalInfo.lastName}`;
        kid.personalInfo.relatedMembers = [{ memberId: parent.memberId, relationshipType: "Parent" }];
        out.push(kid);
      }
    }
  }
  return out;
}
