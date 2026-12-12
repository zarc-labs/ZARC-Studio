# Legacy native-project and functional-workspace authoring

Compatibility-only migration of the old ZARC public browser Studio into ZARC-Studio. The modern Studio Lab is the primary application. This isolated editor preserves the old project and workspace schemas, guided inputs and existing browser authoring behavior while they are reconciled into the modern application. It does not execute ZARC firmware in the browser.

The original JavaScript, page markup and three existing regression scripts are imported byte-for-byte from ZARC commit `fc0afd07c0440d4b43b75f773f09936a371efd8d`. See origin.json for the source and Git blob IDs. They remain MIT-licensed; see the [upstream MIT license](https://github.com/zarc-labs/ZARC/blob/fc0afd07c0440d4b43b75f773f09936a371efd8d/LICENSE). New compatibility shell code is MIT. The built output also includes the existing upstream shared Three.js asset and its license; it is not vendored into the Studio source tree.

On a trusted, clean local ZARC checkout at the chosen exact revision, build and serve the legacy compatibility page:

    python3 -B legacy/portal/build.py --source /path/to/ZARC --commit EXACT_COMMIT --output /tmp/legacy-studio-site
    python3 -m http.server 8760 --bind 127.0.0.1 --directory /tmp/legacy-studio-site

Open http://127.0.0.1:8760/engineering-studio.html. The builder reads the upstream product case catalog and topology fixture from that checkout and copies the shared Three.js asset and notice from its committed tree. It does not require the old ZARC website page or its Studio JavaScript. No arbitrary native topology or firmware execution is admitted by this compatibility editor.

The migration workflow runs the original two contract tests and browser journey against the standalone output. Keep the corresponding upstream implementation until the CI proves parity and the ZARC portal and product regression references are reconciled. Product acceptance remains NOT RUN; do not infer physics, target or hardware validation from these authoring checks.
