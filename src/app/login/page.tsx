"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import styles from "./login.module.css";

export default function LoginPage() {
  const router = useRouter();
  const buttonRef = useRef<HTMLDivElement>(null);
  const [isLoading, setIsLoading] = useState(false);

  const handleCredentialResponse = useCallback(
    async (response: { credential: string }) => {
      setIsLoading(true);
      try {
        const res = await fetch("/api/auth/google", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            credential: response.credential,
          }),
        });

        if (res.ok) {
          // Hard navigation ensures HttpOnly session cookie is committed and sent in headers
          router.push("/events");
          router.refresh();
        } else {
          setIsLoading(false);
          const data = await res.json().catch(() => null);
          alert(data?.error || "Échec de la connexion");
        }
      } catch (err) {
        setIsLoading(false);
        console.error("Login request error:", err);
        alert("Erreur de connexion au serveur");
      }
    },
    [router],
  );

  const isInitializedRef = useRef(false);
  const handleCredentialResponseRef = useRef(handleCredentialResponse);
  useEffect(() => {
    handleCredentialResponseRef.current = handleCredentialResponse;
  }, [handleCredentialResponse]);

  const handleWrapperClick = () => {
    if (isLoading) return;
    if (window.google?.accounts?.id) {
      window.google.accounts.id.prompt?.();
    }
  };

  useEffect(() => {
    const clientId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;

    if (!clientId) {
      console.warn(
        "NEXT_PUBLIC_GOOGLE_CLIENT_ID is not set in .env. Google login requires this key.",
      );
      return;
    }

    const renderGoogleButton = () => {
      if (!buttonRef.current || !window.google?.accounts?.id) return;

      // Ensure google.accounts.id.initialize is called strictly once
      if (!isInitializedRef.current) {
        window.google.accounts.id.initialize({
          client_id: clientId,
          callback: (response: { credential: string }) => {
            handleCredentialResponseRef.current(response);
          },
        });
        isInitializedRef.current = true;
      }

      // Clear any duplicate child nodes/iframes before rendering
      buttonRef.current.innerHTML = "";

      window.google.accounts.id.renderButton(buttonRef.current, {
        theme: "outline",
        size: "large",
        text: "continue_with",
        shape: "rectangular",
        width: 400,
        logo_alignment: "left",
      });
    };

    if (window.google?.accounts?.id) {
      renderGoogleButton();
      return;
    }

    const SCRIPT_ID = "google-gsi-client-script";
    let script = document.getElementById(SCRIPT_ID) as HTMLScriptElement | null;

    if (!script) {
      script = document.createElement("script");
      script.id = SCRIPT_ID;
      script.src = "https://accounts.google.com/gsi/client";
      script.async = true;
      script.onload = renderGoogleButton;
      document.body.appendChild(script);
    } else {
      script.addEventListener("load", renderGoogleButton);
    }

    return () => {
      if (script) {
        script.removeEventListener("load", renderGoogleButton);
      }
    };
  }, []);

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

        {/* Google Sign-In Button */}
        <div className={`${styles.googleWrapper} ${!process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID ? styles.unavailable : ""}`} onClick={handleWrapperClick} aria-disabled={!process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID}>
          <div className={styles.customGoogleButton}>
            <Image
              src="/google-icon.svg"
              alt="Google"
              width={24}
              height={24}
              className={styles.googleIcon}
            />
            <span>Continuer avec Google</span>
          </div>

          <div ref={buttonRef} className={styles.realGoogleButton} />

          {isLoading && (
            <div className={styles.loadingOverlay}>
              <div className={styles.spinner} />
              <span>Connexion en cours...</span>
            </div>
          )}
        </div>

        {!process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID && (
          <p role="status" className={styles.loginStatus}>
            Connexion indisponible. Contactez un administrateur.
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
