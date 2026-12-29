# Genesis supplier demonstration

Open the cockpit and select **Genesis demo**. The guided sequence combines
vehicle context, supplier interface review, data-quality faults and evidence
export. Use **Inspect vehicle** to return to the existing interactive 3D twin.
Use the engineering workspaces for architecture and project verification.

## Presenter sequence

1. Start the reference simulation and inspect the active project and vehicle.
2. Select the alternate supplier and run the fixture check. The declared
   temperature is converted from kelvin to Celsius.
3. Select the incompatible supplier to show semantic rejection. Select the
   alternate supplier again and choose stale or missing data to demonstrate
   refusal of invalid samples.
4. Export the fixture review. Open verification for the active project's
   existing verification tools and evidence.

## Scope and limitations

The supplier fixtures are illustrative, local and independent of the active
project's simulation. The guided checks do not replace an OAIF conformance
suite, deploy a supplier ECU, or establish physical safety qualification.
The existing simulation controls operate on the active Studio project.
The exported JSON contains the fixture, mapping decision and sample result.
Architecture cost estimates, production deployment and real supplier IP
isolation remain outside this guided demonstration.

## Verification

Run `node --test tests/supplier-demo.test.mjs` for the fixture checks. Use the
repository's normal test and browser smoke workflows for full integration
verification. Check keyboard navigation, modal dismissal and the existing
vehicle, architecture and verification workspaces in a browser.
