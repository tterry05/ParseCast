import { jest } from "@jest/globals";
import { __resetExpoAudioMock } from "./mocks/expo-audio";
import { __resetExpoCryptoMock } from "./mocks/expo-crypto";
import { __resetExpoFileSystemMock } from "./mocks/expo-file-system";
import { __resetExpoNetworkMock } from "./mocks/expo-network";
import { __resetPurchasesMock } from "./mocks/react-native-purchases";

jest.mock("react-native-reanimated", () => {
  const reanimated = require("react-native-reanimated/mock");
  reanimated.default.call = () => {
    return undefined;
  };
  return reanimated;
});

beforeEach(() => {
  __resetExpoAudioMock();
  __resetExpoCryptoMock();
  __resetExpoFileSystemMock();
  __resetExpoNetworkMock();
  __resetPurchasesMock();
});
