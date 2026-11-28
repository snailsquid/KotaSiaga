// The app-wide ApiService runs the in-app mock generator on a timer when a test imports it.
// Stop it after each test file so Jest can exit.
afterAll(() => {
  const mod = jest.requireActual('./src/api/ApiService');
  const tr = mod.ApiService?.transport;
  tr?.backend?.stop?.();
});
