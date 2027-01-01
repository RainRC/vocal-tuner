import "./App.css";

function App() {
  return (
    <main className="stage">
      <section className="card">
        <header className="topbar">
          <div className="brand">
            <span className="brand-mark" aria-hidden="true" />
            <span className="brand-name">VocalTuner</span>
          </div>
          <span className="badge">Demo 0 · Pipeline check</span>
        </header>

        <div className="tuner">
          <div className="note-row">
            <span className="note">A4</span>
            <div className="frequency">
              <span className="frequency-value">440.00</span>
              <span className="frequency-unit">Hz</span>
            </div>
          </div>

          <div className="cents-row">
            <span className="cents-value">+0</span>
            <span className="cents-unit">cents</span>
          </div>

          <div className="meter" aria-hidden="true">
            <div className="meter-track">
              <span className="meter-center" />
              <span className="meter-needle" />
            </div>
            <div className="meter-labels">
              <span>−50</span>
              <span>0</span>
              <span>+50</span>
            </div>
          </div>
        </div>

        <footer className="footer">
          <span>Audio capture + YIN pitch detection in Demo 1</span>
          <span className="license">GPLv3</span>
        </footer>
      </section>
    </main>
  );
}

export default App;
