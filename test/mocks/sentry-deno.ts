type CaptureScope = {
  setLevel: (_level: string) => void;
};

export function init(_options?: Record<string, unknown>): void {}

export function flush(_timeout?: number): Promise<boolean> {
  return Promise.resolve(true);
}

export function withScope(callback: (scope: CaptureScope) => void): void {
  callback({
    setLevel: () => {},
  });
}

export function setTag(_key: string, _value: string): void {}

export function setContext(_name: string, _context: Record<string, unknown>): void {}

export function setUser(_user: { id?: string | null }): void {}

export function captureException(_error: Error): void {}

export function captureMessage(_message: string): void {}

export function addBreadcrumb(
  _breadcrumb: {
    category: string;
    message: string;
    level?: "debug" | "info" | "warning" | "error";
    data?: Record<string, unknown>;
  }
): void {}
