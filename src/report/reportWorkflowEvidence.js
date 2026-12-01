/**
 * Production workflow guidance derived from evidence availability.
 * Technical analysis never establishes musical improvement.
 */

export function buildProductionWorkflowSteps(context) {
  const comparison = context.reviewMode === "compare";

  return [
    {
      title: "Original AI Draft",
      status: context.draftAnalysisReady
        ? "Analysis available"
        : "Awaiting analysis",
      output: context.draftAnalysisReady
        ? "Review technical findings and confirm listening observations."
        : "Upload and analyze the original recording.",
    },
    {
      title: "Edit 1 / Humanized Pass",
      status: !comparison
        ? "Next"
        : context.revisedAnalysisReady
          ? "Analysis available"
          : "Awaiting analysis",
      output: !comparison
        ? "Prepare a revision when listening findings are confirmed."
        : context.analysisComplete
          ? "Compare both recordings by listening. Musical improvement is not automatically established."
          : "Complete analysis of both recordings before drawing technical comparison conclusions.",
    },
    {
      title: "Client Update",
      status: "Approval required",
      output: "Review the evidence-based message before sharing.",
    },
    {
      title: "Next Pass Plan",
      status: "Producer review required",
      output: "Confirm remaining issues and prioritize the next production actions.",
    },
  ];
}

export function buildProductionRevisionPriorities(context) {
  const priorities = [];

  if (!context.draftAnalysisReady) {
    priorities.push(
      "Complete technical analysis of the original recording."
    );
  } else {
    priorities.push(
      "Review original technical findings and confirm listening observations."
    );
  }

  if (context.reviewMode === "compare") {
    if (!context.revisedAnalysisReady) {
      priorities.push(
        "Complete technical analysis of the revised recording."
      );
    }

    if (context.analysisComplete) {
      priorities.push(
        "Compare both recordings by listening and document verified revision outcomes."
      );
    } else {
      priorities.push(
        "Keep before/after conclusions pending until both recordings have been analyzed and reviewed."
      );
    }
  } else {
    priorities.push(
      "Select revision actions using producer-confirmed listening evidence."
    );
  }

  priorities.push(
    "Confirm remaining revisions and approve any client-facing update."
  );

  return priorities;
}

/**
 * Evidence availability is not delivery readiness.
 */
export function getProductionSnapshotStatus(context) {
  if (context?.analysisComplete) {
    return {
      label: "Technical Review",
      value: "Analysis available",
      note: "Producer listening and delivery approval are still required.",
    };
  }

  if (context?.analysisState === "partial") {
    return {
      label: "Technical Review",
      value: "Comparison incomplete",
      note: "Both recordings require completed technical analysis.",
    };
  }

  return {
    label: "Technical Review",
    value: "Awaiting analysis",
    note: "No completed technical assessment is available.",
  };
}

/**
 * A recommended revision roadmap, not a completed revision history.
 */
export function buildProductionRevisionTimeline(context) {
  const comparison = context?.reviewMode === "compare";
  const originalReady = context?.draftAnalysisReady === true;
  const revisedReady = comparison &&
    context?.revisedAnalysisReady === true;

  const comparisonReady =
    originalReady && revisedReady;

  return [
    {
      title: "Original AI Draft",
      status: originalReady
        ? "Analysis available"
        : "Awaiting analysis",
      focus: originalReady
        ? "Confirm technical findings through producer listening."
        : "Upload and analyze the original recording.",
    },
    {
      title: "Edit 1 Humanization",
      status: revisedReady
        ? "Listening verification required"
        : comparison
          ? "Awaiting analysis"
          : "Planned",
      focus: comparisonReady
        ? "Compare both recordings and document the actual listening outcome."
        : comparison
          ? "Complete technical analysis of both recordings."
          : "Prepare a revision based on confirmed listening observations.",
    },
    {
      title: "Edit 2 Refinement",
      status: "Pending producer review",
      focus: "Identify remaining issues before deciding whether another revision is necessary.",
    },
    {
      title: "Final Polish",
      status: "Approval required",
      focus: "Confirm technical suitability, creative intent and producer approval before delivery.",
    },
  ];
}
