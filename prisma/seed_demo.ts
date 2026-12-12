import "dotenv/config";
import { prisma } from "../src/lib/prisma";
import { distributeAssignments } from "../src/lib/assignments";
// Demo data uses the historical normalized keys; real events choose among their CSV headers.
const DEMO_FIELDS = {
  RH: ["nom", "prenom", "education", "motivation", "disponibilite", "souhait", "cvUrl"],
  Technique: ["nom", "prenom", "education", "competences", "bio", "githubUrl", "projets"],
};

/**
 * SEED DEMO — jeu de données volontairement varié pour tester TOUTES les
 * fonctionnalités du cahier des charges (3+3 évaluations, pénurie de
 * sélecteurs, quota atteint, événement clôturé, cas limites de contenu…).
 *
 * Additif et idempotent : ne touche pas aux données existantes, ne crée
 * que des événements dont le nom commence par "DEMO". Dev uniquement.
 */

// PRNG déterministe : mêmes données à chaque exécution
let state = 20261125;
const rand = () => ((state = (state * 1664525 + 1013904223) % 4294967296) / 4294967296);
const pick = <T,>(items: T[]) => items[Math.floor(rand() * items.length)];
const daysAgo = (days: number, hours = 0) => new Date(Date.now() - days * 86400000 - hours * 3600000);

const PRENOMS = ["Amel", "Nadir", "Lyes", "Meriem", "Anis", "Dounia", "Ilyes", "Katia", "Sami", "Rania", "Tarek", "Selma", "Yanis", "Nour", "Oussama", "Hanane", "Fares", "Camélia", "Zakaria", "Lamia", "Bilal", "Asma", "Redouane", "Imane", "Adel"];
const NOMS = ["Benali", "Khelifi", "Mebarki", "Saadi", "Cherif", "Boukhalfa", "Hamdi", "Lounis", "Zerrouki", "Merabet", "Djellal", "Bouzid", "Rahmani", "Taleb", "Ouali", "Messaoudi", "Aggoun", "Chaoui", "Bensalem", "Kaddour"];
const ECOLES = ["ESI", "USTHB", "ENP", "Univ Alger 1", "Univ Blida", "ESTIN Béjaïa", "ENSIA", "USTO Oran"];
const SKILLS = ["TypeScript", "React", "Next.js", "Node.js", "Python", "Django", "Go", "Rust", "Java", "Spring", "PostgreSQL", "MongoDB", "Docker", "Kubernetes", "Flutter", "Figma", "Linux", "C++", "Machine Learning", "Cybersécurité"];
const MOTIVATIONS = [
  "Je souhaite rejoindre ETIC pour progresser aux côtés de profils passionnés et contribuer à des projets concrets.",
  "Le club m'a aidé à découvrir le développement ; je veux maintenant transmettre à mon tour.",
  "Après deux hackathons, j'ai compris que l'on apprend le plus en équipe. ETIC est l'endroit idéal.",
  "Je veux organiser des ateliers et monter en compétence sur le cloud et le DevOps.",
  "Curieux et disponible, j'aimerais m'impliquer dans l'organisation d'événements techniques.",
];
const EXPERIENCES = ["Stage 2 mois en développement web", "Aucune expérience professionnelle, projets personnels", "Freelance (3 sites vitrines)", "Membre d'un club scientifique pendant 2 ans", "Vice-président d'une association étudiante"];
const REPONSES_TECH = [
  "Un index B-tree accélère les recherches par plage ; un hash index uniquement l'égalité.",
  "Je séparerais le service en deux modules et ajouterais une file de messages pour découpler les écritures.",
  "useMemo évite de recalculer une valeur coûteuse tant que ses dépendances ne changent pas.",
  "Je ne sais pas répondre précisément, mais j'investiguerais avec le profiler.",
  "Docker isole l'application et ses dépendances ; une VM virtualise tout un système.",
];

const decisionPool = ["accepter", "accepter", "accepter", "rejeter", "rejeter", "en_attente"] as const;
type Decision = (typeof decisionPool)[number];

function candidateData(i: number, event: string) {
  const prenom = PRENOMS[i % PRENOMS.length];
  const nom = NOMS[(i * 7 + 3) % NOMS.length];
  const slug = `${prenom}.${nom}`.toLowerCase().normalize("NFD").replace(/[^a-z.]/g, "");
  const skills = [...new Set(Array.from({ length: 3 + Math.floor(rand() * 4) }, () => pick(SKILLS)))];
  return {
    prenom, nom,
    email: `${slug}.${event}${i}@demo.dz`,
    telephone: i % 9 === 4 ? null : `+213 5${Math.floor(rand() * 9)}${Math.floor(1000000 + rand() * 8999999)}`,
    extraData: {
      education: `${pick(ECOLES)} - ${pick(["L2", "L3", "M1", "1CS", "2CS"])} Informatique`,
      bio: `Étudiant(e) passionné(e) par ${skills[0]} et ${skills[1] ?? "le web"}.`,
      competences: skills,
      cvUrl: `https://example.com/cv/${slug}.pdf`,
      githubUrl: `https://github.com/${slug.replace(".", "-")}`,
      motivation: pick(MOTIVATIONS),
      experience: pick(EXPERIENCES),
      disponibilite: pick(["Soirs et week-ends", "Week-ends uniquement", "Totalement disponible", "Disponible après les examens"]),
      souhait: pick(["Organisation", "Formation", "Communication", "Développement"]),
      reponses_techniques: pick(REPONSES_TECH),
      projets: i % 3 === 0 ? [] : [{ title: `Projet ${pick(["Atlas", "Nova", "Helios", "Kite"])}`, description: `Application ${pick(["web", "mobile", "CLI"])} utilisant ${skills[0]}.`, tags: skills.slice(0, 2) }],
    } as Record<string, unknown>,
  };
}

// Cas limites : contenu hostile, vide, très long, caractères spéciaux…
const EDGE_CASES: Array<{ prenom: string; nom: string; email: string; telephone: string | null; extraData: Record<string, unknown> }> = [
  { prenom: "Zoé", nom: "<script>alert(1)</script>", email: "xss.test@demo.dz", telephone: null, extraData: { bio: "<img src=x onerror=alert(1)>", cvUrl: "javascript:alert(1)", githubUrl: "not a url" } },
  { prenom: "Élodie-Marie", nom: "N'Guyen Ép. Dupont", email: "unicode.test@demo.dz", telephone: "+213 (0) 550-00-00-00", extraData: { education: "École Nationale Supérieure d'Informatique — Cycle supérieur, spécialité « Systèmes d'Information et Technologies du Web »" } },
  { prenom: "Sans", nom: "Données", email: "empty.extra@demo.dz", telephone: null, extraData: {} },
  { prenom: "Texte", nom: "Très-Long", email: "long.text@demo.dz", telephone: "0555000000", extraData: { bio: "Lorem ipsum dolor sit amet. ".repeat(120), motivation: "Très longue motivation. ".repeat(80), competences: Array.from({ length: 40 }, (_, i) => `Skill${i}`) } },
  { prenom: "Projets", nom: "EnTexte", email: "projects.string@demo.dz", telephone: null, extraData: { projets: "Projet A: site e-commerce; Projet B: bot Discord", competences: "React, Node, SQL" } },
  { prenom: "Colonnes", nom: "Inconnues", email: "custom.columns@demo.dz", telephone: null, extraData: { question_1_pourquoi_etic: "Pour apprendre.", taille_tshirt: "L", wilaya: "Béjaïa", __proto__x: "ok" } },
];

async function ensureUser(email: string, fullName: string, selectorType: "RH" | "Technique" | null, isActive = true) {
  return prisma.user.upsert({
    where: { email },
    update: { fullName, isActive },
    create: { email, fullName, isActive, isSuperAdmin: false, selectorType },
  });
}

async function createEvent(admin: string, data: {
  name: string; description: string | null; quota: number; rh: number; tech: number; sheet?: string | null; createdDaysAgo: number;
}) {
  const event = await prisma.event.create({ data: {
    name: data.name, description: data.description, quotaParticipants: data.quota, nbEvalRh: data.rh, nbEvalTechnique: data.tech,
    googleSheetUrl: data.sheet ?? null, createdBy: admin, createdAt: daysAgo(data.createdDaysAgo),
  } });
  for (const selectorType of ["RH", "Technique"] as const)
    await prisma.eventFieldVisibility.createMany({ data: DEMO_FIELDS[selectorType].map((fieldName) => ({ eventId: event.id, selectorType, fieldName })) });
  await prisma.log.create({ data: { userId: admin, action: "CREATE_EVENT", entityType: "Event", entityId: event.id, createdAt: daysAgo(data.createdDaysAgo) } });
  return event;
}

async function addSelectors(admin: string, eventId: string, list: Array<{ userId: string; type: "RH" | "Technique"; cap: number; active?: boolean }>) {
  for (const s of list) {
    const row = await prisma.eventSelector.create({ data: { eventId, userId: s.userId, selectorType: s.type, targetCandidates: s.cap, isActive: s.active ?? true, addedBy: admin } });
    await prisma.log.create({ data: { userId: admin, action: "CREATE_SELECTOR", entityType: "EventSelector", entityId: row.id, details: { eventId, selectorType: s.type, targetCandidates: s.cap } } });
  }
}

async function importCandidates(admin: string, eventId: string, filename: string, rows: ReturnType<typeof candidateData>[], skipEvery = 0) {
  const columns = ["nom", "prenom", "email", "telephone", "education", "bio", "competences", "cv_url", "github_url", "motivation", "experience"];
  const batch = await prisma.importBatch.create({ data: { eventId, filename, importedBy: admin, columns, importedAt: daysAgo(6) } });
  let csvRow = 0, source = 1; // l'en-tête = 1 ; des lignes rejetées créent des « trous » de numérotation
  for (const row of rows) {
    csvRow++; source++;
    if (skipEvery && csvRow % skipEvery === 0) source++;
    await prisma.candidate.create({ data: { eventId, csvRowNumber: csvRow, importId: batch.id, sourceRowNumber: source, nom: row.nom, prenom: row.prenom, email: row.email, telephone: row.telephone, extraData: row.extraData as object } });
  }
  await prisma.event.update({ where: { id: eventId }, data: { csvOriginalFilename: filename, csvColumns: columns } });
  await prisma.log.create({ data: { userId: admin, action: "IMPORT_CANDIDATES", entityType: "Event", entityId: eventId, details: { inserted: rows.length, skipped: 0, failed: skipEvery ? Math.floor(rows.length / skipEvery) : 0, filename }, createdAt: daysAgo(6) } });
}

const distribute = (admin: string, eventId: string) => prisma.$transaction((tx) => distributeAssignments(tx, eventId, admin), { timeout: 60000 });

/** Simule des sélecteurs qui évaluent une part des affectations, avec modifications ultérieures. */
async function simulateEvaluations(eventId: string, opts: { coverage: number; editRate: number; candidateLimit?: number; force?: Decision }) {
  const assignments = await prisma.assignment.findMany({
    where: { candidate: { eventId } }, include: { eventSelector: true, candidate: true }, orderBy: { id: "asc" },
  });
  const allowed = new Set([...new Set(assignments.map((a) => a.candidateId))].slice(0, opts.candidateLimit ?? Infinity));
  let done = 0;
  for (const a of assignments) {
    if (!allowed.has(a.candidateId) || rand() > opts.coverage) continue;
    const first: Decision = opts.force ?? pick([...decisionPool]);
    const when = daysAgo(1 + rand() * 4, rand() * 20);
    const comment = rand() < 0.65 ? pick(["Bon profil.", "Motivation à confirmer.", "Excellent échange, très structuré.", "Réponses techniques faibles.", "Disponibilité limitée.", "Je recommande vivement."]) : "";
    const evaluation = await prisma.evaluation.create({ data: { assignmentId: a.id, decision: first, comment, evaluatedAt: when, updatedAt: when } });
    await prisma.evaluationHistory.create({ data: { evaluationId: evaluation.id, previousDecision: null, newDecision: first, previousComment: null, newComment: comment, modifiedBy: a.eventSelector.userId, modifiedAt: when } });
    await prisma.log.create({ data: { userId: a.eventSelector.userId, action: "SUBMIT_EVALUATION", entityType: "Evaluation", entityId: evaluation.id, details: { candidateId: a.candidateId, decision: first }, createdAt: when } });
    if (rand() < opts.editRate) { // le sélecteur change d'avis
      const next: Decision = pick(decisionPool.filter((d) => d !== first));
      const later = new Date(when.getTime() + 3600000 * (1 + rand() * 10));
      const newComment = `${comment} (révisé)`.trim();
      await prisma.evaluation.update({ where: { id: evaluation.id }, data: { decision: next, comment: newComment, evaluatedAt: later, updatedAt: later } });
      await prisma.evaluationHistory.create({ data: { evaluationId: evaluation.id, previousDecision: first, newDecision: next, previousComment: comment, newComment, modifiedBy: a.eventSelector.userId, modifiedAt: later } });
      await prisma.log.create({ data: { userId: a.eventSelector.userId, action: "SUBMIT_EVALUATION", entityType: "Evaluation", entityId: evaluation.id, details: { candidateId: a.candidateId, decision: next }, createdAt: later } });
    }
    done++;
  }
  return done;
}

/** L'admin tranche les candidats complètement évalués (majorité), dans la limite du quota. */
async function adminDecides(admin: string, eventId: string, maxAccepted: number) {
  const event = await prisma.event.findUniqueOrThrow({ where: { id: eventId } });
  const candidates = await prisma.candidate.findMany({ where: { eventId }, include: { assignments: { include: { evaluation: true } } }, orderBy: { id: "asc" } });
  let accepted = 0;
  for (const c of candidates) {
    const decisions = c.assignments.map((a) => a.evaluation?.decision).filter(Boolean);
    if (decisions.length < event.nbEvalRh + event.nbEvalTechnique || !decisions.length) continue;
    const yes = decisions.filter((d) => d === "accepter").length, no = decisions.filter((d) => d === "rejeter").length;
    let status: "accepte" | "refuse" | "en_attente" = yes > no ? "accepte" : no > yes ? "refuse" : "en_attente";
    if (status === "accepte" && accepted >= maxAccepted) status = "en_attente";
    if (status === "accepte") accepted++;
    await prisma.candidate.update({ where: { id: c.id }, data: { finalStatus: status } });
    await prisma.log.create({ data: { userId: admin, action: "UPDATE_CANDIDATE_DECISION", entityType: "Candidate", entityId: c.id, details: { previousStatus: null, newStatus: status } } });
  }
  return accepted;
}

async function main() {
  const existing = await prisma.event.count({ where: { name: { startsWith: "DEMO" } } });
  if (existing) { console.log(`⏭️  ${existing} événement(s) DEMO déjà présents — rien à faire.`); return; }

  const admin = await prisma.user.findUniqueOrThrow({ where: { email: "admin@etic-club.net" } });

  // ── Sélecteurs ────────────────────────────────────────────────────────────
  const rh = await Promise.all([1, 2, 3, 4].map((n) => ensureUser(`demo.rh${n}@etic-club.net`, ["Nadia Bouras", "Karim Lahlou", "Samira Idir", "Walid Hadj"][n - 1], "RH")));
  const tech = await Promise.all([1, 2, 3, 4].map((n) => ensureUser(`demo.tech${n}@etic-club.net`, ["Amine Rezig", "Yasmine Toumi", "Hakim Sebti", "Lydia Ferhat"][n - 1], "Technique")));
  const inactive = await ensureUser("demo.inactif@etic-club.net", "Compte Désactivé", "RH", false);
  await ensureUser("demo.sansevenement@etic-club.net", "Sélecteur Sans Événement", "Technique");
  console.log("✅ Sélecteurs demo.rh1-4, demo.tech1-4, demo.inactif, demo.sansevenement (@etic-club.net)");

  // ── A. Sélection 3 RH + 3 Technique, en cours, pénurie RH ─────────────────
  const A = await createEvent(admin.id, { name: "DEMO A — Sélection 3 RH + 3 Technique (en cours)", description: "Événement principal : 30 candidats, 3+3 évaluations, capacité RH volontairement insuffisante.", quota: 12, rh: 3, tech: 3, sheet: "https://docs.google.com/spreadsheets/d/1DEMOxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx/edit", createdDaysAgo: 8 });
  await addSelectors(admin.id, A.id, [
    ...rh.map((u) => ({ userId: u.id, type: "RH" as const, cap: 20 })), // 80 places pour 90 nécessaires → manque 10
    ...tech.map((u) => ({ userId: u.id, type: "Technique" as const, cap: 25 })),
    { userId: inactive.id, type: "RH" as const, cap: 20, active: false },
  ]);
  await importCandidates(admin.id, A.id, "candidatures-demo-A.csv", [...Array.from({ length: 24 }, (_, i) => candidateData(i, "a")), ...EDGE_CASES], 7);
  const coverageA = await distribute(admin.id, A.id);
  const evalsA = await simulateEvaluations(A.id, { coverage: 0.6, editRate: 0.25, candidateLimit: 20 });
  const acceptedA = await adminDecides(admin.id, A.id, 11);
  console.log(`✅ A : ${coverageA.assignedCandidates}/30 affectés, manque RH=${coverageA.missingRh} Tech=${coverageA.missingTechnique}, ${evalsA} évaluations, ${acceptedA} acceptés (quota 12)`);

  // ── B. Événement clôturé, export Sheets en échec ──────────────────────────
  const B = await createEvent(admin.id, { name: "DEMO B — Clôturé, export à réessayer", description: "Événement terminé : candidats acceptés prêts pour l'export Google Sheets.", quota: 5, rh: 2, tech: 1, sheet: "https://docs.google.com/spreadsheets/d/1DEMOyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyy/edit", createdDaysAgo: 20 });
  await addSelectors(admin.id, B.id, [{ userId: rh[0].id, type: "RH", cap: 20 }, { userId: rh[1].id, type: "RH", cap: 20 }, { userId: tech[0].id, type: "Technique", cap: 20 }]);
  await importCandidates(admin.id, B.id, "candidatures-demo-B.csv", Array.from({ length: 10 }, (_, i) => candidateData(i + 40, "b")));
  await distribute(admin.id, B.id);
  await simulateEvaluations(B.id, { coverage: 1, editRate: 0.2 });
  const acceptedB = await adminDecides(admin.id, B.id, 5);
  const closedAt = daysAgo(2);
  await prisma.event.update({ where: { id: B.id }, data: { status: "termine", closedAt } });
  await prisma.log.create({ data: { userId: admin.id, action: "CLOSE_EVENT", entityType: "Event", entityId: B.id, createdAt: closedAt } });
  const failed = await prisma.export.create({ data: { eventId: B.id, exportedBy: admin.id, destination: "sheets", status: "failed", spreadsheetId: "1DEMOyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyy", sheetId: 123456789, sheetTabName: "Selection DEMO B", nbCandidatesExported: acceptedB, error: "Export Google Sheets non configuré. Ajoutez les identifiants du compte de service.", exportedAt: daysAgo(1) } });
  await prisma.export.create({ data: { eventId: B.id, exportedBy: admin.id, destination: "csv", status: "completed", nbCandidatesExported: acceptedB, exportedAt: closedAt } });
  await prisma.log.create({ data: { userId: admin.id, action: "EXPORT_CSV", entityType: "Event", entityId: B.id, details: { count: acceptedB }, createdAt: closedAt } });
  console.log(`✅ B : clôturé, ${acceptedB} acceptés, export Sheets #${failed.id} en échec (retry possible)`);

  // ── C. Sélecteurs insuffisants (2 RH + 2 Tech requis, 1+1 disponibles) ────
  const C = await createEvent(admin.id, { name: "DEMO C — Capacité insuffisante", description: "2+2 évaluations requises mais un seul sélecteur par type, capacité 4.", quota: 6, rh: 2, tech: 2, createdDaysAgo: 3 });
  await addSelectors(admin.id, C.id, [{ userId: rh[0].id, type: "RH", cap: 4 }, { userId: tech[0].id, type: "Technique", cap: 4 }]);
  await importCandidates(admin.id, C.id, "candidatures-demo-C.csv", Array.from({ length: 10 }, (_, i) => candidateData(i + 70, "c")));
  const coverageC = await distribute(admin.id, C.id);
  await simulateEvaluations(C.id, { coverage: 0.5, editRate: 0 });
  console.log(`✅ C : ${coverageC.assignedCandidates}/10 affectés, manque RH=${coverageC.missingRh} Tech=${coverageC.missingTechnique}`);

  // ── D. Quota atteint (tester le refus d'acceptation au-delà du quota) ─────
  const D = await createEvent(admin.id, { name: "DEMO D — Quota atteint (2/2)", description: "Quota 2 déjà atteint : accepter un 3e candidat doit être refusé.", quota: 2, rh: 1, tech: 1, createdDaysAgo: 5 });
  await addSelectors(admin.id, D.id, [{ userId: rh[2].id, type: "RH", cap: 20 }, { userId: tech[2].id, type: "Technique", cap: 20 }]);
  await importCandidates(admin.id, D.id, "candidatures-demo-D.csv", Array.from({ length: 8 }, (_, i) => candidateData(i + 100, "d")));
  await distribute(admin.id, D.id);
  await simulateEvaluations(D.id, { coverage: 1, editRate: 0, force: "accepter" });
  const candidatesD = await prisma.candidate.findMany({ where: { eventId: D.id }, orderBy: { id: "asc" } });
  await prisma.candidate.updateMany({ where: { id: { in: candidatesD.slice(0, 2).map((c) => c.id) } }, data: { finalStatus: "accepte" } });
  console.log("✅ D : quota 2/2 atteint, 6 autres candidats acceptés par tous les sélecteurs mais non tranchés");

  // ── E. Événement vide, sans CSV ni sélecteurs, sans description ───────────
  await createEvent(admin.id, { name: "DEMO E — Vide (aucun candidat)", description: null, quota: 20, rh: 1, tech: 1, createdDaysAgo: 0 });
  console.log("✅ E : événement vide");

  console.log("\n🎉 Seed demo terminé. Connectez-vous (bypass dev) avec le sélecteur de rôle :");
  console.log("   demo.rh1@etic-club.net / demo.tech1@etic-club.net (événements A, B, C, D)");
  console.log("   demo.rh4 / demo.tech4 (événement A seulement) · demo.sansevenement (aucun événement)");
}

main()
  .catch((e) => { console.error("❌ Seed demo error:", e); process.exit(1); })
  .finally(() => prisma.$disconnect());
