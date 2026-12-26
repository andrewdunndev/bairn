# Thin runtime layer for bairn. Pairs with the catalog's
# container-image template in `from_artifacts: true` mode: the
# go-release-binary job builds + cosign-signs the binary, this
# Containerfile COPYs it onto scratch. The binary verifiable via
# `cosign verify-blob` is byte-for-byte the binary inside the
# container.
#
# The image holds the static binary and Fedora's CA bundle, nothing
# else: no shell, no package manager. Time zones are compiled in
# (time/tzdata, imported in cmd/bairn/main.go).
#
# No Go toolchain stage. No recompile. Provable parity.
#
# Multi-arch: TARGETARCH is set automatically by the catalog
# container-image template when multi_arch: true. Defaults to amd64
# for single-arch builds. arm64 binaries land in dist/ via
# go-release-binary's parallel:matrix.
#
# Build (via catalog, from a tag pipeline):
#   automatic — go-release-binary -> container-image (from_artifacts)
#
# Run:
#   docker run --rm \
#     -e FAMLY_EMAIL -e FAMLY_PASSWORD \
#     -v ~/Pictures/bairn:/data \
#     registry.gitlab.com/dunn.dev/bairn/cli:latest fetch --max-pages 1

# Source of the CA bundle only. Pinned by digest, so new roots arrive
# as a reviewable bump and ship with the next release.
FROM registry.fedoraproject.org/fedora:45@sha256:e8f557c53f9cf21c1d1ee7a48630a1ab719ce43e3d3685b3c09ece33954eae8e AS certs

FROM scratch

ARG VERSION=dev
ARG TARGETARCH=amd64

WORKDIR /data
COPY --from=certs /etc/pki/ca-trust/extracted/pem/tls-ca-bundle.pem /etc/ssl/certs/ca-certificates.crt
COPY dist/bairn-linux-${TARGETARCH} /bairn

ENV BAIRN_SAVE_DIR=/data \
    BAIRN_STATE_PATH=/data/state.json \
    BAIRN_LOG_FORMAT=json

ENTRYPOINT ["/bairn"]
CMD ["fetch"]

LABEL org.opencontainers.image.source="https://gitlab.com/dunn.dev/bairn" \
      org.opencontainers.image.description="bairn -- personal photo archive for Famly-using households (Go CLI)" \
      org.opencontainers.image.licenses="MIT" \
      org.opencontainers.image.version="${VERSION}"
