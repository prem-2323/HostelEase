import GatePass from '../models/GatePass';
import StudentGateState from '../models/StudentGateState';
import GateLog from '../models/GateLog';
import CurfewConfig from '../models/CurfewConfig';
import Institution from '../models/Institution';
import { getCurrentInstitutionId, runWithInstitutionScope } from '../tenancy/tenantScope';
import { GATE_CAMPUS_CUTOFF_HOUR, GATE_CAMPUS_CUTOFF_MINUTE, GATE_CURFEW_CHECK_INTERVAL_MS } from '../config/gate';

let intervalRef: NodeJS.Timeout | null = null;
const configCache = new Map<
  string,
  { value: { curfewHour: number; curfewMinute: number }; cachedAt: number }
>();

async function getCurfewConfig(): Promise<{ curfewHour: number; curfewMinute: number }> {
  const now = Date.now();
  const institutionId = getCurrentInstitutionId();
  if (!institutionId) {
    throw new Error("Institution context is required for curfew settings.");
  }
  const cacheKey = String(institutionId);
  const cached = configCache.get(cacheKey);
  if (cached && now - cached.cachedAt < 60_000) {
    return cached.value;
  }

  const config = await CurfewConfig.findOne({ key: 'default' })
    .select('curfewHour curfewMinute')
    .lean<{ curfewHour: number; curfewMinute: number }>();

  const value = {
    curfewHour: config?.curfewHour ?? GATE_CAMPUS_CUTOFF_HOUR,
    curfewMinute: config?.curfewMinute ?? GATE_CAMPUS_CUTOFF_MINUTE,
  };
  configCache.set(cacheKey, { value, cachedAt: now });
  return value;
}

function getCutoffDate(now: Date, curfewHour: number, curfewMinute: number): Date {
  const cutoff = new Date(now);
  cutoff.setHours(curfewHour, curfewMinute, 0, 0);
  return cutoff;
}

async function lockStateAndPass(userId: string, gatePassId: string, reason: string): Promise<void> {
  const [gateState, gatePass] = await Promise.all([
    StudentGateState.findOne({ userId }),
    GatePass.findOne({ gatePassId, userId }),
  ]);

  if (!gateState || !gatePass) {
    return;
  }

  gateState.attendanceLocked = true;
  await gateState.save();

  if (gatePass.status === 'APPROVED') {
    gatePass.status = 'LATE';
    gatePass.finalStatus = 'LATE';
    await gatePass.save();
  }

  await GateLog.create({
    userId,
    gatePassId,
    type: 'SYSTEM_ACTION',
    timestamp: new Date(),
    metadata: {
      action: 'CURFEW_LOCK',
      reason,
    },
  });

  console.warn(`🚨 Curfew lock: user=${userId}, gatePassId=${gatePassId}, reason=${reason}`);
}

async function runInstitutionCurfewMonitorCycle(): Promise<void> {
  const now = new Date();
  const config = await getCurfewConfig();
  const cutoff = getCutoffDate(now, config.curfewHour, config.curfewMinute);

  const outsideLateStates = await StudentGateState.find({
    currentState: 'OUTSIDE_CAMPUS',
  });

  for (const state of outsideLateStates) {
    const activePass = await GatePass.findOne({
      userId: state.userId,
      status: { $in: ['APPROVED', 'LATE'] },
      expectedReturnTime: { $lt: now },
    })
      .sort({ expectedReturnTime: -1 });

    if (activePass) {
      await lockStateAndPass(state.userId.toString(), activePass.gatePassId, 'OUTSIDE_CAMPUS_AFTER_EXPECTED_RETURN');
    }
  }

  if (now >= cutoff) {
    const insideCampusStates = await StudentGateState.find({ currentState: 'INSIDE_CAMPUS' });

    for (const state of insideCampusStates) {
      const activePass = await GatePass.findOne({
        userId: state.userId,
        status: { $in: ['APPROVED', 'LATE'] },
      })
        .sort({ expectedReturnTime: -1 });

      if (activePass && !activePass.enteredHostelAt) {
        await lockStateAndPass(state.userId.toString(), activePass.gatePassId, 'INSIDE_CAMPUS_AFTER_CURFEW_WITHOUT_HOSTEL_ENTRY');
      }
    }
  }
}

export async function runCurfewMonitorCycle(): Promise<void> {
  const institutions = await Institution.find({ isActive: true }).select("_id");
  for (const institution of institutions) {
    try {
      await runWithInstitutionScope(
        institution._id,
        runInstitutionCurfewMonitorCycle
      );
    } catch (error) {
      console.error("Curfew monitor institution cycle failed:", error);
    }
  }
}

export function startCurfewMonitor(): void {
  if (intervalRef) {
    return;
  }

  const runner = async () => {
    try {
      await runCurfewMonitorCycle();
    } catch (error) {
      console.error('Curfew monitor cycle failed:', error);
    }
  };

  intervalRef = setInterval(runner, GATE_CURFEW_CHECK_INTERVAL_MS);
  void runner();
  console.log(`✅ Curfew monitor started (interval ${GATE_CURFEW_CHECK_INTERVAL_MS}ms)`);
}
