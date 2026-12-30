import nextVitals from "eslint-config-next/core-web-vitals";
import nextTypescript from "eslint-config-next/typescript";

/** @type {import("eslint").Linter.Config[]} */
const config = [
  {
    ignores: [
      ".next/**",
      "node_modules/**",
      "docs/**",
      "playwright-report/**",
      "test-results/**",
      "scripts/**",
      "coverage/**",
      "public/**",
    ],
  },
  ...nextVitals,
  ...nextTypescript,
];

export default config;
