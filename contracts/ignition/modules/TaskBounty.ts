import { buildModule } from "@nomicfoundation/hardhat-ignition/modules";

export default buildModule("TaskBountyModule", (m) => {
  const taskBounty = m.contract("TaskBounty");
  return { taskBounty };
});
