export const themeKey = "office-inventory:theme";
export const themeEvent = "office-inventory:theme-change";

export const themeBootstrap = `(() => {
  const key = "${themeKey}";
  const scheme = matchMedia("(prefers-color-scheme: dark)");
  let preference = "light";
  function apply(value) {
    preference = value === "dark" || value === "system" ? value : "light";
    document.documentElement.dataset.workspaceThemeMode = preference;
    document.documentElement.dataset.workspaceTheme =
      preference === "system" ? (scheme.matches ? "dark" : "light") : preference;
  }
  function current() {
    try { return localStorage.getItem(key) || "light"; } catch { return preference; }
  }
  apply(current());
  scheme.addEventListener("change", () => apply(preference));
  window.addEventListener("storage", (event) => {
    if (event.key === key || event.key === null) apply(current());
  });
  window.addEventListener("${themeEvent}", (event) => apply(event.detail));
})();`;
