# F1 Telemetry Reaction Game

A browser-based Formula 1 reaction test that recreates the tension of a starting-grid launch. Start the sequence, wait through a randomized blackout delay, and react the instant all five red light pods switch off.

## Gameplay

1. Select **Click or Press Spacebar to Ready** to begin.
2. Five red light pods illuminate one at a time, with engine revs and starting beeps.
3. After a random delay, the lights go out.
4. React by clicking/tapping or pressing the configured key.
5. Review your reaction time and receive a driver-level grade.

Reacting before the lights go out triggers a **jump start** penalty. Reaction data is saved locally and used to track your latest, best, and recent average times.

## Features

- Five-pod Formula 1 starting-light sequence
- Randomized blackout delay
- Millisecond-precision reaction timing
- Jump-start detection
- Latest, best, five-attempt average, and attempt-count metrics
- Live telemetry chart for the latest runs
- Driver rank grading from rookie to Verstappen level
- Synthesized engine and starting-light audio using the Web Audio API
- Optional device vibration
- Configurable mouse, touch, or keyboard controls
- Persistent settings and reaction history through `localStorage`
- Responsive telemetry-inspired interface

## Controls

- **Mouse or touch:** Click or tap the reaction screen.
- **Keyboard:** Use the Spacebar by default.
- **Any-key mode:** Choose *Any Keyboard Key* in System Preferences.
- **Mouse/touch-only mode:** Select *Mouse/Touch Only* in System Preferences.

## Run Locally

The game is fully static and has no build step.

```bash
cd f1-reaction-game
python3 -m http.server 8000
```

Then open `http://localhost:8000` in your browser.

You can also open `f1-reaction-game/index.html` directly in many browsers, although a local server is recommended for consistent audio and browser behavior.

## Project Structure

- `f1-reaction-game/index.html` — Game interface and dashboard layout
- `f1-reaction-game/style.css` — F1-inspired visual design and responsive styling
- `f1-reaction-game/app.js` — Starting sequence, timing engine, telemetry, audio, and settings

## Built With

- HTML5
- CSS3
- JavaScript
- Web Audio API
- Canvas API
