import next from "eslint-config-next/core-web-vitals";
import typescript from "eslint-config-next/typescript";

const config = [
  { ignores: [".next/**", "src/generated/**", "tools/**", "design/**", "playwright-report/**", "test-results/**", ".data/**", "next-env.d.ts"] },
  ...next,
  ...typescript,
];

export default config;
