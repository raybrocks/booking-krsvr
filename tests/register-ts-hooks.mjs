import { existsSync } from "node:fs";
import { registerHooks } from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const REPO_ROOT = process.cwd();

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith("@/")) {
      const rel = specifier.slice(2);
      const tsCandidate = path.join(REPO_ROOT, `${rel}.ts`);
      if (existsSync(tsCandidate)) {
        return nextResolve(pathToFileURL(tsCandidate).href, context);
      }
      const indexCandidate = path.join(REPO_ROOT, rel, "index.ts");
      if (existsSync(indexCandidate)) {
        return nextResolve(pathToFileURL(indexCandidate).href, context);
      }
    }

    if (
      (specifier.startsWith("./") || specifier.startsWith("../")) &&
      !/\.[a-z0-9]+$/i.test(specifier) &&
      context.parentURL?.startsWith("file://")
    ) {
      const parentPath = fileURLToPath(context.parentURL);
      const candidatePath = new URL(`${specifier}.ts`, pathToFileURL(parentPath)).pathname;
      if (existsSync(candidatePath)) {
        return nextResolve(`${specifier}.ts`, context);
      }
      const indexCandidate = new URL(`${specifier}/index.ts`, pathToFileURL(parentPath)).pathname;
      if (existsSync(indexCandidate)) {
        return nextResolve(`${specifier}/index.ts`, context);
      }
    }
    return nextResolve(specifier, context);
  },
});
