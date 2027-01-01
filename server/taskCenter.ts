import crypto from "node:crypto";

export type TaskStatus = "pending" | "in_progress" | "paused" | "completed" | "cancelled";
export type TaskStepStatus = "pending" | "in_progress" | "completed" | "skipped" | "blocked";

export interface TaskStep {
  id: string;
  title: string;
  module: string;
  status: TaskStepStatus;
  requiresConfirmation: boolean;
  confirmed: boolean;
  requiresOwner: boolean;
  note?: string;
  updatedAt: string;
}

export interface AsuraTask {
  id: string;
  title: string;
  goal: string;
  status: TaskStatus;
  language: "en" | "hi" | "hinglish";
  steps: TaskStep[];
  missingInfo: string[];
  decisionSummary: string;
  createdAt: string;
  updatedAt: string;
  completedAt?: string;
}

interface UserTaskBucket {
  tasks: AsuraTask[];
  updatedAt: number;
}

const MAX_USERS = 200;
const MAX_TASKS_PER_USER = 40;
const taskBuckets = new Map<string, UserTaskBucket>();

function getOrCreateBucket(ownerId: string): UserTaskBucket {
  let bucket = taskBuckets.get(ownerId);
  if (!bucket) {
    if (taskBuckets.size >= MAX_USERS) {
      const oldest = Array.from(taskBuckets.entries()).sort(
        (a, b) => a[1].updatedAt - b[1].updatedAt
      )[0];
      if (oldest) taskBuckets.delete(oldest[0]);
    }
    bucket = { tasks: [], updatedAt: Date.now() };
    taskBuckets.set(ownerId, bucket);
  }
  bucket.updatedAt = Date.now();
  return bucket;
}

export function listTasks(ownerId: string): AsuraTask[] {
  return [...getOrCreateBucket(ownerId).tasks];
}

export function createTask(
  ownerId: string,
  input: {
    title: string;
    goal: string;
    language?: "en" | "hi" | "hinglish";
    steps: Array<{
      title: string;
      module?: string;
      requiresConfirmation?: boolean;
      requiresOwner?: boolean;
      note?: string;
    }>;
    missingInfo?: string[];
    decisionSummary?: string;
  }
): AsuraTask {
  const bucket = getOrCreateBucket(ownerId);
  const now = new Date().toISOString();
  const safeSteps: TaskStep[] = input.steps
    .slice(0, 12)
    .map((s, idx) => ({
      id: `stp_${crypto.randomBytes(4).toString("hex")}_${idx}`,
      title: s.title.trim().slice(0, 180),
      module: (s.module || "brain").slice(0, 40),
      status: "pending" as TaskStepStatus,
      requiresConfirmation: Boolean(s.requiresConfirmation),
      confirmed: false,
      requiresOwner: Boolean(s.requiresOwner),
      note: s.note ? s.note.trim().slice(0, 240) : undefined,
      updatedAt: now,
    }))
    .filter((s) => s.title.length > 0);

  if (safeSteps.length === 0) {
    safeSteps.push({
      id: `stp_${crypto.randomBytes(4).toString("hex")}_0`,
      title: input.title.trim().slice(0, 180),
      module: "brain",
      status: "pending",
      requiresConfirmation: false,
      confirmed: false,
      requiresOwner: false,
      updatedAt: now,
    });
  }

  const task: AsuraTask = {
    id: `tsk_${crypto.randomBytes(6).toString("hex")}`,
    title: input.title.trim().slice(0, 140),
    goal: input.goal.trim().slice(0, 500),
    status: "pending",
    language: input.language ?? "en",
    steps: safeSteps,
    missingInfo: (input.missingInfo ?? []).slice(0, 5).map((q) => q.trim().slice(0, 200)).filter(Boolean),
    decisionSummary: (input.decisionSummary || "").trim().slice(0, 400),
    createdAt: now,
    updatedAt: now,
  };

  bucket.tasks = [task, ...bucket.tasks].slice(0, MAX_TASKS_PER_USER);
  return task;
}

export function applyTaskAction(
  ownerId: string,
  taskId: string,
  options: {
    action: "start" | "pause" | "resume" | "cancel" | "complete" | "step_update";
    stepId?: string;
    stepStatus?: TaskStepStatus;
    confirmExternal?: boolean;
    hasOwnerAuth?: boolean;
  }
): AsuraTask {
  const bucket = taskBuckets.get(ownerId);
  if (!bucket) {
    throw Object.assign(new Error("Task not found."), { status: 404, code: "NOT_FOUND" });
  }
  const idx = bucket.tasks.findIndex((t) => t.id === taskId);
  if (idx === -1) {
    throw Object.assign(new Error("Task not found."), { status: 404, code: "NOT_FOUND" });
  }
  const task = bucket.tasks[idx];
  const now = new Date().toISOString();

  if (options.action === "pause") {
    task.status = "paused";
  } else if (options.action === "cancel") {
    task.status = "cancelled";
  } else if (options.action === "resume" || options.action === "start") {
    if (task.status === "cancelled") {
      throw Object.assign(new Error("Cancelled tasks cannot be resumed. Create a new task instead."), {
        status: 400,
        code: "TASK_CANCELLED",
      });
    }
    task.status = "in_progress";
    const firstPending = task.steps.find((s) => s.status === "pending");
    if (firstPending && !firstPending.requiresConfirmation) {
      firstPending.status = "in_progress";
      firstPending.updatedAt = now;
    }
  } else if (options.action === "complete") {
    const blockedStep = task.steps.find(
      (s) => s.status !== "completed" && s.status !== "skipped" && (s.requiresConfirmation && !s.confirmed)
    );
    if (blockedStep && !options.confirmExternal) {
      throw Object.assign(
        new Error(`Step "${blockedStep.title}" requires explicit confirmation before completion.`),
        { status: 409, code: "CONFIRMATION_REQUIRED" }
      );
    }
    task.status = "completed";
    task.completedAt = now;
    task.steps = task.steps.map((s) => ({
      ...s,
      status: s.status === "skipped" ? "skipped" : "completed",
      confirmed: s.requiresConfirmation ? true : s.confirmed,
      updatedAt: now,
    }));
  } else if (options.action === "step_update") {
    const step = task.steps.find((s) => s.id === options.stepId);
    if (!step) {
      throw Object.assign(new Error("Task step not found."), { status: 404, code: "STEP_NOT_FOUND" });
    }
    if (step.requiresOwner && !options.hasOwnerAuth) {
      throw Object.assign(
        new Error("Owner PIN verification is required before completing this sensitive step."),
        { status: 403, code: "OWNER_REQUIRED" }
      );
    }
    if (
      step.requiresConfirmation &&
      (options.stepStatus === "completed" || options.stepStatus === "in_progress") &&
      !step.confirmed &&
      !options.confirmExternal
    ) {
      throw Object.assign(
        new Error(`Explicit confirmation is required before running "${step.title}".`),
        { status: 409, code: "CONFIRMATION_REQUIRED" }
      );
    }
    if (options.confirmExternal) {
      step.confirmed = true;
    }
    if (options.stepStatus) {
      step.status = options.stepStatus;
    }
    step.updatedAt = now;

    // Recompute parent status cleanly
    const allDone = task.steps.every((s) => s.status === "completed" || s.status === "skipped");
    if (allDone) {
      task.status = "completed";
      task.completedAt = now;
    } else if (task.status === "pending" && task.steps.some((s) => s.status === "in_progress" || s.status === "completed")) {
      task.status = "in_progress";
    }
  }

  task.updatedAt = now;
  bucket.updatedAt = Date.now();
  return { ...task, steps: task.steps.map((s) => ({ ...s })) };
}

export function deleteTask(ownerId: string, taskId: string): boolean {
  const bucket = taskBuckets.get(ownerId);
  if (!bucket) return false;
  const before = bucket.tasks.length;
  bucket.tasks = bucket.tasks.filter((t) => t.id !== taskId);
  bucket.updatedAt = Date.now();
  return bucket.tasks.length < before;
}

export function getTaskSummaryCounts(ownerId: string) {
  const tasks = taskBuckets.get(ownerId)?.tasks ?? [];
  return {
    total: tasks.length,
    active: tasks.filter((t) => t.status === "in_progress" || t.status === "pending").length,
    paused: tasks.filter((t) => t.status === "paused").length,
    completed: tasks.filter((t) => t.status === "completed").length,
  };
}
