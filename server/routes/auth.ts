import express from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import User from "../models/User";
import Room from "../models/Room";
import GateConfig from "../models/GateConfig";
import Institution from "../models/Institution";
import { authMiddleware } from "../middleware/auth";
import { JWT_SECRET } from "../config/env";
import { runWithInstitutionScope } from "../tenancy/tenantScope";

const router = express.Router();
const supportedRoles = new Set(["student", "admin", "gatekeeper"]);

const escapeRegex = (value: string) =>
  value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function normalizeCode(value: unknown): string {
  return typeof value === "string" ? value.trim().toUpperCase() : "";
}

function registerIdRegex(value: string): RegExp {
  return new RegExp("^\\s*" + escapeRegex(value.trim()) + "\\s*$", "i");
}

async function findInstitution(code: unknown) {
  const normalizedCode = normalizeCode(code);
  if (!normalizedCode) return null;
  return Institution.findOne({ code: normalizedCode, isActive: true }).select(
    "+gatekeeperInviteCode"
  );
}

function institutionPayload(institution: any, includeStaffCode = false) {
  return {
    id: String(institution._id),
    name: institution.name,
    code: institution.code,
    type: institution.type,
    ...(includeStaffCode
      ? { gatekeeperInviteCode: institution.gatekeeperInviteCode }
      : {}),
  };
}

function userPayload(user: any, institution: any) {
  return {
    id: String(user._id),
    registerId: user.registerId,
    name: user.name,
    phone: user.phone,
    role: String(user.role).toLowerCase(),
    gateNumber: user.gateNumber,
    roomNumber: user.roomNumber,
    hostelBlock: user.hostelBlock,
    profileImage: user.profileImage,
    institutionId: String(institution._id),
    institutionName: institution.name,
    institutionCode: institution.code,
    institutionType: institution.type,
    ...(String(user.role).toLowerCase() === "admin"
      ? { gatekeeperInviteCode: institution.gatekeeperInviteCode }
      : {}),
  };
}

function signToken(user: any, institution: any) {
  return jwt.sign(
    {
      id: user._id,
      role: String(user.role).toLowerCase(),
      institutionId: String(institution._id),
      institutionCode: institution.code,
      institutionName: institution.name,
      hostelBlock: user.hostelBlock,
      gateNumber: user.gateNumber,
    },
    JWT_SECRET,
    { expiresIn: "7d" }
  );
}

router.post("/register", async (req, res) => {
  try {
    const {
      institutionCode,
      registerId,
      password,
      name,
      phone,
      role: requestedRole,
      roomNumber,
      hostelBlock,
      gateNumber,
      gateCode,
    } = req.body;
    const role = typeof requestedRole === "string" ? requestedRole.trim().toLowerCase() : "";
    const normalizedRegisterId =
      typeof registerId === "string" ? registerId.trim() : "";

    if (!institutionCode || !normalizedRegisterId || !password || !name || !role) {
      return res.status(400).json({ error: "Complete all required fields." });
    }
    if (!supportedRoles.has(role)) {
      return res.status(400).json({ error: "Choose a valid account role." });
    }
    if (role === "admin") {
      return res.status(403).json({
        error: "Create a new institution to register its first administrator.",
      });
    }
    if (String(password).length < 8) {
      return res.status(400).json({ error: "Password must be at least 8 characters." });
    }

    const institution = await findInstitution(institutionCode);
    if (!institution) {
      return res.status(404).json({ error: "Institution code was not found." });
    }

    return runWithInstitutionScope(institution._id, async () => {
      const existingUser = await User.findOne({
        registerId: registerIdRegex(normalizedRegisterId),
      }).select("_id");
      if (existingUser) {
        return res.status(409).json({ error: "This ID already has an account here." });
      }

      let normalizedGateNumber: number | undefined;
      if (role === "gatekeeper") {
        normalizedGateNumber = Number(gateNumber);
        if (
          !Number.isInteger(normalizedGateNumber) ||
          normalizedGateNumber < 1 ||
          normalizedGateNumber > 11
        ) {
          return res.status(400).json({ error: "Gate number must be between 1 and 11." });
        }
        if (
          typeof gateCode !== "string" ||
          gateCode.trim().toUpperCase() !== institution.gatekeeperInviteCode.toUpperCase()
        ) {
          return res.status(403).json({
            error: "Ask your institution administrator for the gate staff invite code.",
          });
        }

        let gate = await GateConfig.findOne({ gateNumber: normalizedGateNumber });
        if (!gate) {
          gate = await GateConfig.create({
            gateNumber: normalizedGateNumber,
            gateCode: institution.gatekeeperInviteCode,
            assigned: false,
          });
        }
        if (gate.assigned) {
          return res.status(409).json({ error: "This gate already has an assigned account." });
        }
      }

      const block = typeof hostelBlock === "string" ? hostelBlock.trim() : "";
      const room = typeof roomNumber === "string" ? roomNumber.trim() : "";
      if (role === "student" && room) {
        const selectedBlock = block || "Main Campus";
        const matchingRoom = await Room.findOne({
          roomNumber: { $regex: new RegExp("^" + escapeRegex(room) + "$", "i") },
          hostelBlock: { $regex: new RegExp("^" + escapeRegex(selectedBlock) + "$", "i") },
        });
        if (!matchingRoom) {
          return res.status(400).json({
            error: "That room is not set up for this institution yet. Leave the room blank or ask an administrator to add it.",
          });
        }
      }

      const hashedPassword = await bcrypt.hash(String(password), 10);
      const user = await User.create({
        institutionId: institution._id,
        registerId: normalizedRegisterId,
        password: hashedPassword,
        name: String(name).trim(),
        phone: typeof phone === "string" ? phone.trim() : undefined,
        role,
        gateNumber: normalizedGateNumber,
        roomNumber: room || undefined,
        hostelBlock:
          role === "gatekeeper"
            ? "Gate " + normalizedGateNumber
            : block || "Main Campus",
      });

      if (role === "gatekeeper" && normalizedGateNumber) {
        await GateConfig.updateOne(
          { gateNumber: normalizedGateNumber, assigned: false },
          { $set: { assigned: true } }
        );
      }

      if (role === "student" && room) {
        await Room.updateOne(
          { roomNumber: user.roomNumber, hostelBlock: user.hostelBlock },
          { $inc: { currentOccupancy: 1 } }
        );
      }

      const token = signToken(user, institution);
      return res.status(201).json({
        success: true,
        user: userPayload(user, institution),
        institution: institutionPayload(
          institution,
          String(user.role).toLowerCase() === "admin"
        ),
        token,
      });
    });
  } catch (error: any) {
    console.error("Registration failed:", error?.message || "Unknown error");
    if (error?.code === 11000) {
      return res.status(409).json({ error: "This account or gate is already registered." });
    }
    return res.status(500).json({ error: "Registration could not be completed." });
  }
});

router.post("/login", async (req, res) => {
  try {
    const { institutionCode, registerId, password, role: requestedRole } = req.body;
    const normalizedRegisterId =
      typeof registerId === "string" ? registerId.trim() : "";
    if (!institutionCode || !normalizedRegisterId || !password) {
      return res.status(400).json({ error: "Enter your institution code, ID, and password." });
    }

    const institution = await findInstitution(institutionCode);
    if (!institution) {
      return res.status(404).json({ error: "Institution code was not found." });
    }

    return runWithInstitutionScope(institution._id, async () => {
      const user = await User.findOne({
        registerId: registerIdRegex(normalizedRegisterId),
      });
      if (!user || !(await bcrypt.compare(String(password), user.password))) {
        return res.status(401).json({ error: "Institution code, ID, or password is incorrect." });
      }

      const role = String(user.role).toLowerCase();
      if (
        requestedRole &&
        role !== String(requestedRole).trim().toLowerCase()
      ) {
        return res.status(403).json({ error: "Select the role assigned to your account." });
      }

      return res.json({
        success: true,
        user: userPayload(user, institution),
        institution: institutionPayload(institution, role === "admin"),
        token: signToken(user, institution),
      });
    });
  } catch (error: any) {
    console.error("Login failed:", error?.message || "Unknown error");
    return res.status(500).json({ error: "Sign in could not be completed." });
  }
});

router.post("/forgot-password/verify", async (req, res) => {
  try {
    const { institutionCode, registerId, role: requestedRole } = req.body;
    const role = typeof requestedRole === "string" ? requestedRole.trim().toLowerCase() : "";
    const normalizedRegisterId =
      typeof registerId === "string" ? registerId.trim() : "";
    if (!institutionCode || !normalizedRegisterId || !supportedRoles.has(role)) {
      return res.status(400).json({
        error: "Enter your institution code, account ID, and role.",
      });
    }

    const institution = await findInstitution(institutionCode);
    if (!institution) {
      return res.status(404).json({ error: "Institution code was not found." });
    }

    return runWithInstitutionScope(institution._id, async () => {
      const user = await User.findOne({
        registerId: registerIdRegex(normalizedRegisterId),
        role,
      }).select("_id registerId name role");
      if (!user) {
        return res.status(404).json({ error: "No matching account was found." });
      }

      const resetToken = jwt.sign(
        {
          id: user._id,
          institutionId: institution._id,
          role,
        },
        JWT_SECRET,
        { expiresIn: "15m" }
      );
      return res.json({
        success: true,
        message: "Account verified.",
        resetToken,
        user: { id: user._id, name: user.name, role },
      });
    });
  } catch (error: any) {
    console.error("Password verification failed:", error?.message || "Unknown error");
    return res.status(500).json({ error: "Account verification could not be completed." });
  }
});

router.post("/forgot-password/reset", async (req, res) => {
  try {
    const { resetToken, newPassword } = req.body;
    if (!resetToken || !newPassword) {
      return res.status(400).json({ error: "Reset token and new password are required." });
    }
    if (String(newPassword).length < 8) {
      return res.status(400).json({ error: "Password must be at least 8 characters." });
    }

    let decoded: any;
    try {
      decoded = jwt.verify(String(resetToken), JWT_SECRET);
    } catch {
      return res.status(400).json({ error: "Reset token expired or invalid." });
    }
    if (!decoded?.id || !decoded?.institutionId) {
      return res.status(400).json({ error: "Reset token expired or invalid." });
    }

    const institution = await Institution.findOne({
      _id: decoded.institutionId,
      isActive: true,
    }).select("_id");
    if (!institution) {
      return res.status(403).json({ error: "This institution is unavailable." });
    }

    return runWithInstitutionScope(institution._id, async () => {
      const user = await User.findById(decoded.id);
      if (!user) {
        return res.status(404).json({ error: "Account was not found." });
      }
      user.password = await bcrypt.hash(String(newPassword), 10);
      await user.save();
      return res.json({ success: true, message: "Password updated. Sign in with the new password." });
    });
  } catch (error: any) {
    console.error("Password reset failed:", error?.message || "Unknown error");
    return res.status(500).json({ error: "Password could not be reset." });
  }
});

router.put("/password", authMiddleware, async (req: any, res) => {
  try {
    const { currentPassword, newPassword } = req.body;
    if (typeof newPassword !== "string" || newPassword.length < 8) {
      return res.status(400).json({ error: "New password must be at least 8 characters." });
    }
    if (typeof currentPassword !== "string" || !currentPassword) {
      return res.status(400).json({ error: "Enter your current password." });
    }

    const user = await User.findById(req.user.id);
    if (!user) return res.status(404).json({ error: "Account was not found." });

    if (!(await bcrypt.compare(currentPassword, user.password))) {
      return res.status(400).json({ error: "Current password is incorrect." });
    }

    user.password = await bcrypt.hash(newPassword, 10);
    await user.save();
    return res.json({ success: true, message: "Password updated successfully." });
  } catch (error: any) {
    console.error("Password update failed:", error?.message || "Unknown error");
    return res.status(500).json({ error: "Password could not be updated." });
  }
});

export default router;
