jest.mock('react-native-webview', () => {
  const React = require('react');
  const { View } = require('react-native');
  const WebView = React.forwardRef((props: any, ref: any) => {
    React.useImperativeHandle(ref, () => ({ injectJavaScript: jest.fn(), reload: jest.fn() }));
    return React.createElement(View, props);
  });
  return { __esModule: true, WebView, default: WebView };
});

afterAll(() => {
  const mod = require('./src/api/ApiService');
  mod.ApiService?.transport?.backend?.stop?.();
});
