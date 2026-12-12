export type Appearance = "light" | "dark" | "system";
export const appearanceKey = "circlepot-appearance";

// Run before paint. An absent or invalid preference follows the system color scheme.
export const appearanceScript = `(() => {
  try {
    const key = ${JSON.stringify(appearanceKey)};
    function apply() {
      const value = localStorage.getItem(key);
      document.documentElement.dataset.theme = value === 'light' || value === 'dark' ? value : 'system';
    }
    apply();
    addEventListener('storage', (event) => { if (event.key === key || event.key === null) apply(); });
  } catch {}
})();`;
