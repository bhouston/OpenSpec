# VerifyScript checks

```sh
pnpm install --frozen-lockfile
pnpm verify
```

The check verifies 141 functions with VerifyScript 0.0.24 and ends with no diagnostics. It covers the files that `verifyscript.tsconfig.json` lists:

- `src/core/parsers`: code fences, requirement and scenario headers, the sections of a delta and the texts of requirements.
- `src/core/validation`: front matter, indentation, placeholders and scenario counts.
- `src/core/artifact-graph`: glob patterns and the order of artifacts.
- `src/core/command-generation`: command names, escaping for YAML and TOML, and the command files.
- `src/core/completions`: the pieces of the completion scripts for Bash, Fish, PowerShell and Zsh, and their escaping.
- `src/core/change-metadata`: no contracts, because it holds only schemas.
- `src/utils`: line endings, paths, marker blocks, metadata keys, change names and task status.
- `src/core/id.ts`, `src/core/config-values.ts` and `src/core/change-status-policy.ts`.

The contracts state only part of what these functions do. Functions without a contract are not checked.

`node verifyscript.test.mjs` checks more functions with generated inputs. Run `pnpm build` first, because it uses the built files. These inputs are samples and not a proof.
