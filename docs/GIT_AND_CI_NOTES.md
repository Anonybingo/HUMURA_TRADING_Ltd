# Git, CI and hosting notes (SHA-256 repository)

Written 2026-12-22. The GitHub repository for this project uses git's **SHA-256 object format** (64-character object
ids). This file records what was verified, what was not, and how to bring the repository up to date with checkpoint 1.

## 1. What a SHA-256 repository means

From the sources below:

- GitHub's SHA-256 repositories are in **public preview**, on github.com and GitHub Enterprise Cloud with data residency.
- The hash algorithm is fixed when the repository is created. There is no in-place conversion, and nothing can be
  pushed or fetched between a SHA-1 and a SHA-256 repository. Forks and clones keep the parent's algorithm.
- GitHub CLI and GitHub Desktop cannot create SHA-256 repositories. Git 2.30 or newer is needed (2.41 or newer to
  clone an empty SHA-256 repository).
- Third-party tools must support SHA-256 and scripts must not assume 40-character ids.
- Check a clone with `git rev-parse --show-object-format` (prints `sha256`).

Sources: [Working with SHA-256 Git repositories on GitHub](https://www.c-sharpcorner.com/article/working-with-sha-256-git-repositories-on-github),
[GitHub SHA-256 repositories public preview](https://securityonline.info/github-sha-256-repositories-public-preview/).
These sources say nothing about the Actions service, Dependabot, CodeQL, GitHub Apps or Git LFS with SHA-256
repositories. Treat all of them as **unverified**: the first run is the test.

## 2. CI: `actions/checkout`

`.github/workflows/db-tests.yml` uses `actions/checkout@v7` with `persist-credentials: false`.

- The [release notes](https://github.com/actions/checkout/releases) for **v6.0.3** say "Fix checkout init for SHA-256
  repositories" and "expand merge commit SHA regex and add SHA-256 test cases". Releases before v6.0.3 (v4, v5,
  v6.0.0 to v6.0.2) must not be used with this repository. The rule is v7, or v6.0.3 and newer.
- The v7 notes do not repeat the SHA-256 line. That v7 contains the fix is inferred from the release order. The first
  run on your repository is the real confirmation: the workflow prints `git rev-parse --show-object-format` and HEAD.
- Optional hardening: pin the action to a full commit instead of a tag. `actions/checkout` itself is a SHA-1
  repository, so its commit ids are 40 characters:
  `git ls-remote https://github.com/actions/checkout refs/tags/v7.0.1`
- The workflow triggers on pushes to `main`. If your default branch has another name, edit `branches:` (pull requests
  and manual runs work regardless).
- The workflow was validated as YAML only. It has **never run on GitHub**.

## 3. Tools that touch the repository

| Tool                                  | Status                                                                                                                                                                                                                                                                            |
| ------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Vercel                                | [Documented as supported](https://createwith.com/tool/vercel/updates/vercel-adds-support-for-github-sha-256-repositories) for GitHub SHA-256 repositories with no extra configuration, on every plan (page dated 10 Dec 2026). `VERCEL_GIT_COMMIT_SHA` will be 64 hex characters. |
| Supabase GitHub integration           | Not documented for SHA-256. See section 4.                                                                                                                                                                                                                                        |
| Sentry                                | Do not assume 40-character ids in release names or build ids. Untested.                                                                                                                                                                                                           |
| Dependabot, CodeQL, other GitHub Apps | Unverified.                                                                                                                                                                                                                                                                       |
| Git LFS                               | Unverified. `.gitattributes` deliberately has no LFS filters.                                                                                                                                                                                                                     |

## 4. Supabase GitHub integration

The [integration docs](https://supabase.com/docs/guides/deployment/branching/github-integration) cover enabling it
(Project Settings, Integrations), the working directory, `supabase/config.toml`, per-push migration runs on branches
and "Deploy to production". They say nothing about SHA-256 repositories or about which plans include branching, so the
combination is **untested**. If you enable it:

1. Hosted migration history already matches the repository: the 12 `schema_migrations` versions equal the filename
   timestamps (`20261219000100` to `20261219001200`), and each stored migration is byte-identical to its file. A push to the
   production branch therefore has nothing to re-apply.
2. A migration you push to the production branch is applied automatically when "Deploy to production" is on. Apply
   and test a migration first, then push it.
3. This checkpoint has no `supabase/config.toml` yet. It will be added with the application scaffold.
4. Preview branches run `supabase/seed.sql`. Ours **raises on purpose** unless `app_settings.environment` is
   `"development"`, so a preview branch would fail to seed. Disable seeding for branches in `config.toml`
   (`[db.seed] enabled = false`; check the current CLI reference when you add the file).
5. Do not declare storage buckets in `config.toml`: migration 6 already creates them in SQL.
6. Check the dashboard for whether your plan includes branching.

## 5. Bring your repository up to date with checkpoint 1 (Windows)

Your repository already holds the first checkpoint, which was built before the hardening. The migrations changed in
place (at least 2, 4 and 9) because nothing had been applied anywhere when they changed; the hosted project was
verified empty before the final versions were applied. From now on, **never edit an applied migration**: add a new
one. `scripts/db/check-migration-checksums.sh` enforces this in CI.

In PowerShell (adjust the two paths):

```powershell
Expand-Archive -Path "$HOME\Downloads\HUMURA-platform-checkpoint-1-hardened.zip" -DestinationPath "$HOME\Downloads\humura-unzipped" -Force
robocopy "$HOME\Downloads\humura-unzipped\humura-platform" "C:\path\to\your\humura-platform" /E /XD .git node_modules .next
cd C:\path\to\your\humura-platform
git rev-parse --show-object-format        # must print: sha256
git status                                # modified: hardened migrations and tests; new: migrations 10-12, seed.sql, scripts, workflow, docs
git add --renormalize .                   # only if git reports line-ending changes
git add -A
git commit -m "Checkpoint 1: hardened database layer"
git push
```

`robocopy` exit codes below 8 mean success. `.gitattributes` forces LF in scripts and SQL; the checksum guard and the
CI line-ending check both depend on it.

## 6. Not verified

- The workflow on GitHub (never run), and every item marked unverified above.
- A throwaway SHA-256 repository test of `.gitignore` and `.gitattributes` (`git check-ignore`, `git ls-files --eol`,
  a CRLF checkout). The session's safety check blocked that script, so only a static check of the patterns was done.
  Run those git commands yourself on your Windows clone if you want proof.
- Real Supabase Auth: the database reads the `aal` claim of the JWT, and the tests simulate that claim. A real MFA
  sign-in will be exercised in Phase 3.
- Realtime on hosted: `orders` is in the `supabase_realtime` publication, and `authenticated` has column-level SELECT
  on it. How Realtime applies column grants will be checked in Phase 4/5 with the real stack.
- PostgreSQL version: the test suite runs on PostgreSQL 16, hosted is 17.12. Definitions, privileges and function
  bodies fingerprint identically (see `CHECKPOINT_1.md`); runtime behavior differences between 16 and 17 are not covered.
- `supabase test db` and the Supabase CLI (not installable in the build sandbox). The suite uses `pg_prove` directly.
