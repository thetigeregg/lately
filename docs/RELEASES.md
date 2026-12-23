# Releases

Every merge to `main` runs `.github/workflows/release.yml`, which:

1. Runs the linter and tests, then bumps the version from the Conventional Commits since the last tag, updates `CHANGELOG.md`, and pushes the release commit and tag.
2. If the app itself changed since the last upload (not just docs, CI, or tooling), builds **App PROD** with fastlane (`ios/fastlane/`) and uploads it to TestFlight. The build number is one more than the latest there, and the uploaded commit is tagged `testflight/<build number>`.

Run the workflow by hand (**Actions → Release → Run workflow**) to build the current `main` again without a new version, for example after fixing a signing problem.

Lately and Lately Dev are separate apps with separate data. To move over, save a backup in Lately Dev and restore it in Lately.

## One-time TestFlight setup

The upload step stays off until this is done. It shares the sister apps' Apple team, API key, and match repo.

1. **App record.** App Store Connect → Apps → **+** → New App, with bundle ID `io.github.thetigeregg.lately` and any SKU. The store name must be unique; the home screen name stays "Lately".
2. **App Store profile.** Create it once from the Mac, since CI only reads signing assets:

   ```bash
   cd ios && bundle install
   bundle exec fastlane match appstore
   ```

   It asks for the match password and an Apple ID, reuses the team's certificate, and adds a profile for Lately to the match repo.

3. **Secrets.** Repo → Settings → Environments → `production`, with the same values as the sister apps:
   - `APP_STORE_CONNECT_API_KEY_ID`, `APP_STORE_CONNECT_API_ISSUER_ID`, and `APP_STORE_CONNECT_API_KEY` (the `.p8` file, base64-encoded)
   - `MATCH_PASSWORD`
   - `MATCH_GIT_BASIC_AUTHORIZATION`: `base64("<github-user>:<token>")`, with a token that can read the match repo
4. **Turn it on.** Set the repository variable `TESTFLIGHT_ENABLED` to `true` (Settings → Secrets and variables → Actions → Variables; the workflow can't see it in the environment), then run the workflow by hand.

## Optional workflows

| Variable (`true` to enable) | What it turns on                              | Also needs                       |
| --------------------------- | --------------------------------------------- | -------------------------------- |
| `CLAUDE_ENABLED`            | Claude reviews on PRs, and `@claude` mentions | Secret `CLAUDE_CODE_OAUTH_TOKEN` |
| `CODEQL_ENABLED`            | CodeQL scans                                  | A public repo or a paid plan     |

## Pushing releases to a protected `main`

`main` only accepts pull requests, but each release pushes a version commit. The sister apps' GitHub App is allowed past that rule. To set it up here:

1. Give the app access to this repo: GitHub → Settings → Applications → Configure → Repository access.
2. Add its private key as the repository secret `AUTOCOMMIT_APP_PRIVATE_KEY` (not in the environment).
3. Set the repository variable `AUTOCOMMIT_CLIENT_ID` to the same value as in the sister apps.
4. Only then add the rules for `main`, with the app as a bypass actor.

Without the variable, releases push with the workflow's own token, which works only while `main` has no rules.
