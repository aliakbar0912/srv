import nextCore from "eslint-config-next";
import coreWebVitals from "eslint-config-next/core-web-vitals";
import typescript from "eslint-config-next/typescript";

const flat = (mod) => (Array.isArray(mod) ? mod : mod && Array.isArray(mod.default) ? mod.default : mod && mod.default ? [mod.default] : []);

export default [
  {
    ignores: ["node_modules/**", ".next/**", "out/**", "next-env.d.ts"],
  },
  ...flat(nextCore),
  ...flat(coreWebVitals),
  ...flat(typescript),
  {
    rules: {
      // data-loading-on-mount is a deliberate pattern in this dashboard; the
      // heuristic flags legitimate fetch-then-setState effects.
      "react-hooks/set-state-in-effect": "warn",
      "react-hooks/immutability": "warn",
    },
  },
];
