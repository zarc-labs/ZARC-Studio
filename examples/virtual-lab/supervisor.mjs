// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0
// Example-facing re-export. The implementation of LabSupervisor,
// LocalDeploymentCoordinator, serveDeploymentControl and ZoneRecoveryController
// lives in the covered services tree at services/service-orchestration.mjs; this
// file only keeps the documented example import path in examples/virtual-lab/README.md
// resolving. See that module for the loopback/local scope and no-claim limits.
export {
  LabSupervisor,
  LocalDeploymentCoordinator,
  serveDeploymentControl,
  ZoneRecoveryController,
} from '../../services/service-orchestration.mjs';
