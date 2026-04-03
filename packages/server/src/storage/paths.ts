import { join } from "node:path";

function getDataDir() {
  return process.env.NEXORA_DATA_DIR ?? "./data";
}

export { getDataDir };
export function getConversationsDir() { return join(getDataDir(), "conversations"); }
export function getMemoryDir() { return join(getDataDir(), "memory"); }
export function getTracesDir() { return join(getDataDir(), "traces"); }
export function getCostDir() { return join(getDataDir(), "cost"); }
export function getProposalsDir() { return join(getDataDir(), "proposals"); }
