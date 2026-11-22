import { NextRequest, NextResponse } from "next/server";
import { apiError, getActor, HttpError, isDevAuthEnabled } from "@/lib/auth";

export async function GET(request: NextRequest) {
  let dbUser;
  try {
    dbUser = await getActor(request);
  } catch (error) {
    if (error instanceof HttpError && error.status === 401)
      return NextResponse.json({ user: null }, { status: 401 });
    return apiError(error);
  }

  const isSuperAdmin = dbUser.isSuperAdmin;
  const selectorType =
    dbUser.selectorType ?? dbUser.eventSelectors.find((s) => s.isActive)?.selectorType;

  let role: "SUPER_ADMIN" | "SELECTOR_RH" | "SELECTOR_TECHNIQUE" =
    "SELECTOR_TECHNIQUE";
  let roleTitle = "Sélecteur Dev";
  let roleSubtitle = "Évaluation technique & compétences";
  let badgeLabel = "Sélecteur Dev";

  if (isSuperAdmin) {
    role = "SUPER_ADMIN";
    roleTitle = "Admin";
    roleSubtitle = "Supervision globale & Gestion des événements";
    badgeLabel = "Admin";
  } else if (selectorType === "RH") {
    role = "SELECTOR_RH";
    roleTitle = "Sélecteur RH";
    roleSubtitle = "Évaluation des profils & soft skills";
    badgeLabel = "Sélecteur RH";
  }

  return NextResponse.json({
    canSwitchRole: isDevAuthEnabled(),
    user: {
      id: String(dbUser.id),
      name: dbUser.fullName || dbUser.email,
      email: dbUser.email,
      role,
      roleTitle,
      roleSubtitle,
      badgeLabel,
      isSuperAdmin,
    },
  });
}
