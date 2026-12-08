import React from "react";
import ReactDOM from "react-dom/client";
import "./style.css";

function App() {
  return (
    <main>
      <p className="eyebrow">Repository maintainer insights</p>
      <h1>Mainrely</h1>
      <p className="intro">
        Find the parts of your codebase that rely on a single maintainer.
      </p>
    </main>
  );
}

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
