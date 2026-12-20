"use client";

import Link from "next/link";
import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createBrowserClient } from "@supabase/ssr";

import styles from "../prihlaseni/login.module.css";
import PasswordInput from "../prihlaseni/PasswordInput";

export default function RecoveryPasswordPage() {
  const router = useRouter();

  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [checking, setChecking] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  const passwordsMatch =
    confirmPassword.length > 0 && password === confirmPassword;

  const passwordsDoNotMatch =
    confirmPassword.length > 0 && password !== confirmPassword;

  useEffect(() => {
    async function checkRecoverySession() {
      try {
        const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
        const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

        if (!supabaseUrl || !supabaseKey) {
          router.replace("/prihlaseni?error=recovery");
          return;
        }

        const supabase = createBrowserClient(supabaseUrl, supabaseKey);
        const { data, error } = await supabase.auth.getUser();

        if (error || !data.user) {
          router.replace("/prihlaseni?error=recovery");
          return;
        }

        setChecking(false);
      } catch (error) {
        console.error("RECOVERY SESSION CHECK ERROR:", error);
        router.replace("/prihlaseni?error=recovery");
      }
    }

    checkRecoverySession();
  }, [router]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (submitting) return;

    setErrorMessage("");

    if (password.length < 8) {
      setErrorMessage("Heslo musí mít alespoň 8 znaků.");
      return;
    }

    if (password !== confirmPassword) {
      setErrorMessage("Zadaná hesla se neshodují.");
      return;
    }

    setSubmitting(true);

    try {
      const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
      const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

      if (!supabaseUrl || !supabaseKey) {
        setErrorMessage("Obnova hesla momentálně není dostupná.");
        return;
      }

      const supabase = createBrowserClient(supabaseUrl, supabaseKey);

      const { error } = await supabase.auth.updateUser({ password });

      if (error) {
        console.error("RECOVERY PASSWORD UPDATE ERROR:", error);

        setErrorMessage(
          error.message.includes("different from the old password")
            ? "Nové heslo musí být jiné než původní."
            : "Heslo se nepodařilo změnit. Zkus to prosím znovu."
        );
        return;
      }

      router.replace("/prihlaseni?heslo=zmeneno");
      router.refresh();
    } catch (error) {
      console.error("RECOVERY PASSWORD EXCEPTION:", error);
      setErrorMessage("Nastala chyba při obnově hesla.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <Link href="/" className={styles.brand}>
          CARDORRA
        </Link>

        <Link href="/prihlaseni" className={styles.back}>
          <span aria-hidden="true">←</span>
          Zpět na přihlášení
        </Link>
      </header>

      <div className={styles.content}>
        <section className={styles.intro}>
          <div className={styles.introInner}>
            <div className={styles.eyebrow}>OBNOVA ÚČTU</div>

            <h1>
              Nové.
              <br />
              <span>Heslo.</span>
            </h1>

            <p>
              Nastav si nové heslo ke svému účtu Cardorra.
            </p>
          </div>
        </section>

        <section className={styles.formSection}>
          <div className={styles.formInner}>
            <div className={styles.formHeading}>
              <span className={styles.formEyebrow}>NOVÉ HESLO</span>
              <h2>Nastav si heslo.</h2>
              <p>Heslo musí mít alespoň 8 znaků.</p>
            </div>

            {checking ? (
              <p>Ověřuji odkaz pro obnovu hesla...</p>
            ) : (
              <form onSubmit={handleSubmit} className={styles.form}>
                <PasswordInput
                  id="new-password"
                  label="Nové heslo"
                  value={password}
                  onChange={setPassword}
                  placeholder="Alespoň 8 znaků"
                  minLength={8}
                  disabled={submitting}
                  showStrength
                />

                <PasswordInput
                  id="confirm-password"
                  label="Zopakovat nové heslo"
                  value={confirmPassword}
                  onChange={setConfirmPassword}
                  placeholder="Zopakuj nové heslo"
                  disabled={submitting}
                />

                {passwordsMatch && (
                  <div
                    className={`${styles.passwordMatch} ${styles.passwordMatchSuccess}`}
                    role="status"
                  >
                    Hesla se shodují.
                  </div>
                )}

                {passwordsDoNotMatch && (
                  <div
                    className={`${styles.passwordMatch} ${styles.passwordMatchError}`}
                    role="status"
                  >
                    Hesla se zatím neshodují.
                  </div>
                )}

                {errorMessage && (
                  <div className={styles.error} role="alert">
                    {errorMessage}
                  </div>
                )}

                <button
                  type="submit"
                  className={styles.submit}
                  disabled={submitting}
                >
                  <span>
                    {submitting ? "Ukládám..." : "Nastavit nové heslo"}
                  </span>
                  <span aria-hidden="true">→</span>
                </button>
              </form>
            )}
          </div>
        </section>
      </div>
    </main>
  );
}