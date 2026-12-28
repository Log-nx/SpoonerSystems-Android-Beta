# Android beta release process

Run these commands from the root of the Windows checkout. `upstream` is `citizenspooner/SpoonerSystems-Beta` and `origin` is `Log-nx/SpoonerSystems-Android-Beta`. The fork’s `main` mirrors `upstream/main`. Android changes go on `Android-latest`.

## Prepare the upstream merge

```powershell
$localBuild = (Resolve-Path ./android/build).Path
./android/Sync-Upstream.ps1
```

The script fetches the relevant branches, checks that the fork’s `main` can be fast-forwarded, and starts the Android merge in a separate worktree. It includes committed local Android changes when `Android-latest` is ahead of the fork. It prints the worktree path and the exact upstream commit to use for the fork’s `main`. Your current checkout and local settings stay in place.

```powershell
$checkout = Read-Host 'Worktree path printed by Sync-Upstream.ps1'
$syncCommit = Read-Host 'Upstream commit printed by Sync-Upstream.ps1'
git -C $checkout status --short
```

If the merge conflicts, resolve and stage the files in that worktree. For a README conflict, retain the Android download and setup at the top and incorporate the updated upstream Windows instructions below it. Commit the merge once it’s resolved. When both branches already contain the same upstream commit, Git can report that there’s no merge to commit.

## Build the signed candidate

Increase `android/VersionCode.txt` in the worktree above the last published Android version code and commit it with any Android compatibility fixes. The APK uses the checkout’s `VERSION` and that Android code in its version name. If `PrepareDashboard.ps1` reports a changed upstream hook, update the hook and run the build again. Update the download links in the root README after the new release is public.

```powershell
& (Join-Path $checkout 'android/Build.ps1') -Beta -BuildRoot $localBuild
```

The beta build runs the telemetry and dashboard regression tests, signs the APK with the existing `debug.keystore` in `$localBuild`, and prints the versioned APK path and SHA-256 digest. It requires the existing key so tablets can install the update over the previous beta. The APK, key, and worktree live under the original checkout’s ignored `android/build/` directory.

The **Build Android beta** workflow runs the same tests on pushes to `Android-latest` that change the build inputs. You can also run it from the Actions tab. It uploads an aligned, unsigned APK for five days. Download the `spooner-android-unsigned` artifact from the successful run for the release commit and sign it locally with the existing beta key.

```powershell
$unsignedApk = Read-Host 'Path to the extracted unsigned APK'
$signedApk = $unsignedApk -replace '-Unsigned\.apk$', '-Beta.apk'
$signer = Join-Path $env:ANDROID_HOME 'build-tools/36.0.0/apksigner.bat'
& $signer sign --ks (Join-Path $localBuild 'debug.keystore') --out $signedApk $unsignedApk
& $signer verify --verbose --print-certs $signedApk
Get-FileHash -LiteralPath $signedApk -Algorithm SHA256
```

Install the candidate over the previous beta on a tablet. Force-stop and reopen Spooner, confirm it returns to **LIVE** with the saved address and passphrase, then use **Ship Lights** from the pilot seat to verify a default game trigger. Rebuild after any source changes made after testing.

## Push the source and review the release draft

After reviewing the candidate, confirm that the worktree is clean and that `origin` is your fork. Push the exact upstream sync commit to `main` and the tested worktree commit to `Android-latest` in a single operation. Git rejects the push if either remote branch needs a non-fast-forward update.

```powershell
git -C $checkout status --short
git -C $checkout remote get-url --push origin
git -C $checkout rev-parse HEAD
git -C $checkout push --atomic origin "${syncCommit}:refs/heads/main" "HEAD:refs/heads/Android-latest"
git fetch origin refs/heads/main:refs/heads/main
```

On the [fork’s Releases page](https://github.com/Log-nx/SpoonerSystems-Android-Beta/releases), create a **draft** with the tag `v<dashboard version>-android.<version code>`. Use the tested commit shown above as the tag target, attach only the signed APK, mark it as a **pre-release**, and write the release notes without generated contributor credits. Compare the uploaded asset’s SHA-256 digest with the build output.

The Android updater reads public releases from the fork and compares the Android version code in the tag with the installed build. Keep the signed asset’s generated name `SpoonerSystems-<dashboard version>-android.<version code>-Beta.apk` so the updater can find it. Android verifies the APK signature when the user installs the update.

The scripts never publish a release. Review the draft and publish it on GitHub only when you approve that specific beta.
