#Requires -Version 7.2
[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
$root = Split-Path -Parent $PSScriptRoot
$originMain = 'refs/remotes/origin/main'
$originAndroid = 'refs/remotes/origin/Android-latest'
$localAndroid = 'refs/heads/Android-latest'
$upstreamMain = 'refs/remotes/upstream/main'

# Fetch only the branches that participate in this workflow. Leave the user's
# current checkout and local branches alone while resolving and testing the merge.
git -C $root fetch --no-tags origin "refs/heads/main:$originMain" "refs/heads/Android-latest:$originAndroid"
git -C $root fetch --no-tags upstream "refs/heads/main:$upstreamMain"
$syncCommit = (git -C $root rev-parse $upstreamMain).Trim()
git -C $root merge-base --is-ancestor $originMain $syncCommit
$androidCommit = (git -C $root rev-parse $originAndroid).Trim()
if (git -C $root for-each-ref --format='%(refname)' $localAndroid) {
    $localAhead, $remoteAhead = ((git -C $root rev-list --left-right --count "$localAndroid...$originAndroid").Trim() -split '\s+')
    if ([int] $localAhead -gt 0 -and [int] $remoteAhead -gt 0) {
        throw 'Local and fork Android-latest have diverged. Reconcile their changes before preparing a beta.'
    }
    if ([int] $localAhead -gt 0) { $androidCommit = (git -C $root rev-parse $localAndroid).Trim() }
}

$worktrees = Join-Path $PSScriptRoot 'build/worktrees'
[IO.Directory]::CreateDirectory($worktrees) | Out-Null
$checkout = Join-Path $worktrees ('beta-' + [Guid]::NewGuid().ToString('N').Substring(0, 12))
git -C $root worktree add --detach $checkout $androidCommit

Write-Output "Worktree: $checkout"
Write-Output "Upstream commit for the fork's main branch: $syncCommit"
# A conflict keeps the isolated worktree and merge available for resolution.
git -C $checkout merge --no-ff --no-commit $syncCommit
Write-Output 'Review the merge in this worktree, then follow the Android release guide to build and publish.'
