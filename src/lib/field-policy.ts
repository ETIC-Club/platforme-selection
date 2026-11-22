export const CANDIDATE_FIELDS = ["nom", "prenom", "email", "telephone", "education", "ecole", "competences", "bio", "motivation", "disponibilite", "souhait", "cvUrl", "githubUrl", "projets"];
export const DEFAULT_FIELDS = {
  RH: ["nom", "prenom", "education", "motivation", "disponibilite", "souhait", "cvUrl"],
  Technique: ["nom", "prenom", "education", "competences", "bio", "githubUrl", "projets"],
};
export const DENY_ALL = "__deny_all__";
export function safeFieldName(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= 200 && !["__proto__", "constructor", "prototype", DENY_ALL].includes(value);
}
