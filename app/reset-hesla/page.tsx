"use client";

import Link from "next/link";
import { FormEvent, useState } from "react";
import { createBrowserClient } from "@supabase/ssr";

import styles from "../prihlaseni/login.module.css";

export default function ResetPasswordPage() {
  const [email, setEmail] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [sent, setSent] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (submitting) return;

    setSubmitting(true);
    setErrorMessage("");

    try {
      const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
      const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

      if (!supabaseUrl || !supabaseKey) {
        setErrorMessage("Obnova hesla momentálně není dostupná.");
        return;
      }

      const supabase = createBrowserClient(supabaseUrl, supabaseKey);

      const redirectTo =
        `${window.location.origin}/auth/callback?next=${encodeURIComponent(
          "/zmena-hesla"
        )}`;

      const { error } = await supabase.auth.resetPasswordForEmail(
        email.trim().toLowerCase(),
        { redirectTo }
      );

      if (error) {
        console.error("PASSWORD RESET REQUEST ERROR:", error);
        setErrorMessage(
          "E-mail se nepodařilo odeslat. Zkontroluj adresu a zkus to znovu."
        );
        return;
      }

      setSent(true);
    } catch (error) {
      console.error("PASSWORD RESET ERROR:", error);
      setErrorMessage("Nastala chyba. Zkus to prosím znovu.");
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
              Nové heslo.
              <br />
              <span>Nový začátek.</span>
            </h1>

            <p>
              Zadej e-mail, který používáš ke svému účtu Cardorra. Pošleme ti
              odkaz pro nastavení nového hesla.
            </p>
          </div>
        </section>

        <section className={styles.formSection}>
          <div className={styles.formInner}>
            {sent ? (
              <div className={styles.formHeading}>
                <span className={styles.formEyebrow}>HOTOVO</span>
                <h2>Zkontroluj e-mail.</h2>
                <p>
                  Pokud je k této adrese přiřazen účet, pošleme ti odkaz pro
                  nastavení nového hesla. Zkontroluj také složku spam.
                </p>

                <div className={styles.bottom}>
                  <Link href="/prihlaseni">Zpět na přihlášení →</Link>
                </div>
              </div>
            ) : (
              <>
                <div className={styles.formHeading}>
                  <span className={styles.formEyebrow}>OBNOVA HESLA</span>
                  <h2>Zapomenuté heslo?</h2>
                  <p>Zadej e-mail svého účtu.</p>
                </div>

                <form onSubmit={handleSubmit} className={styles.form}>
                  <div className={styles.field}>
                    <label htmlFor="reset-email">E-mailová adresa</label>
                    <input
                      id="reset-email"
                      type="email"
                      autoComplete="email"
                      placeholder="tvuj@email.cz"
                      value={email}
                      onChange={(event) => setEmail(event.target.value)}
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
                      {submitting ? "Odesílám..." : "Odeslat obnovovací odkaz"}
                    </span>
                    <span aria-hidden="true">→</span>
                  </button>
                </form>

                <div className={styles.bottom}>
                  <Link href="/prihlaseni">Zpět na přihlášení</Link>
                </div>
              </>
            )}
          </div>
        </section>
      </div>
    </main>
  );
}