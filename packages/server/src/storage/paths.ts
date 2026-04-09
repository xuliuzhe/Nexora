import { join } from "node:path";

function getDataDir() {
  return process.env.NEXORA_DATA_DIR ?? "./data";
}

export { getDataDir };
export function getMemoryDir() { return join(getDataDir(), "memory"); }
export function getTracesDir() { return join(getDataDir(), "traces"); }
export function getCostDir() { return join(getDataDir(), "cost"); }
export function getProposalsDir() { return join(getDataDir(), "proposals"); }
export function getChannelsDir() { return join(getDataDir(), "channels"); }
export function getTasksDir() { return join(getDataDir(), "tasks"); }
export function getAgentsDir() { return join(getDataDir(), "..", "agents"); }
export function getSkillsDir() { return join(getDataDir(), "skills"); }
export function getPresetsDir() { return join(getDataDir(), "presets"); }
