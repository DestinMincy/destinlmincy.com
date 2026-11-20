export const THEME_STORAGE_KEY = "dlm-theme";

/** The resolved theme written to `<html data-theme>`. */
export type Theme = "light" | "dark";

/** What the person chose. "system" follows `prefers-color-scheme` live. */
export type ThemeSetting = "system" | Theme;

export const THEME_SETTINGS: readonly ThemeSetting[] = ["system", "light", "dark"];

/** Custom event the theme controls listen for, so every control stays in step. */
export const THEME_CHANGE_EVENT = "dlm-theme-change";

export function isThemeSetting(value: unknown): value is ThemeSetting {
  return value === "system" || value === "light" || value === "dark";
}

export function readThemeSetting(): ThemeSetting {
  const fromDom = document.documentElement.dataset.themeSetting;
  if (isThemeSetting(fromDom)) return fromDom;
  try {
    const stored = localStorage.getItem(THEME_STORAGE_KEY);
    return stored === "light" || stored === "dark" ? stored : "system";
  } catch {
    return "system";
  }
}

export function resolveTheme(setting: ThemeSetting): Theme {
  if (setting !== "system") return setting;
  return matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

/**
 * Applies a theme to the document element.
 */
export function applyTheme(theme: Theme) {
  document.documentElement.dataset.theme = theme;
  document.documentElement.style.colorScheme = theme;
}

/**
 * Persists a setting (storage can be blocked; the theme still applies for this
 * page view) and applies it now.
 */
export function setThemeSetting(setting: ThemeSetting) {
  try {
    if (setting === "system") {
      localStorage.removeItem(THEME_STORAGE_KEY);
    } else {
      localStorage.setItem(THEME_STORAGE_KEY, setting);
    }
  } catch {
    // Blocked storage.
  }
  document.documentElement.dataset.themeSetting = setting;
  applyTheme(resolveTheme(setting));
  window.dispatchEvent(new CustomEvent(THEME_CHANGE_EVENT, { detail: setting }));
}

/**
 * Inline bootstrap for `<head>`: applies the stored setting before first paint
 * and keeps a "system" setting in step with the OS while the page is open.
 */
export const THEME_BOOTSTRAP_SCRIPT = `
(() => {
  const key = ${JSON.stringify(THEME_STORAGE_KEY)};
  const root = document.documentElement;
  const media = matchMedia("(prefers-color-scheme: dark)");
  function stored() {
    try {
      const v = localStorage.getItem(key);
      return v === "light" || v === "dark" ? v : "system";
    } catch { return "system"; }
  }
  function apply() {
    const s = root.dataset.themeSetting || "system";
    const t = s === "system" ? (media.matches ? "dark" : "light") : s;
    root.dataset.theme = t;
    root.style.colorScheme = t;
  }
  try {
    root.dataset.themeSetting = stored();
    apply();
    media.addEventListener("change", () => {
      if ((root.dataset.themeSetting || "system") === "system") {
        apply();
        window.dispatchEvent(new CustomEvent(${JSON.stringify(THEME_CHANGE_EVENT)}, { detail: "system" }));
      }
    });
  } catch {
    root.dataset.theme = "light";
    root.style.colorScheme = "light";
  }
})();
`;
