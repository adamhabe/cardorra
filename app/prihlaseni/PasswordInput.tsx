"use client";

import { useState } from "react";
import styles from "./login.module.css";

type PasswordInputProps = {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  autoComplete?: string;
  disabled?: boolean;
  required?: boolean;
  minLength?: number;
  showStrength?: boolean;
};

function getPasswordStrength(password: string) {
  if (!password) {
    return { score: 0, label: "", description: "" };
  }

  let score = 0;

  if (password.length >= 8) score++;
  if (password.length >= 12) score++;
  if (/[a-z]/.test(password) && /[A-Z]/.test(password)) score++;
  if (/\d/.test(password)) score++;
  if (/[^a-zA-Z0-9]/.test(password)) score++;

  if (password.length < 8) {
    return {
      score: 1,
      label: "Slabé",
      description: "Použij alespoň 8 znaků.",
    };
  }

  if (score <= 2) {
    return {
      score: 2,
      label: "Střední",
      description: "Delší heslo s kombinací znaků bude bezpečnější.",
    };
  }

  if (score <= 3) {
    return {
      score: 3,
      label: "Dobré",
      description: "Heslo už má slušný základ.",
    };
  }

  return {
    score: 4,
    label: "Silné",
    description: "Tohle je dobré heslo.",
  };
}

export default function PasswordInput({
  id,
  label,
  value,
  onChange,
  placeholder = "Zadej heslo",
  autoComplete = "new-password",
  disabled = false,
  required = true,
  minLength,
  showStrength = false,
}: PasswordInputProps) {
  const [visible, setVisible] = useState(false);
  const strength = getPasswordStrength(value);

  return (
    <div className={styles.field}>
      <label htmlFor={id}>{label}</label>

      <div className={styles.passwordField}>
        <input
          id={id}
          type={visible ? "text" : "password"}
          autoComplete={autoComplete}
          placeholder={placeholder}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          disabled={disabled}
          required={required}
          minLength={minLength}
        />

        <button
          type="button"
          className={styles.passwordToggle}
          onClick={() => setVisible((previous) => !previous)}
          aria-label={visible ? "Skrýt heslo" : "Zobrazit heslo"}
          aria-pressed={visible}
          disabled={disabled}
        >
          {visible ? (
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M3 3l18 18" />
              <path d="M10.6 10.6a2 2 0 002.8 2.8" />
              <path d="M9.9 5.2A10.8 10.8 0 0112 5c5.5 0 9 7 9 7a15 15 0 01-3.1 3.9" />
              <path d="M6.2 6.2C3.9 7.8 2 12 2 12s3.5 7 10 7a10.5 10.5 0 004.1-.8" />
            </svg>
          ) : (
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" />
              <circle cx="12" cy="12" r="3" />
            </svg>
          )}
        </button>
      </div>

      {showStrength && value.length > 0 && (
        <div className={styles.passwordStrength}>
          <div className={styles.passwordStrengthHeader}>
            <span>Síla hesla</span>
            <strong>{strength.label}</strong>
          </div>

          <div
            className={styles.passwordStrengthBars}
            aria-label={`Síla hesla: ${strength.label}`}
          >
            {[1, 2, 3, 4].map((bar) => (
              <span
                key={bar}
                className={
                  bar <= strength.score
                    ? styles.passwordStrengthActive
                    : ""
                }
              />
            ))}
          </div>

          <p>{strength.description}</p>
        </div>
      )}
    </div>
  );
}