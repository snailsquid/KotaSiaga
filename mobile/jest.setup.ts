afterAll(() => {
  const mod = require('./src/api/ApiService');
  mod.ApiService?.transport?.backend?.stop?.();
});
