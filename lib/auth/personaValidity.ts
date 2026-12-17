// lib/auth/personaValidity.ts
// A role can only be held at certain levels (an association administrator at an association, not at a club). A login may
// carry a role at a level it does not belong to (a demo account, an old assignment); offering it in the switcher
// only confuses ("Association Admin — Allstars Hockey Club"). It is dropped when the same role is also held at a level
// where it does belong; otherwise it is kept so the person is never left with no role.
import { ROLE_DEFINITIONS, type UserRole } from "@/lib/types/roles";

export function dropMisplacedPersonas<T extends { role: string; scopeType: string }>(options: T[]): T[] {
  const fits = (o: T) => {
    const def = ROLE_DEFINITIONS[o.role as UserRole];
    return !def || (def.scopeTypes as string[]).includes(o.scopeType);
  };
  return options.filter((o) => fits(o) || !options.some((p) => p.role === o.role && fits(p)));
}
