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
        // MAGILCHI STORES Official Brand Palette
        bg: {
          main: "#F6F8F5",
          secondary: "#E7F4ED",
          card: "#FFFFFF",
        },
        brand: {
          brown: "#06483D", // Deep Forest Green (sidebar & headers)
          "brown-light": "#095c4e",
        },
        olive: {
          DEFAULT: "#00866B", // Brand Emerald Green (primary CTAs)
          light: "#00a382",
          dark: "#006D57",
        },
        accent: {
          DEFAULT: "#F2E47F", // Golden Yellow (highlights & active nav)
          light: "#f6ec9e",
        },
        text: {
          primary: "#172D27",
          secondary: "#60736B",
          muted: "#7c9188",
        },
        border: {
          DEFAULT: "#DCE6DF",
          dark: "#c3d4c8",
        },
        status: {
          success: "#00866B",
          warning: "#B7791F",
          error: "#DC2626",
          "success-bg": "#E7F4ED",
          "warning-bg": "#FEF7E6",
          "error-bg": "#FEF2F2",
        },
        // shadcn compatible
        background: "#F6F8F5",
        foreground: "#172D27",
        card: {
          DEFAULT: "#FFFFFF",
          foreground: "#172D27",
        },
        primary: {
          DEFAULT: "#00866B",
          foreground: "#FFFFFF",
        },
        secondary: {
          DEFAULT: "#06483D",
          foreground: "#FFFFFF",
        },
        muted: {
          DEFAULT: "#E7F4ED",
          foreground: "#60736B",
        },
        destructive: {
          DEFAULT: "#DC2626",
          foreground: "#FFFFFF",
        },
        ring: "#00866B",
        input: "#DCE6DF",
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
