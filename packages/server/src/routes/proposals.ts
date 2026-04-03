import { Hono } from "hono";
import {
  listProposals,
  getProposal,
  updateProposalStatus,
} from "../settlement/proposalStore.js";
import { getProposalsDir } from "../storage/paths.js";

export const proposalRoutes = new Hono()

  // GET /api/proposals — 列出所有提议
  .get("/", async (c) => {
    const dir = getProposalsDir();
    const proposals = await listProposals(dir);
    return c.json(proposals);
  })

  // POST /api/proposals/:id/approve — 审批提议
  .post("/:id/approve", async (c) => {
    const id = c.req.param("id");
    const dir = getProposalsDir();

    const proposal = await getProposal(dir, id);
    if (!proposal) {
      return c.json({ error: `Proposal not found: ${id}` }, 404);
    }

    await updateProposalStatus(dir, id, "approved");
    return c.json({ id, status: "approved" });
  })

  // POST /api/proposals/:id/reject — 拒绝提议
  .post("/:id/reject", async (c) => {
    const id = c.req.param("id");
    const dir = getProposalsDir();

    const proposal = await getProposal(dir, id);
    if (!proposal) {
      return c.json({ error: `Proposal not found: ${id}` }, 404);
    }

    await updateProposalStatus(dir, id, "rejected");
    return c.json({ id, status: "rejected" });
  });
