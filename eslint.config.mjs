import { dirname } from "path";
import { fileURLToPath } from "url";
import { FlatCompat } from "@eslint/eslintrc";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const IGNORE_PATTERNS = [
  ".next/**",
  "node_modules/**",
  "coverage/**",
  "playwright-report/**",
  "dist/**",
  "next-env.d.ts",
  "ecosystem.config.js",
  "**/* copy.ts",
  "**/* copy.tsx",
];
const TYPESCRIPT_UNUSED_VARS_RULE = [
  "warn",
  {
    argsIgnorePattern: "^_",
    varsIgnorePattern: "^_",
    caughtErrorsIgnorePattern: "^_",
  },
];
const PROJECT_RULES = {
  "@typescript-eslint/no-explicit-any": "warn",
  "@typescript-eslint/no-unused-vars": TYPESCRIPT_UNUSED_VARS_RULE,
  "@typescript-eslint/no-unsafe-function-type": "warn",
  "@typescript-eslint/no-non-null-asserted-optional-chain": "warn",
  "prefer-const": "warn",
  "react-hooks/exhaustive-deps": "warn",
  "@next/next/no-img-element": "warn",
  "react/no-unescaped-entities": "warn",
  "no-console": ["warn", { allow: ["warn", "error"] }],
};

const compat = new FlatCompat({
  baseDirectory: __dirname,
});

const eslintConfig = [
  { ignores: IGNORE_PATTERNS },
  ...compat.extends("next/core-web-vitals", "next/typescript"),
  {
    rules: PROJECT_RULES,
  },
];

export default eslintConfig;
