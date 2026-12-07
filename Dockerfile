# syntax=docker/dockerfile:1.7
# Builds one service binary for linux/amd64 or linux/arm64, cross-compiled on the build host.
#   docker buildx build --platform linux/amd64,linux/arm64 --build-arg SERVICE=core-service .
ARG SERVICE=core-service

FROM --platform=$BUILDPLATFORM rust:1-slim-bookworm AS build
ARG SERVICE
ARG TARGETARCH
ARG BUILDARCH
WORKDIR /src
COPY Cargo.toml Cargo.lock ./
COPY services ./services
RUN --mount=type=cache,target=/usr/local/cargo/registry \
    --mount=type=cache,id=kotasiaga-target-${TARGETARCH},target=/src/target \
    set -eu; \
    if [ "$TARGETARCH" = "$BUILDARCH" ]; then \
      cargo build --release --locked -p ${SERVICE}; \
      cp target/release/${SERVICE} /app; \
    else \
      case "$TARGETARCH" in \
        arm64) triple=aarch64-unknown-linux-gnu; gcc=aarch64-linux-gnu; pkgs="gcc-aarch64-linux-gnu libc6-dev-arm64-cross" ;; \
        amd64) triple=x86_64-unknown-linux-gnu; gcc=x86_64-linux-gnu; pkgs="gcc-x86-64-linux-gnu libc6-dev-amd64-cross" ;; \
        *) echo "unsupported TARGETARCH $TARGETARCH" >&2; exit 1 ;; \
      esac; \
      apt-get update && apt-get install -y --no-install-recommends $pkgs && rm -rf /var/lib/apt/lists/*; \
      rustup target add $triple; \
      upper=$(echo $triple | tr 'a-z-' 'A-Z_'); \
      export CARGO_TARGET_${upper}_LINKER=${gcc}-gcc "CC_${triple}=${gcc}-gcc" "AR_${triple}=${gcc}-ar"; \
      cargo build --release --locked -p ${SERVICE} --target $triple; \
      cp target/$triple/release/${SERVICE} /app; \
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
