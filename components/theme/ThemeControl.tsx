"use client";

import { useId, useSyncExternalStore } from "react";

import { Icon } from "@/components/ui/Icon";
import {
  readThemeSetting,
  setThemeSetting,
  THEME_CHANGE_EVENT,
  THEME_SETTINGS,
  type ThemeSetting,
} from "@/lib/theme";

const LABELS: Record<ThemeSetting, string> = {
  system: "System",
  light: "Light",
  dark: "Dark",
};

type ThemeControlProps = {
  /**
   * `app`: on light/dark app surfaces. `inverse`: on the always-dark footer.
   * `iconsOnly` hides the text labels visually (admin sidebar); they stay for
   * screen readers and as a tooltip.
   */
  variant?: "app" | "inverse";
  iconsOnly?: boolean;
  fill?: boolean;
};

function subscribe(onChange: () => void) {
  window.addEventListener(THEME_CHANGE_EVENT, onChange);
  return () => window.removeEventListener(THEME_CHANGE_EVENT, onChange);
}

/**
 * Three-option theme setting (System, Light, Dark) as a radio group. Arrow
 * keys move between options natively. Every instance stays in step through
 * THEME_CHANGE_EVENT.
 */
export function ThemeControl({ variant = "app", iconsOnly = false, fill = false }: ThemeControlProps) {
  const name = useId();
  // Server and hydration render "system"; after that the stored setting.
  const setting = useSyncExternalStore(subscribe, readThemeSetting, () => "system" as ThemeSetting);

  const className = [
    "theme-ctrl",
    `theme-ctrl--${variant}`,
    iconsOnly ? "theme-ctrl--icons" : "",
    fill ? "theme-ctrl--fill" : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <fieldset className={className}>
      <legend className="sr-only">Theme</legend>
      {THEME_SETTINGS.map((value) => (
        <label key={value} className="theme-ctrl__option" title={iconsOnly ? LABELS[value] : undefined}>
          <input
            type="radio"
            name={name}
            value={value}
            checked={setting === value}
            onChange={() => setThemeSetting(value)}
          />
          <Icon name={value} size={15} />
          <span className={iconsOnly ? "sr-only" : undefined}>{LABELS[value]}</span>
        </label>
      ))}
    </fieldset>
  );
}
