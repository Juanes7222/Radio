import type { Config } from "tailwindcss";

export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        canvas: "var(--canvas)",
        surface: "var(--surface)",
        inset: "var(--inset)",
        rule: "var(--rule)",
        control: "var(--control)",
        ink: "var(--ink)",
        muted: "var(--muted)",
        accent: "var(--accent)",
        throughput: "var(--throughput)",
        warning: "var(--warning)",
        error: "var(--error)",
      },
      fontFamily: { sans: ['"IBM Plex Sans Variable"', "system-ui", "sans-serif"] },
    },
  },
} satisfies Config;
