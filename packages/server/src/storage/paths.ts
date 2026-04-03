import { join } from "node:path";

const DATA_DIR = process.env.NEXORA_DATA_DIR ?? "./data";

export function getDataDir() { return DATA_DIR; }
export function getConversationsDir() { return join(DATA_DIR, "conversations"); }
export function getMemoryDir() { return join(DATA_DIR, "memory"); }
export function getTracesDir() { return join(DATA_DIR, "traces"); }
export function getCostDir() { return join(DATA_DIR, "cost"); }
export function getProposalsDir() { return join(DATA_DIR, "proposals"); }
