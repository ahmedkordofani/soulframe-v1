export function getWorkspaceProgressState(tab, activeTab, reviewMode, draftAnalysis, humanizedAnalysis) {
  const isCurrent = tab.id === activeTab;
  const completed =
    tab.id === "analyze" &&
    draftAnalysis?.status === "Ready" &&
    (reviewMode !== "compare" || humanizedAnalysis?.status === "Ready");
  const optional = tab.id === "advanced";

  return {
    status: isCurrent ? "Current" : completed ? "Audio checked" : optional ? "Optional" : tab.ready ? "Ready" : "Waiting",
    isCurrent,
    completed,
    optional,
  };
}