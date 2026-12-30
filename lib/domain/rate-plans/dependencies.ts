import { DomainError } from "@/lib/domain/errors";
import { RATE_PLAN_LIMITS, type RatePlanDocument, type RatePlanLifecycle } from "@/lib/domain/rate-plans/types";

export type RatePlanGraphNode = {
  id: string;
  publicName: string;
  lifecycleStatus: RatePlanLifecycle;
  parentRatePlanId: string | null;
  currency: string;
  applicableRoomTypeIds: string[];
  appliesToEntireVilla: boolean;
  villaConfigurationId: string | null;
  pricingMode: RatePlanDocument["pricingMode"];
};

export type DependencyIssue = {
  code: string;
  message: string;
  planId?: string;
  planName?: string;
  relatedPlanIds?: string[];
  relatedPlanNames?: string[];
};

function asNode(plan: RatePlanDocument | RatePlanGraphNode): RatePlanGraphNode {
  if ("id" in plan && !("_id" in plan)) return plan;
  const doc = plan as RatePlanDocument;
  return {
    id: doc._id.toString(),
    publicName: doc.publicName,
    lifecycleStatus: doc.lifecycleStatus,
    parentRatePlanId: doc.parentRatePlanId ? doc.parentRatePlanId.toString() : null,
    currency: doc.currency,
    applicableRoomTypeIds: doc.applicableRoomTypeIds.map((id) => id.toString()),
    appliesToEntireVilla: doc.appliesToEntireVilla,
    villaConfigurationId: doc.villaConfigurationId ? doc.villaConfigurationId.toString() : null,
    pricingMode: doc.pricingMode,
  };
}

export function isDerivedMode(mode: RatePlanDocument["pricingMode"]): boolean {
  return mode === "derived_percent" || mode === "derived_fixed";
}

export function accommodationCompatible(child: RatePlanGraphNode, parent: RatePlanGraphNode): boolean {
  if (child.appliesToEntireVilla && !parent.appliesToEntireVilla) return false;
  if (!child.appliesToEntireVilla && child.applicableRoomTypeIds.length === 0) return true;
  if (child.appliesToEntireVilla && parent.appliesToEntireVilla) {
    if (child.villaConfigurationId && parent.villaConfigurationId) {
      return child.villaConfigurationId === parent.villaConfigurationId;
    }
    return true;
  }
  const parentRooms = new Set(parent.applicableRoomTypeIds);
  if (parent.applicableRoomTypeIds.length === 0) return false;
  return child.applicableRoomTypeIds.every((id) => parentRooms.has(id));
}

export function walkAncestors(
  planId: string,
  nodes: Map<string, RatePlanGraphNode>
): { chain: RatePlanGraphNode[]; cycle: boolean; missingParentId: string | null } {
  const chain: RatePlanGraphNode[] = [];
  const seen = new Set<string>();
  let currentId: string | null = planId;
  let missingParentId: string | null = null;

  while (currentId) {
    if (seen.has(currentId)) {
      return { chain, cycle: true, missingParentId: null };
    }
    seen.add(currentId);
    const node = nodes.get(currentId);
    if (!node) {
      missingParentId = currentId;
      break;
    }
    chain.push(node);
    currentId = node.parentRatePlanId;
  }

  return { chain, cycle: false, missingParentId };
}

export function detectCycle(nodes: Map<string, RatePlanGraphNode>): DependencyIssue | null {
  for (const node of nodes.values()) {
    const walked = walkAncestors(node.id, nodes);
    if (walked.cycle) {
      const names = walked.chain.map((item) => item.publicName);
      return {
        code: "CIRCULAR_DEPENDENCY",
        message: `Circular rate-plan dependency detected: ${names.join(" → ")}.`,
        planId: node.id,
        planName: node.publicName,
        relatedPlanIds: walked.chain.map((item) => item.id),
        relatedPlanNames: names,
      };
    }
  }
  return null;
}

export function validatePlanDependencies(
  candidate: RatePlanGraphNode,
  allPlans: Array<RatePlanDocument | RatePlanGraphNode>,
  options?: { requireActiveParent?: boolean }
): DependencyIssue[] {
  const issues: DependencyIssue[] = [];
  const nodes = new Map<string, RatePlanGraphNode>();
  for (const plan of allPlans) {
    const node = asNode(plan);
    nodes.set(node.id, node);
  }
  nodes.set(candidate.id, candidate);

  if (!isDerivedMode(candidate.pricingMode)) {
    if (candidate.parentRatePlanId) {
      issues.push({
        code: "INVALID_ADJUSTMENT",
        message: "Only derived rate plans may reference a parent plan.",
        planId: candidate.id,
        planName: candidate.publicName,
      });
    }
    const cycle = detectCycle(nodes);
    if (cycle) issues.push(cycle);
    return issues;
  }

  if (!candidate.parentRatePlanId) {
    issues.push({
      code: "VALIDATION_ERROR",
      message: "Derived rate plans require a parent plan.",
      planId: candidate.id,
      planName: candidate.publicName,
    });
    return issues;
  }

  if (candidate.parentRatePlanId === candidate.id) {
    issues.push({
      code: "CIRCULAR_DEPENDENCY",
      message: "A rate plan cannot derive from itself.",
      planId: candidate.id,
      planName: candidate.publicName,
    });
    return issues;
  }

  const parent = nodes.get(candidate.parentRatePlanId);
  if (!parent) {
    issues.push({
      code: "NOT_FOUND",
      message: "The selected parent rate plan does not exist.",
      planId: candidate.id,
      planName: candidate.publicName,
      relatedPlanIds: [candidate.parentRatePlanId],
    });
    return issues;
  }

  if (parent.lifecycleStatus === "archived") {
    issues.push({
      code: "PARENT_ARCHIVED",
      message: `Parent plan "${parent.publicName}" is archived and cannot be used for derived pricing.`,
      planId: candidate.id,
      planName: candidate.publicName,
      relatedPlanIds: [parent.id],
      relatedPlanNames: [parent.publicName],
    });
  }

  if (options?.requireActiveParent && parent.lifecycleStatus !== "active") {
    issues.push({
      code: "DEPENDENCY_CONFLICT",
      message: `Parent plan "${parent.publicName}" must be an active configuration before this plan can be activated.`,
      planId: candidate.id,
      planName: candidate.publicName,
      relatedPlanIds: [parent.id],
      relatedPlanNames: [parent.publicName],
    });
  }

  if (parent.currency !== candidate.currency) {
    issues.push({
      code: "VALIDATION_ERROR",
      message: `Parent plan "${parent.publicName}" uses ${parent.currency}, which is incompatible with ${candidate.currency}.`,
      planId: candidate.id,
      planName: candidate.publicName,
      relatedPlanIds: [parent.id],
      relatedPlanNames: [parent.publicName],
    });
  }

  if (!accommodationCompatible(candidate, parent)) {
    issues.push({
      code: "DEPENDENCY_CONFLICT",
      message: `Parent plan "${parent.publicName}" does not cover the same accommodation assignments.`,
      planId: candidate.id,
      planName: candidate.publicName,
      relatedPlanIds: [parent.id],
      relatedPlanNames: [parent.publicName],
    });
  }

  const walked = walkAncestors(candidate.id, nodes);
  if (walked.cycle) {
    issues.push({
      code: "CIRCULAR_DEPENDENCY",
      message: `Circular rate-plan dependency detected involving "${candidate.publicName}".`,
      planId: candidate.id,
      planName: candidate.publicName,
      relatedPlanIds: walked.chain.map((item) => item.id),
      relatedPlanNames: walked.chain.map((item) => item.publicName),
    });
  }
  if (walked.missingParentId && walked.missingParentId !== candidate.parentRatePlanId) {
    issues.push({
      code: "NOT_FOUND",
      message: "A parent in the dependency chain is missing.",
      planId: candidate.id,
      relatedPlanIds: [walked.missingParentId],
    });
  }

  const derivedDepth = walked.chain.filter((node) => isDerivedMode(node.pricingMode)).length;
  if (derivedDepth > RATE_PLAN_LIMITS.maxDependencyDepth) {
    issues.push({
      code: "DEPENDENCY_CONFLICT",
      message: `Dependency depth exceeds the maximum of ${RATE_PLAN_LIMITS.maxDependencyDepth}.`,
      planId: candidate.id,
      planName: candidate.publicName,
    });
  }

  const cycle = detectCycle(nodes);
  if (cycle && !issues.some((issue) => issue.code === "CIRCULAR_DEPENDENCY")) {
    issues.push(cycle);
  }

  return issues;
}

export function childrenOf(
  planId: string,
  allPlans: Array<RatePlanDocument | RatePlanGraphNode>
): RatePlanGraphNode[] {
  return allPlans
    .map(asNode)
    .filter((plan) => plan.parentRatePlanId === planId && plan.lifecycleStatus !== "archived");
}

export function assertNoBlockingIssues(issues: DependencyIssue[]): void {
  if (!issues.length) return;
  const first = issues[0];
  const code =
    first.code === "CIRCULAR_DEPENDENCY"
      ? "CIRCULAR_DEPENDENCY"
      : first.code === "PARENT_ARCHIVED"
        ? "PARENT_ARCHIVED"
        : first.code === "NOT_FOUND"
          ? "NOT_FOUND"
          : first.code === "INVALID_ADJUSTMENT"
            ? "INVALID_ADJUSTMENT"
            : "DEPENDENCY_CONFLICT";
  throw new DomainError(code, first.message, { details: { issues } });
}

export function buildDependencyTree(
  allPlans: Array<RatePlanDocument | RatePlanGraphNode>
): Array<RatePlanGraphNode & { children: RatePlanGraphNode[] }> {
  const nodes = allPlans.map(asNode);
  return nodes
    .filter((node) => !node.parentRatePlanId)
    .map((root) => ({
      ...root,
      children: nodes.filter((node) => node.parentRatePlanId === root.id),
    }));
}
