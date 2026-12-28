#Requires -Version 7.2
[CmdletBinding()]
param(
    [string] $SdkRoot = $(if ($env:ANDROID_HOME) { $env:ANDROID_HOME } else { Join-Path $env:LOCALAPPDATA 'Android/Sdk' }),
    [string] $BuildRoot = (Join-Path $PSScriptRoot 'build'),
    [switch] $Beta,
    [switch] $Unsigned
)

$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
$root = Split-Path -Parent $PSScriptRoot
$dashboardVersion = (Get-Content -LiteralPath (Join-Path $root 'VERSION') -Raw).Trim()
if ($dashboardVersion -notmatch '^\d+\.\d+\.\d+$') { throw 'Invalid dashboard version.' }
$versionCode = 0
$versionCodeText = (Get-Content -LiteralPath (Join-Path $PSScriptRoot 'VersionCode.txt') -Raw).Trim()
if (-not [int]::TryParse($versionCodeText, [ref] $versionCode) -or $versionCode -lt 1) { throw 'Invalid Android version code.' }
$versionName = "$dashboardVersion-android.$versionCode"
$tools = Join-Path $SdkRoot 'build-tools/36.0.0'
$systemJar = Join-Path $SdkRoot 'platforms/android-36/android.jar'
if (-not (Test-Path -LiteralPath $systemJar) -or -not (Test-Path -LiteralPath (Join-Path $tools 'aapt2.exe'))) {
    throw 'Android SDK Platform 36 and Build Tools 36.0.0 are required.'
}
$out = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($BuildRoot)
$keystore = Join-Path $out 'debug.keystore'
if ($Beta -and -not $Unsigned -and -not (Test-Path -LiteralPath $keystore -PathType Leaf)) {
    throw "The beta build requires the existing local signing key at $keystore. Pass the original android/build path with -BuildRoot."
}
$cache = Join-Path $out 'standalone-dependencies'
$run = Join-Path $out ([Guid]::NewGuid().ToString('N'))
$assets = Join-Path $run 'assets'
$web = Join-Path $assets 'www'
$classes = Join-Path $run 'classes'
$dex = Join-Path $run 'dex'
foreach ($folder in @($cache, $assets, $classes, $dex)) { [IO.Directory]::CreateDirectory($folder) | Out-Null }

$mavenDir = Join-Path $cache 'apache-maven-3.9.11'
$maven = Join-Path $mavenDir 'bin/mvn.cmd'
if (-not (Test-Path -LiteralPath $maven)) {
    $mavenUrl = 'https://repo.maven.apache.org/maven2/org/apache/maven/apache-maven/3.9.11/apache-maven-3.9.11-bin.zip'
    $mavenZip = Join-Path $cache 'maven.zip'
    curl.exe --fail --silent --show-error --location --output $mavenZip $mavenUrl
    $checksum = (curl.exe --fail --silent --show-error "$mavenUrl.sha512").Trim()
    if ((Get-FileHash -LiteralPath $mavenZip -Algorithm SHA512).Hash -ne $checksum) { throw 'Maven archive checksum mismatch.' }
    Expand-Archive -LiteralPath $mavenZip -DestinationPath $cache -Force
}
$libraryFolder = Join-Path $run 'lib'
& $maven --batch-mode --no-transfer-progress "-Dmaven.repo.local=$cache/maven-local" -f (Join-Path $PSScriptRoot 'standalone-pom.xml') `
    org.apache.maven.plugins:maven-dependency-plugin:3.7.0:copy-dependencies "-DoutputDirectory=$libraryFolder" -DincludeScope=runtime
$dependencies = @(Get-ChildItem -LiteralPath $libraryFolder -Filter '*.jar' | ForEach-Object FullName)
if (-not $dependencies) { throw 'gRPC dependencies did not resolve.' }

$source = Join-Path $PSScriptRoot 'src/com/spoonersystems/androidbeta'
& javac --release 8 -classpath ((@($systemJar) + $dependencies) -join ';') -d $classes `
    (Join-Path $source 'StandaloneActivity.java') (Join-Path $source 'DirectTelemetryClient.java') `
    (Join-Path $source 'GameConnectionStore.java') (Join-Path $source 'BetaUpdateClient.java')
$compiled = Join-Path $run 'classes.jar'
& jar --create --file $compiled -C $classes .
& (Join-Path $tools 'd8.bat') --min-api 30 --lib $systemJar --output $dex $compiled @dependencies

Copy-Item -LiteralPath (Join-Path $root 'app') -Destination $web -Recurse
Copy-Item -LiteralPath (Join-Path $root 'models/holo') -Destination (Join-Path $web 'models') -Recurse
foreach ($overlay in Get-ChildItem -LiteralPath (Join-Path $PSScriptRoot 'web')) {
    Copy-Item -LiteralPath $overlay.FullName -Destination $web -Recurse -Force
}
& (Join-Path $PSScriptRoot 'PrepareDashboard.ps1') -WebRoot $web
Copy-Item -LiteralPath (Join-Path $root 'server/telemetry_schema.bin') -Destination $assets
Copy-Item -LiteralPath (Join-Path $root 'LICENSE'), (Join-Path $root 'THIRD-PARTY.txt') -Destination $assets
$notices = Join-Path $assets 'dependency-notices'
foreach ($dependency in $dependencies) {
    $licenseDir = Join-Path $notices ([IO.Path]::GetFileNameWithoutExtension($dependency))
    $archive = [IO.Compression.ZipFile]::OpenRead($dependency)
    try {
        foreach ($entry in $archive.Entries) {
            if ($entry.Name -match '^(LICENSE|NOTICE|COPYING)(\.[A-Za-z0-9_.-]+)?$') {
                [IO.Directory]::CreateDirectory($licenseDir) | Out-Null
                [IO.Compression.ZipFileExtensions]::ExtractToFile($entry, (Join-Path $licenseDir $entry.Name), $true)
            }
        }
    } finally { $archive.Dispose() }
}

$resources = Join-Path $run 'resources.zip'
$unsignedPath = Join-Path $run 'unsigned.apk'
if ($Beta) {
    Push-Location $root
    try {
        node --test (Join-Path $PSScriptRoot 'tests/direct-telemetry.test.mjs')
        node (Join-Path $PSScriptRoot 'tests/check-standalone.mjs') $web
    } finally { Pop-Location }
}
& (Join-Path $tools 'aapt2.exe') compile --dir (Join-Path $PSScriptRoot 'res') -o $resources
& (Join-Path $tools 'aapt2.exe') link -I $systemJar --manifest (Join-Path $PSScriptRoot 'AndroidManifest.xml') --min-sdk-version 30 --target-sdk-version 36 --version-code $versionCode --version-name $versionName -o $unsignedPath $resources
# Keep ZIP asset paths slash-separated on Windows so Android can open them by path.
& jar --update --file $unsignedPath -C $run assets -C $dex .
$archive = [IO.Compression.ZipFile]::OpenRead($unsignedPath)
try {
    foreach ($asset in @('assets/www/index.html', 'assets/www/js/main.js', 'assets/www/js/direct-bridge.js',
            'assets/www/js/game-actions-panel.js', 'assets/www/js/pages/social.js', 'assets/www/js/tablet-social.js',
            'assets/www/app-js/friends.js', 'assets/www/js/direct-market.js', 'assets/www/js/mining-log.js',
            'assets/www/lib/three/three.module.js')) {
        if (-not $archive.GetEntry($asset)) { throw "APK is missing $asset." }
    }
} finally { $archive.Dispose() }
$aligned = Join-Path $run 'aligned.apk'
& (Join-Path $tools 'zipalign.exe') -f 4 $unsignedPath $aligned
if ($Unsigned) {
    $apk = Join-Path $out "SpoonerSystems-$versionName-Unsigned.apk"
    [IO.File]::Move($aligned, $apk, $true)
    Write-Output "Unsigned APK: $apk"
    Write-Output "SHA-256: $((Get-FileHash -LiteralPath $apk -Algorithm SHA256).Hash.ToLowerInvariant())"
    return
}
if (-not (Test-Path -LiteralPath $keystore)) {
    if ($Beta) { throw 'The existing signing key is no longer available.' }
    & keytool -genkeypair -keystore $keystore -storetype PKCS12 -storepass android -keypass android -alias androiddebugkey -dname 'CN=Spooner Android Local Debug' -keyalg RSA -keysize 2048 -validity 10000
}
$apk = Join-Path $out $(if ($Beta) { "SpoonerSystems-$versionName-Beta.apk" } else { 'SpoonerSystems-Android-Standalone.apk' })
$signed = Join-Path $run 'signed.apk'
& (Join-Path $tools 'apksigner.bat') sign --ks $keystore --ks-pass pass:android --out $signed $aligned
& (Join-Path $tools 'apksigner.bat') verify --verbose $signed
[IO.File]::Move($signed, $apk, $true)
Write-Output "APK: $apk"
if ($Beta) { Write-Output "SHA-256: $((Get-FileHash -LiteralPath $apk -Algorithm SHA256).Hash.ToLowerInvariant())" }
