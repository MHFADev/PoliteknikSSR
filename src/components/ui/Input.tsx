"use client";

import { useId } from "react";
import { cn } from "@/lib/utils";
import styles from "@/styles/components/ui/Input.module.css";

interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
}

export function Input({ label, error, className, id, ...props }: InputProps) {
  const autoId = useId();
  const inputId = id ?? autoId;
  const errorId = `${inputId}-error`;
  return (
    <div className={styles.fieldGroup}>
      {label && (
        <label htmlFor={inputId} className={styles.label}>{label}</label>
      )}
      <input
        id={inputId}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : undefined}
        className={cn(
          styles.inputBase,
          error && styles.inputError,
          className
        )}
        {...props}
      />
      {error && <p id={errorId} role="alert" className={styles.errorText}>{error}</p>}
    </div>
  );
}