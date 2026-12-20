"use client";

import Link from "next/link";
import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createBrowserClient } from "@supabase/ssr";

import styles from "../prihlaseni/login.module.css";
import PasswordInput from "../prihlaseni/PasswordInput";

export default function ChangePasswordPage() {
  const router = useRouter();

  const [currentPassword, setCurrentPassword] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const [checking, setChecking] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [userEmail, setUserEmail] = useState("");
  const [errorMessage, setErrorMessage] = useState("");

  const passwordsMatch =
    confirmPassword.length > 0 && password === confirmPassword;

  const passwordsDoNotMatch =
    confirmPassword.length > 0 && password !== confirmPassword;

  useEffect(() => {
    async function checkSession() {
      try {
        const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
        const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

        if (!supabaseUrl || !supabaseKey) {
          router.replace("/prihlaseni");
          return;
        }

        const supabase = createBrowserClient(supabaseUrl, supabaseKey);
        const { data, error } = await supabase.auth.getUser();

        if (error || !data.user?.email) {
          router.replace("/prihlaseni");
          return;
        }

        setUserEmail(data.user.email);
        setChecking(false);
      } catch (error) {
        console.error("PASSWORD SESSION CHECK ERROR:", error);
        router.replace("/prihlaseni");
      }
    }

    checkSession();
  }, [router]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (submitting) return;

    setErrorMessage("");

    if (!currentPassword) {
      setErrorMessage("Zadej své současné heslo.");
      return;
    }

    if (password.length < 8) {
      setErrorMessage("Nové heslo musí mít alespoň 8 znaků.");
      return;
    }

    if (password !== confirmPassword) {
      setErrorMessage("Nová hesla se neshodují.");
      return;
    }

    if (password === currentPassword) {
      setErrorMessage("Nové heslo musí být jiné než současné.");
      return;
    }

    setSubmitting(true);

    try {
      const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
      const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

      if (!supabaseUrl || !supabaseKey) {
        setErrorMessage("Změna hesla momentálně není dostupná.");
        return;
      }

      const supabase = createBrowserClient(supabaseUrl, supabaseKey);

      // Ověření současného hesla novým přihlášením.
      const { error: loginError } =
        await supabase.auth.signInWithPassword({
          email: userEmail,
          password: currentPassword,
        });

      if (loginError) {
        setErrorMessage("Současné heslo není správné.");
        return;
      }

      // Změna hesla až po úspěšném ověření.
      const { error: updateError } =
        await supabase.auth.updateUser({ password });

      if (updateError) {
        console.error("PASSWORD UPDATE ERROR:", updateError);

        setErrorMessage(
          updateError.message.includes("different from the old password")
            ? "Nové heslo musí být jiné než současné."
            : "Nové heslo se nepodařilo uložit. Zkus to prosím znovu."
        );
        return;
      }

      router.replace("/ucet?heslo=zmeneno");
      router.refresh();
    } catch (error) {
      console.error("PASSWORD UPDATE EXCEPTION:", error);
      setErrorMessage("Nastala chyba při změně hesla.");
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

        <Link href="/ucet" className={styles.back}>
          <span aria-hidden="true">←</span>
          Zpět do účtu
        </Link>
      </header>

      <div className={styles.content}>
        <section className={styles.intro}>
          <div className={styles.introInner}>
            <div className={styles.eyebrow}>ZABEZPEČENÍ ÚČTU</div>

            <h1>
              Změna.
              <br />
              <span>Hesla.</span>
            </h1>

            <p>
              Pro změnu hesla nejprve ověř své současné heslo.
            </p>
          </div>
        </section>

        <section className={styles.formSection}>
          <div className={styles.formInner}>
            <div className={styles.formHeading}>
              <span className={styles.formEyebrow}>NOVÉ ZABEZPEČENÍ</span>
              <h2>Změň si heslo.</h2>
              <p>Nové heslo musí mít alespoň 8 znaků.</p>
            </div>

            {checking ? (
              <p>Ověřuji přístup k účtu...</p>
            ) : (
              <form onSubmit={handleSubmit} className={styles.form}>
                <PasswordInput
                  id="current-password"
                  label="Současné heslo"
                  value={currentPassword}
                  onChange={setCurrentPassword}
                  placeholder="Zadej současné heslo"
                  autoComplete="current-password"
                  disabled={submitting}
                />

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
                    {submitting ? "Ověřuji a ukládám..." : "Změnit heslo"}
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