"use client";

import { cn } from "@/lib/utils";
import {
  ChevronDown,
} from "@coolicons/react";
import { useId } from "react";
import styles from "@/styles/components/ui/Select.module.css";

interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  error?: string;
}

export function Select({ label, error, className, id: idProp, ...props }: SelectProps) {
  const autoId = useId();
  const id = idProp ?? autoId;
  const errorId = `${id}-error`;

  return (
    <div className={styles.selectWrapper}>
      {label && (
        <label htmlFor={id} className={styles.selectLabel}>
          {label}
        </label>
      )}
      <div className={styles.selectContainer}>
        <select
          {...props}
          id={id}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
          className={cn(styles.select, error && styles.selectBorderError, className)}
        />
        <ChevronDown className={styles.selectIcon} />
      </div>
      {error && <p id={errorId} role="alert" className={styles.selectError}>{error}</p>}
    </div>
  );
}
