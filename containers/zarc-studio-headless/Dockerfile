# SPDX-License-Identifier: Apache-2.0
# Headless ZARC Studio container distribution definition (PKG-019).
#
# CANDIDATE BUILD DEFINITION ONLY. Nothing in this file is evidence that an
# image was built, scanned, signed, pushed or run. The base image is supplied
# by the operator at build time and must be digest-pinned by the operator's
# own admission process:
#
#   docker build --build-arg BASE_IMAGE=node@sha256:<operator-admitted-digest> ...
#
# The image serves the loopback workspace host headlessly; it contains no
# graphics stack and makes no product or platform qualification claim.
ARG BASE_IMAGE=node:24-bookworm-slim
FROM ${BASE_IMAGE}
WORKDIR /srv/zarc-studio
# Copy only the headless serving surface; dependency installation stays an
# operator-approved offline step outside this definition.
COPY package.json package-lock.json ./
COPY desktop ./desktop
COPY core ./core
COPY lab ./lab
COPY services ./services
COPY runtime ./runtime
COPY diagnostics ./diagnostics
COPY requirements ./requirements
COPY studio ./studio
COPY ui ./ui
COPY index.html ./
EXPOSE 8760
USER node
CMD ["node", "desktop/main.mjs"]