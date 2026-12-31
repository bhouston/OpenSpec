# VerifyScript checks

Install dependencies with `pnpm install --frozen-lockfile --ignore-scripts`, then run `pnpm verify`. With VerifyScript 0.0.24, the check verifies fifteen functions with no diagnostics. The contracts cover scenario-body detection, selected line-ending normalization guarantees, preservation when ensuring a trailing newline, selected line-ending conversion guarantees, tools that use natural-language skill references, command invocation spelling, next-step selection guarantees, unsafe key detection, front-matter boundary checks, shell quoting, folder-name validation, path separator conversion, and nested-change name flattening. A passing check applies to the stated contracts only; most of the project is not checked.

To run the additional generated-input checks, build first with `pnpm build`, then run `node verifyscript.test.mjs`. These checks sample inputs and do not establish a proof.
