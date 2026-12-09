import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/app/**/*.{ts,tsx}",
    "./src/components/**/*.{ts,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        primary: "#6C3BFF",
        secondary: "#A855F7",
        ink: {
          950: "#0B0B0F",
          900: "#111116",
          850: "#17171F",
          800: "#1D1D27",
        },
      },
      borderRadius: {
        md: "12px",
        lg: "16px",
      },
      fontFamily: {
        sans: [
          "Plus Jakarta Sans",
          "ui-sans-serif",
          "system-ui",
          "-apple-system",
          "Segoe UI",
          "sans-serif",
        ],
      },
    },
  },
  plugins: [],
};

export default config;
