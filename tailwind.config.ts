import type { Config } from "tailwindcss";

const contentGlobs = [
  './src/pages/**/*.{js,ts,jsx,tsx,mdx}',
  './src/components/**/*.{js,ts,jsx,tsx,mdx}',
  './src/app/**/*.{js,ts,jsx,tsx,mdx}',
  './src/features/**/*.{js,ts,jsx,tsx,mdx}'
];

const customScreens = {
  xs: '480px'
} as const;

const semanticColors = {
  background: 'var(--background)',
  foreground: 'var(--foreground)'
} as const;

const config = {
  darkMode: 'class',
  content: contentGlobs,
  theme: {
    extend: {
      screens: customScreens,
      colors: semanticColors
    }
  },
  plugins: []
} satisfies Config;

export default config;
