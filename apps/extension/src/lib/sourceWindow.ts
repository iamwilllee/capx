// A detached workbench follows its original browser window, never its own extension tab.
export const sourceId = Number(new URLSearchParams(location.search).get('window'));
export const activeQuery = sourceId
  ? { active: true, windowId: sourceId }
  : { active: true, currentWindow: true };
