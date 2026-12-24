# Security

bairn is a personal-archive tool. The threat model is small
(single household, single account, operator's own credentials)
and so is the maintainer surface. This document describes how to
report a security issue and what each release ships for
verification.

## Reporting a vulnerability

Email reports to **andrew@dunn.dev** with the subject line
`[SECURITY] bairn`. Include:

- The version of bairn affected (commit SHA or tag).
- A description of the issue and the security impact.
- Steps to reproduce, where applicable.
- Whether you intend to disclose publicly, and any timeline you
  prefer.

I will acknowledge receipt within seven days. From there, the
goal is to either ship a fix or coordinate public disclosure
within thirty days, whichever you and I agree is appropriate.

## Credentials on disk

bairn writes one credential file: `session.json` next to the state
file, holding a Famly device id and the last session access token. It
is created `0600`, replaced atomically, never logged, and never receives a
token while `FAMLY_ACCESS_TOKEN` is set. The password is never
written. Anyone who can read the file can act as the Famly session
until it expires or you change your password; treat it like a
credential, and delete it to force a fresh login. The Immich key is
never stored by bairn; its scope is exactly `asset.upload`, `album.read`,
`album.create`, `albumAsset.create`, `tag.create` and `tag.asset`.

## In scope

- Credential leakage: state file, log lines, error messages, EXIF
  embedded in saved photos.
- Authentication bypass against the Famly client.
- Code execution via crafted Famly responses, photo bytes, or
  the drift manifest.
- Race conditions or file-locking flaws that could corrupt the
  state file.
- Pipeline / supply chain issues that would let a malicious build
  pass our release gate (cosign, SBOM, or SLSA verification gaps).

## Out of scope

- The vendor's terms of service. bairn's posture is documented in
  [`NOTICE.md`](NOTICE.md); that is a contract decision, not a
  security issue.
- Issues that depend on running bairn against an account the
  operator does not own. The contract says don't.
- Theoretical issues without a concrete attack path.

## Supply chain

Each tagged release ships, per binary:

- A SHA-256 file (`<binary>.sha256`).
- A cosign signature bundle (`<binary>.bundle`).
- A CycloneDX SBOM (`<binary>.sbom.json`).
- A SLSA v1.0 provenance attestation. It is also named
  `<binary>.bundle`, but sits in a separate `provenance` package, so
  save it under another name.

The GitLab Release page links all of them. The GitHub release carries
the same files, with the provenance under a name of its own. The container image,
`registry.gitlab.com/dunn.dev/bairn/cli:<tag>`, is signed too.

From v0.10.0 on, all of these signatures are made with the dunn.dev
signing key. v0.9.2 and older are signed keyless; verify them with the
commands in the
[v0.9.2 version of this file](https://gitlab.com/dunn.dev/bairn/-/blob/v0.9.2/SECURITY.md#supply-chain).

Fetch the public key, a binary and its two bundles:

    tag=v0.10.1
    packages=https://gitlab.com/api/v4/projects/dunn.dev%2Fbairn/packages/generic
    curl -fL -o estate.pub https://gitlab.com/dunn.dev/pipeline/-/raw/main/containers/estate.pub
    curl -fLO "$packages/bairn/$tag/bairn-linux-amd64"
    curl -fLO "$packages/bairn/$tag/bairn-linux-amd64.bundle"
    curl -fL -o bairn-linux-amd64.provenance.bundle "$packages/provenance/$tag/bairn-linux-amd64.bundle"

Verify the binary signature:

    cosign verify-blob \
      --key estate.pub \
      --insecure-ignore-tlog=true \
      --bundle bairn-linux-amd64.bundle \
      bairn-linux-amd64

Verify the SLSA provenance:

    cosign verify-blob-attestation \
      --key estate.pub \
      --insecure-ignore-tlog=true \
      --type slsaprovenance1 \
      --bundle bairn-linux-amd64.provenance.bundle \
      bairn-linux-amd64

Verify the container image:

    cosign verify \
      --key estate.pub \
      --insecure-ignore-tlog=true \
      registry.gitlab.com/dunn.dev/bairn/cli:v0.10.1

These signatures are not recorded in a public transparency log, so the
commands need `--insecure-ignore-tlog=true` and cosign prints a warning
about it. The signature is still checked against the key.

If a verification fails, do not run the binary or the image. Open an
issue on [GitLab](https://gitlab.com/dunn.dev/bairn/-/issues) or
[GitHub](https://github.com/andrewdunndev/bairn/issues).

Build details are in [`.gitlab-ci.yml`](.gitlab-ci.yml) and in the
catalog components it includes, at
[`gitlab.com/dunn.dev/pipeline`](https://gitlab.com/dunn.dev/pipeline).
