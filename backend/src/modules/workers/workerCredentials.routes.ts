import { Router, type Request } from "express";
import { asyncHandler } from "../../shared/errors/async-handler";
import { AppError } from "../../shared/errors/app-error";
import { requireAuth, requireSuperAdmin } from "../auth/auth.middleware";
import {
  getWorkerCredentialsOverview, issueWorkerCredential, retirePreviousWorkerCredential,
  revokeWorkerCredential, rotateWorkerCredential,
} from "./workerCredentials.service";

export const workerCredentialsRouter = Router();

workerCredentialsRouter.use(requireAuth, requireSuperAdmin, (_req, res, next) => {
  res.setHeader("Cache-Control", "no-store");
  next();
});

workerCredentialsRouter.get("/", asyncHandler(async (_req, res) => {
  res.json(await getWorkerCredentialsOverview());
}));

workerCredentialsRouter.post("/", asyncHandler(async (req, res) => {
  const workerId: unknown = req.body?.workerId;
  if (typeof workerId !== "string") throw new AppError(400, "Indica el ID del worker.");
  res.status(201).json(await issueWorkerCredential(workerId.trim(), actor(req)));
}));

workerCredentialsRouter.post("/:workerId/rotate", asyncHandler(async (req, res) => {
  res.json(await rotateWorkerCredential(...mutation(req)));
}));

workerCredentialsRouter.post("/:workerId/retire-previous", asyncHandler(async (req, res) => {
  res.json(await retirePreviousWorkerCredential(...mutation(req)));
}));

workerCredentialsRouter.post("/:workerId/revoke", asyncHandler(async (req, res) => {
  res.json(await revokeWorkerCredential(...mutation(req)));
}));

function actor(req: Request): string {
  if (!req.session?.email) throw new AppError(401, "No autorizado");
  return req.session.email;
}

function mutation(req: Request): [workerId: string, revision: number, actor: string] {
  const { workerId } = req.params;
  const revision: unknown = req.body?.revision;
  if (typeof workerId !== "string" || workerId.length === 0 || workerId.length > 128 ||
    typeof revision !== "number" || !Number.isSafeInteger(revision) || revision < 1) {
    throw new AppError(400, "La solicitud de credencial no es válida.");
  }
  return [workerId, revision, actor(req)];
}
