import Image from "next/image";
import styles from "./login.module.css";

// Reasons the Google callback can send the user back here (?error=...).
const ERRORS: Record<string, string> = {
  config: "Connexion indisponible. Contactez un administrateur.",
  cancelled: "Connexion Google annulée.",
  state: "La session de connexion a expiré. Veuillez réessayer.",
  failed: "Échec de la connexion avec Google. Veuillez réessayer.",
  unauthorized: "Compte non autorisé. Contactez un administrateur.",
  conflict: "Ce compte Google est déjà lié à un autre compte utilisateur.",
};

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const { error } = await searchParams;
  const message = error ? (ERRORS[error] ?? ERRORS.failed) : null;

  return (
    <main className={styles.page}>
      {/* Background circle */}
      <div className={styles.backgroundCircle} />

      {/* Top-left decorations */}
      <Image
        src="/Flip the card.svg"
        alt=""
        width={248}
        height={182}
        className={styles.flipCard}
        priority
      />

      <Image
        src="/Make the decision.svg"
        alt=""
        width={267}
        height={195}
        className={styles.makeDecision}
        priority
      />
      <Image
        src="/Vector 39.svg"
        alt=""
        width={267}
        height={195}
        className={styles.vector39}
        priority
      />

      {/* Top-right decoration */}
      <Image
        src="/Layer 25.svg"
        alt=""
        width={476}
        height={497}
        className={styles.layer25}
        priority
      />

      {/* Bottom-left decoration */}
      <Image
        src="/Group 90.png"
        alt=""
        width={564}
        height={513}
        className={styles.group90}
        priority
      />

      {/* Login */}
      <section className={styles.loginContent}>
        <Image
          src="/logo etic.svg"
          alt="ETIC"
          width={204}
          height={175}
          className={styles.logo}
          priority
        />

        <h1 className={styles.title}>
          <span className={styles.welcome}>BIENVENUE SUR</span>

          <span className={styles.platformSelection}>
            ETIC PLATFORM
            <br />
            SELECTION
          </span>
        </h1>

        {/* Full-page navigation: the server redirects to Google and back. */}
        <a href="/api/auth/google" className={styles.googleWrapper}>
          <span className={styles.customGoogleButton}>
            <Image
              src="/google-icon.svg"
              alt=""
              width={24}
              height={24}
              className={styles.googleIcon}
            />
            <span>Continuer avec Google</span>
          </span>
        </a>

        {message && (
          <p role="alert" className={styles.loginStatus}>
            {message}
          </p>
        )}

        <p className={styles.hint}>
          Connectez-vous avec votre compte Google.
          <br />
          Vos accès sont automatiquement adaptés à votre rôle.
        </p>
      </section>
    </main>
  );
}
