import { defineConfig, globalIgnores } from "eslint/config";
import next from "eslint-config-next";

export default defineConfig([
  globalIgnores(["public/media/**", ".data/**", "backend/**"]),
  {
    extends: [...next],
  },
]);
