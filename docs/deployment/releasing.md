# Release Haku

A tag on main, such as `v0.1.0`, or a [patch](#make-a-patch) on its release branch, publishes that version: one image for amd64 and arm64 at `ghcr.io/satorusaka/haku`, and a GitHub release with the files to install it. The tag is the only place the version is written. The [Release workflow](../../.github/workflows/release.yml) does the rest.

## Versions

- **Patch** (0.1.1) has fixes only and no migrations, so putting the old version back needs no backup. It has to work with the `compose.yaml` of the earlier patches, because people get it with a pull.
- **Minor** (0.2.0) can have features, migrations and breaking changes.
- **Candidate** (0.2.0-rc.1) rehearses a release. It uses the notes of the version it is for.

| Image tag | Moves |
| --- | --- |
| `0.1.0`, `0.1.0-rc.1` | Never |
| `0.1` | To each 0.1.x release. The `compose.yaml` of those releases runs it. |
| `latest` | To each newest stable release |
| `edge` | To each commit on main that passes the checks |

The database of `edge` can be ahead of every release. Going back from it to a release needs a backup from before.

## Make a release

1. Run `node deploy/release.mjs changes` to list the settings and migrations that changed since the last stable release, and whether `compose.yaml` did.
2. Write a `## 0.2.0` section at the top of [CHANGELOG.md](../../CHANGELOG.md) and merge it. People [update](../../apps/docs/content/use/update.md) by changing the version in `.env` and keep their `compose.yaml`, so when it changed, say under Migration steps whether they need the new one. Use these headings, in this order, and leave out the empty ones: Breaking changes, New or changed settings, Migration steps, What’s new, Fixes. Put the most important points first: Studio’s About page shows the first six under What’s new and links to the rest.
3. In the same pull request, give the website the version and its day, as [its README](../../apps/site/README.md#before-a-release) says.
4. Check it with `node deploy/release.mjs check 0.2.0`. It needs the repository’s tags, and fails when the notes leave out a changed setting or a changed `compose.yaml`, a patch release has a migration, or `haku-sdk` changed without a new version or has features that need a later Haku.
5. Tag the commit on main and push the tag.

```sh
git switch main && git pull
git tag v0.2.0
git push origin v0.2.0
```

The workflow then:

1. repeats that check and runs the tests;
2. builds both architectures and uploads them without a tag;
3. scans each one, and rehearses a fresh install, a failed upgrade, an undone upgrade and a restore, plus an upgrade from the previous release and back;
4. adds the image tags and a signed record of where the image was built;
5. publishes the GitHub release with `compose.yaml`, `example.env` and `SHA256SUMS`;
6. publishes [`haku-sdk`](../sdk/developer-tooling.md#release-it): the stable version if it is new, or a preview for a candidate;
7. puts the website online as it is at the tag, if this is the newest stable release and the tag is on main.

If only one of the last two steps fails, Haku is out. Run its failed job again, or do what its error says. For the website, you can also run [Release site](../../.github/workflows/release-site.yml) on main.

Then put the version's documentation online: add the tag, and the SDK's if it has a new version, to [versions.json](../../apps/docs/versions.json) in a pull request, as [the site's README](../../apps/docs/README.md#versions) says. Leave out candidates.

Nothing is published if a step before the fourth fails. Fix the cause on main and use a new version or candidate number, with its notes under that version. The repository doesn’t let anyone move or delete a `v*` tag, so the failed one stays, and the next release ignores it.

## Make a patch

Features for the next minor version go to main, so a fix that can’t wait for it comes from a branch of its own.

1. Fix it on main first, with a `## 0.3.1` section in CHANGELOG.md below the next minor version’s.
2. The first time, make the branch from the release: `git switch -c release/0.3 v0.3.0`. Later patches go on the same branch.
3. Take only the fix: `git cherry-pick -x <commit>`. In CHANGELOG.md, leave out the section of the next minor version.
4. Check it with `node deploy/release.mjs check 0.3.1`, push the branch, and tag its last commit `v0.3.1`.

The workflow does the same as for any release, except that it leaves the website alone. Afterwards, give the website the version and its day on main, and run [Release site](../../.github/workflows/release-site.yml) there.

To check where an image was built, run `gh attestation verify oci://ghcr.io/satorusaka/haku:0.1.0 --owner satorusaka`.

A [weekly scan](../../.github/workflows/scan-release.yml) of the newest release opens an issue when it finds a serious vulnerability that an update fixes. A patch release with updated packages closes it.
