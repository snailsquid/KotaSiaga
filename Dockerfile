# syntax=docker/dockerfile:1.7

FROM --platform=$BUILDPLATFORM rust:1-slim-bookworm AS build
ARG TARGETARCH
ARG BUILDARCH
RUN set -eu; \
    if [ "$TARGETARCH" != "$BUILDARCH" ]; then \
      case "$TARGETARCH" in \
        arm64) triple=aarch64-unknown-linux-gnu; pkgs="gcc-aarch64-linux-gnu libc6-dev-arm64-cross" ;; \
        amd64) triple=x86_64-unknown-linux-gnu; pkgs="gcc-x86_64-linux-gnu libc6-dev-amd64-cross" ;; \
        *) echo "unsupported TARGETARCH $TARGETARCH" >&2; exit 1 ;; \
      esac; \
      apt-get update && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends $pkgs && rm -rf /var/lib/apt/lists/*; \
      rustup target add "$triple"; \
    fi
WORKDIR /src
COPY Cargo.toml Cargo.lock ./
COPY services ./services
ARG SERVICE=core-service
RUN --mount=type=cache,id=kotasiaga-cargo-registry-${TARGETARCH},target=/usr/local/cargo/registry \
    --mount=type=cache,id=kotasiaga-target-${SERVICE}-${TARGETARCH},target=/src/target \
    set -eu; \
    if [ "$TARGETARCH" = "$BUILDARCH" ]; then \
      cargo build --release --locked -p "${SERVICE}"; \
      cp "target/release/${SERVICE}" /app; \
    else \
      case "$TARGETARCH" in \
        arm64) triple=aarch64-unknown-linux-gnu; under=aarch64_unknown_linux_gnu; upper=AARCH64_UNKNOWN_LINUX_GNU; gcc=aarch64-linux-gnu ;; \
        amd64) triple=x86_64-unknown-linux-gnu; under=x86_64_unknown_linux_gnu; upper=X86_64_UNKNOWN_LINUX_GNU; gcc=x86_64-linux-gnu ;; \
        *) echo "unsupported TARGETARCH $TARGETARCH" >&2; exit 1 ;; \
      esac; \
      export "CARGO_TARGET_${upper}_LINKER=${gcc}-gcc" "CC_${under}=${gcc}-gcc" "AR_${under}=${gcc}-ar"; \
      cargo build --release --locked -p "${SERVICE}" --target "$triple"; \
      cp "target/${triple}/release/${SERVICE}" /app; \
    fi
# /data must exist in the image, owned by nonroot: Docker seeds an empty named volume with the
# mount point's ownership, so without this the volume is root-owned and SQLite cannot create
# its file. Distroless has no shell, so the directory is made here and copied over.
RUN mkdir -p /data

FROM gcr.io/distroless/cc-debian12:nonroot
COPY --from=build /app /app
COPY --from=build --chown=nonroot:nonroot /data /data
USER nonroot
ENTRYPOINT ["/app"]
