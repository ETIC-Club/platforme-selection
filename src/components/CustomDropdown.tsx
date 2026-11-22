"use client";

import type { CSSProperties } from "react";
import styles from "./CustomDropdown.module.css";

interface Option { label: string; value: string; color?: string; bgColor?: string; }
interface CustomDropdownProps {
  options: Option[];
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  ariaLabel?: string;
  disabled?: boolean;
  className?: string;
  style?: CSSProperties;
}

export default function CustomDropdown({ options, value, onChange, placeholder = "Sélectionner", ariaLabel, disabled, className = "", style }: CustomDropdownProps) {
  const selected = options.find((option) => option.value === value);
  return <span className={`${styles.container} ${className}`} style={style}>
    <select className={styles.trigger} aria-label={ariaLabel ?? placeholder} value={value} disabled={disabled} onChange={(event) => onChange(event.target.value)} style={{ color: selected?.color ?? "#4b5563", backgroundColor: selected?.bgColor ?? "#f4f6f5" }}>
      {!selected && <option value={value} disabled>{placeholder}</option>}
      {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
    </select>
    <svg className={styles.arrow} aria-hidden="true" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="m6 9 6 6 6-6" /></svg>
  </span>;
}
