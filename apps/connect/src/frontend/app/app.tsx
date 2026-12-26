// ── root mount ──
function App() {
  return React.createElement(window.AppProvider, null, React.createElement(window.Shell));
}
window.App = App;
const root = (ReactDOM as unknown as typeof import('react-dom/client')).createRoot(document.getElementById('root'));
root.render(React.createElement(App));
export { App };
