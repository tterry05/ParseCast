import { jest } from "@jest/globals";

export function createMockFunction<Fn extends (...args: any[]) => unknown>(): jest.MockedFunction<Fn> {
  return jest.fn() as unknown as jest.MockedFunction<Fn>;
}
