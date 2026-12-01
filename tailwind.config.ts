import type { Config } from "tailwindcss";

// Cyberpunk console theme. "zinc" is remapped to a cool violet-tinted neutral so every
// existing text/border/background shade picks up the station look automatically.
const config: Config = {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}", "./lib/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        zinc: {
          50: "#f3f2ff", 100: "#e7e5fb", 200: "#cdc9ee", 300: "#aaa5d6", 400: "#8983b8",
          500: "#696496", 600: "#4b4775", 700: "#34305a", 800: "#211e3e", 900: "#14122b", 950: "#0a0918",
        },
        cyan: { 300: "#7ff6ff", 400: "#3ff0ff", 500: "#14d8ea" },
      },
      fontFamily: {
        sans: ["var(--font-body)", "system-ui", "sans-serif"],
        display: ["var(--font-display)", "var(--font-body)", "sans-serif"],
        mono: ["var(--font-mono)", "ui-monospace", "monospace"],
      },
      // Spacing for uppercase headings and labels stays between 0.04em and 0.08em.
      letterSpacing: { wide: "0.04em", wider: "0.06em", widest: "0.08em" },
    },
  },
  plugins: [],
};

export default config;
