import { isReportAnalysisComplete } from "../report/reportReadiness.js";

export function getWorkspaceAvailabilityLabel(tab) {
  if (tab.id === "report" || tab.id === "output") return "Available";
  return tab.ready ? "Ready" : "Waiting";
}
export function getWorkspaceProgressState(tab, activeTab, reviewMode, draftAnalysis, humanizedAnalysis) {
  const isCurrent = tab.id === activeTab;
  const completed =
    tab.id === "analyze" &&
    isReportAnalysisComplete(
      reviewMode, draftAnalysis, humanizedAnalysis
    );
  const optional = tab.id === "advanced";

  return {
    status: isCurrent
      ? "Current"
      : completed
        ? "Audio checked"
        : optional
          ? "Optional"
          : tab.id === "analyze"
            ? "Waiting"
            : getWorkspaceAvailabilityLabel(tab),
    isCurrent,
    completed,
    optional,
  };
}