// lib/tournaments/finalSquad.ts
// From the nominations of a finalised selection window, the players who go to the tournament: squad members in
// squad order, shadow (train-on) players left out, reserves kept and marked. Someone with no member record can't be
// entered, so they're left out too. Pure.

export interface SquadNomination { memberId?: unknown; nomineeId?: unknown; nomineeType?: unknown; nomineeName?: unknown; squadOrder?: unknown; isShadow?: unknown; isReserve?: unknown }
export interface PickedPlayer { memberId: string; name: string; isReserve: boolean }

export function pickPlayers(noms: SquadNomination[]): PickedPlayer[] {
  const seen = new Set<string>();
  return noms
    .filter((n) => n.isShadow !== true && typeof n.squadOrder === "number")
    .sort((a, b) => (a.squadOrder as number) - (b.squadOrder as number))
    .flatMap((n) => {
      const id = String(n.memberId ?? (n.nomineeType === "member" ? n.nomineeId : "") ?? "").trim();
      if (!id || seen.has(id)) return [];
      seen.add(id);
      return [{ memberId: id, name: String(n.nomineeName ?? id), isReserve: n.isReserve === true }];
    });
}
