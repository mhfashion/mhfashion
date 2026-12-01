/**
 * Public boundary between the MH Fashion Web App and the standalone Editor module.
 * Main Web App code must depend on this contract, not Editor internal components.
 */
export type EditorSide = "front" | "back";

export type EditorDocumentInput = {
  documentId?: string;
  side?: EditorSide;
  initialState?: unknown;
};

export type EditorTheme = "light" | "dark";

export type EditorHostContext = {
  theme?: EditorTheme;
  userId?: string;
  productId?: string;
};

export type EditorSaveResult = {
  documentId: string;
  state: unknown;
};

export type EditorConnectionContract = {
  document: EditorDocumentInput;
  context?: EditorHostContext;
  onChange?: (state: unknown) => void;
  onSave?: (state: unknown) => Promise<EditorSaveResult> | EditorSaveResult;
  onExport?: (state: unknown) => Promise<unknown> | unknown;
};
