import type { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import Institution from "../models/Institution";
import { JWT_SECRET } from "../config/env";
import { runWithInstitutionScope } from "../tenancy/tenantScope";

const publicRequests = new Set([
  "POST /api/auth/login",
  "POST /api/auth/register",
  "POST /api/auth/forgot-password/verify",
  "POST /api/auth/forgot-password/reset",
  "POST /api/institutions/register",
]);

function isPublicRequest(method: string, path: string): boolean {
  if (publicRequests.has(method + " " + path)) return true;
  return method === "GET" && /^\/api\/institutions\/lookup\/[^/]+$/.test(path);
}

export async function tenantScopeMiddleware(
  req: Request & { user?: any },
  res: Response,
  next: NextFunction
) {
  const path = (req.path || "/").replace(/\/+$/, "") || "/";
  if (req.method === "GET" && path === "/api/health") return next();
  if (isPublicRequest(req.method, path)) return next();

  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith("Bearer ")) {
    return res.status(401).json({ message: "Sign in to access this institution." });
  }

  try {
    const token = authHeader.slice("Bearer ".length);
    const decoded = jwt.verify(token, JWT_SECRET) as any;
    const institutionId = decoded.institutionId;
    if (!institutionId) {
      return res.status(401).json({ message: "This account is not linked to an institution." });
    }

    const institution = await Institution.findOne({
      _id: institutionId,
      isActive: true,
    }).select("_id");

    if (!institution) {
      return res.status(403).json({ message: "This institution is unavailable." });
    }

    decoded.role = String(decoded.role || "").toLowerCase();
    req.user = decoded;
    runWithInstitutionScope(institution._id, next);
  } catch {
    return res.status(401).json({ message: "Your session is invalid or has expired." });
  }
}
