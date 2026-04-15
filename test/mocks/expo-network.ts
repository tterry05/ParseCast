let _mockNetworkState = { isConnected: true, isInternetReachable: true };

export async function getNetworkStateAsync() {
  return _mockNetworkState;
}

export function addNetworkStateListener(listener: (state: any) => void) {
  // Return a subscription-like object with a no-op remove()
  const subscription = { remove: () => undefined };
  return subscription;
}

export function __setMockNetworkState(state: { isConnected?: boolean; isInternetReachable?: boolean }) {
  _mockNetworkState = { ..._mockNetworkState, ...state };
}

export function __resetExpoNetworkMock() {
  _mockNetworkState = { isConnected: true, isInternetReachable: true };
}
