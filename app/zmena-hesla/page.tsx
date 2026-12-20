"use client";

import Link from "next/link";
import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createBrowserClient } from "@supabase/ssr";

import styles from "../prihlaseni/login.module.css";

export default function ChangePasswordPage() {
  const router = useRouter();

  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [checking, setChecking] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  useEffect(() => {
    async function checkSession() {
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
        console.error("PASSWORD SESSION CHECK ERROR:", error);
        router.replace("/prihlaseni?error=recovery");
      }
    }

    checkSession();
  }, [router]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (submitting) return;

    setErrorMessage("");

    if (password.length < 8) {
      setErrorMessage("Nové heslo musí mít alespoň 8 znaků.");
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
        setErrorMessage("Změna hesla momentálně není dostupná.");
        return;
      }

      const supabase = createBrowserClient(supabaseUrl, supabaseKey);

      const { error } = await supabase.auth.updateUser({ password });

      if (error) {
        console.error("PASSWORD UPDATE ERROR:", error);
        setErrorMessage(
          "Heslo se nepodařilo změnit. Zkus to prosím znovu."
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
              Nastav si nové heslo. Po uložení ho budeš používat při dalším
              přihlašování.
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
              <p>Ověřuji přístup k účtu...</p>
            ) : (
              <form onSubmit={handleSubmit} className={styles.form}>
                <div className={styles.field}>
                  <label htmlFor="new-password">Nové heslo</label>

                  <div className={styles.passwordField}>
                    <input
                      id="new-password"
                      type={showPassword ? "text" : "password"}
                      autoComplete="new-password"
                      placeholder="Alespoň 8 znaků"
                      value={password}
                      onChange={(event) => setPassword(event.target.value)}
                      minLength={8}
                      disabled={submitting}
                      required
                    />

                    <button
                      type="button"
                      className={styles.passwordToggle}
                      onClick={() => setShowPassword((previous) => !previous)}
                    >
                      {showPassword ? "Skrýt" : "Ukázat"}
                    </button>
                  </div>
                </div>

                <div className={styles.field}>
                  <label htmlFor="confirm-password">Nové heslo znovu</label>

                  <input
                    id="confirm-password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="new-password"
                    placeholder="Zopakuj nové heslo"
                    value={confirmPassword}
                    onChange={(event) => setConfirmPassword(event.target.value)}
                    disabled={submitting}
                    required
                  />
                </div>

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
                    {submitting ? "Ukládám..." : "Uložit nové heslo"}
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