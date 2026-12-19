import type { Config } from "tailwindcss";

export default {
  content: [
    "./pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
    "./lib/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        // Crisp Emerald modern light palette
        bg: {
          main: "#F8FAFC",
          secondary: "#F1F5F9",
          card: "#FFFFFF",
        },
        brand: {
          brown: "#0F172A",
          "brown-light": "#1E293B",
        },
        olive: {
          DEFAULT: "#059669",
          light: "#10B981",
          dark: "#047857",
        },
        accent: {
          DEFAULT: "#059669",
          light: "#10B981",
        },
        text: {
          primary: "#09090B",
          secondary: "#475569",
          muted: "#94A3B8",
        },
        border: {
          DEFAULT: "#E2E8F0",
          dark: "#CBD5E1",
        },
        status: {
          success: "#059669",
          warning: "#D97706",
          error: "#DC2626",
          "success-bg": "#ECFDF5",
          "warning-bg": "#FFFBEB",
          "error-bg": "#FEF2F2",
        },
        // shadcn compatible
        background: "#F8FAFC",
        foreground: "#09090B",
        card: {
          DEFAULT: "#FFFFFF",
          foreground: "#09090B",
        },
        primary: {
          DEFAULT: "#0F172A",
          foreground: "#FFFFFF",
        },
        secondary: {
          DEFAULT: "#F1F5F9",
          foreground: "#0F172A",
        },
        muted: {
          DEFAULT: "#F1F5F9",
          foreground: "#475569",
        },
        destructive: {
          DEFAULT: "#DC2626",
          foreground: "#FFFFFF",
        },
        ring: "#059669",
        input: "#E2E8F0",
      },
      fontFamily: {
        sans: ["Inter", "system-ui", "sans-serif"],
        mono: ["JetBrains Mono", "monospace"],
      },
      fontSize: {
        "2xs": "0.625rem",
      },
      borderRadius: {
        sm: "8px",
        DEFAULT: "12px",
        md: "16px",
        lg: "20px",
        xl: "24px",
        "2xl": "28px",
      },
      boxShadow: {
        card: "0 1px 3px rgba(0,0,0,0.04), 0 4px 12px rgba(0,0,0,0.03)",
        "card-hover": "0 8px 20px rgba(0,0,0,0.07), 0 2px 6px rgba(0,0,0,0.03)",
        modal: "0 20px 44px rgba(0,0,0,0.14)",
        clay: "0 1px 3px rgba(0,0,0,0.04), 0 4px 12px rgba(0,0,0,0.03)",
        "clay-inset": "inset 0 1px 2px rgba(0,0,0,0.05)",
      },
    },
  },
  plugins: [],
} satisfies Config;
