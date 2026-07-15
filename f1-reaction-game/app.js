/* ==========================================================================
   F1 Reaction Game - Engine Logic, Audio Synth & Telemetry Chart
   ========================================================================== */

// 1. GAME STATES
const STATES = {
    IDLE: 'IDLE',          // Ready to start
    SEQUENCE: 'SEQUENCE',  // Lights lighting up one by one
    WAITING: 'WAITING',    // All lights on, waiting for blackout
    REACT: 'REACT',        // Lights off, measuring reaction time
    RESULT: 'RESULT',      // Reaction time measured
    PENALTY: 'PENALTY'     // Clicked/pressed too early (Jump Start)
};

let currentState = STATES.IDLE;
let startTime = 0;
let reactionTime = 0;
let sequenceTimers = [];
let blackoutTimer = null;

// Telemetry History
let history = JSON.parse(localStorage.getItem('f1_reaction_history')) || [];

// Audio variables (Web Audio API)
let audioCtx = null;
let engineOsc1 = null;
let engineOsc2 = null;
let engineFilter = null;
let engineGain = null;

// Settings object (synced with DOM)
const settings = {
    engineSound: true,
    beeps: true,
    vibrate: true,
    inputType: 'space' // 'space', 'any', 'click'
};

// DOM References
const clickZone = document.getElementById('click-zone');
const screenInstruction = document.getElementById('screen-instruction');
const screenResult = document.getElementById('screen-result');
const screenPenalty = document.getElementById('screen-penalty');
const msValue = document.getElementById('ms-value');
const driverGrade = document.getElementById('driver-grade');
const systemStatus = document.getElementById('system-status');

// Stats DOM elements
const statLatest = document.getElementById('stat-latest');
const statBest = document.getElementById('stat-best');
const statAvg = document.getElementById('stat-avg');
const statAttempts = document.getElementById('stat-attempts');
const btnClearStats = document.getElementById('btn-clear-stats');

// Settings DOM elements
const toggleEngine = document.getElementById('toggle-engine');
const toggleBeeps = document.getElementById('toggle-beeps');
const toggleVibrate = document.getElementById('toggle-vibrate');
const selectInput = document.getElementById('select-input');

// Canvas context
const canvas = document.getElementById('telemetry-chart');
const ctx = canvas.getContext('2d');

/* ==========================================================================
   2. INITIALIZATION & EVENTS
   ========================================================================== */

function init() {
    loadSettings();
    updateStatsDOM();
    setupEventListeners();
    initChartResize();
}

function loadSettings() {
    const savedEngine = localStorage.getItem('f1_setting_engine');
    const savedBeeps = localStorage.getItem('f1_setting_beeps');
    const savedVibrate = localStorage.getItem('f1_setting_vibrate');
    const savedInput = localStorage.getItem('f1_setting_input');

    if (savedEngine !== null) {
        settings.engineSound = savedEngine === 'true';
        toggleEngine.checked = settings.engineSound;
    }
    if (savedBeeps !== null) {
        settings.beeps = savedBeeps === 'true';
        toggleBeeps.checked = settings.beeps;
    }
    if (savedVibrate !== null) {
        settings.vibrate = savedVibrate === 'true';
        toggleVibrate.checked = settings.vibrate;
    }
    if (savedInput !== null) {
        settings.inputType = savedInput;
        selectInput.value = settings.inputType;
    }
}

function saveSettings() {
    localStorage.setItem('f1_setting_engine', settings.engineSound);
    localStorage.setItem('f1_setting_beeps', settings.beeps);
    localStorage.setItem('f1_setting_vibrate', settings.vibrate);
    localStorage.setItem('f1_setting_input', settings.inputType);
}

function setupEventListeners() {
    // Click / Touch trigger
    clickZone.addEventListener('mousedown', (e) => {
        handleTrigger('click');
    });

    clickZone.addEventListener('touchstart', (e) => {
        e.preventDefault(); // Prevent double click delay on mobile
        handleTrigger('click');
    }, { passive: false });

    // Keyboard trigger
    window.addEventListener('keydown', (e) => {
        if (e.key === ' ' || e.code === 'Space') {
            e.preventDefault(); // Prevent spacebar scrolling
            handleTrigger('space');
        } else {
            handleTrigger('any');
        }
    });

    // Settings adjustments
    toggleEngine.addEventListener('change', () => {
        settings.engineSound = toggleEngine.checked;
        saveSettings();
        if (!settings.engineSound) {
            stopEngine();
        }
    });

    toggleBeeps.addEventListener('change', () => {
        settings.beeps = toggleBeeps.checked;
        saveSettings();
    });

    toggleVibrate.addEventListener('change', () => {
        settings.vibrate = toggleVibrate.checked;
        saveSettings();
    });

    selectInput.addEventListener('change', () => {
        settings.inputType = selectInput.value;
        saveSettings();
    });

    // Clear stats button
    btnClearStats.addEventListener('click', () => {
        if (confirm("Are you sure you want to reset all telemetry stats?")) {
            history = [];
            localStorage.removeItem('f1_reaction_history');
            updateStatsDOM();
            drawChart();
        }
    });
}

/* ==========================================================================
   3. GAME SYSTEM LOOP & STATE MACHINE
   ========================================================================== */

function handleTrigger(source) {
    // Validate trigger source based on settings
    // Clicking/Tapping the main screen ALWAYS works (mobile friendly default)
    if (source === 'any' && settings.inputType === 'space') return;
    if (source === 'space' && settings.inputType === 'click') return;
    if (source === 'any' && settings.inputType === 'click') return;

    // Initialize audio context on first user interaction due to browser security restrictions
    initAudioContext();

    switch (currentState) {
        case STATES.IDLE:
            startStartingSequence();
            break;
            
        case STATES.SEQUENCE:
        case STATES.WAITING:
            triggerPenalty();
            break;
            
        case STATES.REACT:
            triggerReactionTime();
            break;
            
        case STATES.RESULT:
        case STATES.PENALTY:
            resetToReady();
            break;
    }
}

// Start sequence (1 -> 5 red lights)
function startStartingSequence() {
    currentState = STATES.SEQUENCE;
    updateStatusLabel('SEQUENCE ACTIVE', 'orange');
    
    // Clear screen UI
    screenInstruction.classList.add('hidden');
    screenResult.classList.add('hidden');
    screenPenalty.classList.add('hidden');
    
    clickZone.className = 'reaction-screen sequence';
    
    // Audio engine startup
    if (settings.engineSound) {
        startEngine();
        updateEngineVolume(0.04);
        updateEnginePitch(120, 0.1);
    }

    const pods = document.querySelectorAll('.light-pod');
    pods.forEach(pod => pod.classList.remove('on'));

    // Schedule lights 1 to 5 to turn on at 1-second intervals
    for (let i = 0; i < 5; i++) {
        const timerId = setTimeout(() => {
            pods[i].classList.add('on');
            
            // Audio beeps for sequence
            if (settings.beeps) {
                playBeep(480, 0.1, 0.08);
            }
            
            // Engine pitch rev-up
            if (settings.engineSound) {
                updateEngineVolume(0.04 + (i * 0.012));
                updateEnginePitch(120 + (i * 35), 0.1); // Sweeps up: 120, 155, 190, 225, 260 Hz
            }
            
            // After 5th light, transition to WAITING (random blackout delay)
            if (i === 4) {
                currentState = STATES.WAITING;
                updateStatusLabel('STANDBY FOR START', 'orange');
                scheduleBlackout();
            }
        }, (i + 1) * 1000);
        
        sequenceTimers.push(timerId);
    }
}

// Schedule random blackout delay
function scheduleBlackout() {
    // F1 random delay standard: between 1.5 and 4.5 seconds
    const randomDelay = 1500 + Math.random() * 3000;
    
    // During standby, engine hums at launch control frequency
    if (settings.engineSound) {
        updateEngineVolume(0.09);
        updateEnginePitch(280, 0.5); // high launch RPM drone
    }

    blackoutTimer = setTimeout(() => {
        currentState = STATES.REACT;
        updateStatusLabel('GREEN GREEN GREEN', 'green');
        
        // Turn off all lights immediately
        const pods = document.querySelectorAll('.light-pod');
        pods.forEach(pod => pod.classList.remove('on'));
        
        // Green react screen trigger styling
        clickZone.className = 'reaction-screen react';
        
        // Set high pitch engines ready to accelerate
        if (settings.engineSound) {
            updateEngineVolume(0.12);
            updateEnginePitch(320, 0.01);
        }

        // Precision timestamp record
        startTime = performance.now();
        
    }, randomDelay);
}

// Player reacted successfully
function triggerReactionTime() {
    const clickTime = performance.now();
    reactionTime = Math.round(clickTime - startTime);
    currentState = STATES.RESULT;
    updateStatusLabel('TELEMETRY RECORDED', 'green');

    // Haptic vibration
    if (settings.vibrate && navigator.vibrate) {
        navigator.vibrate([70]);
    }

    // Play synthesized rev-up & gear changes
    if (settings.engineSound) {
        playAccelerationSound();
    }

    // Save attempt, calculate rank
    history.push(reactionTime);
    localStorage.setItem('f1_reaction_history', JSON.stringify(history));

    // Update screen display
    clickZone.className = 'reaction-screen';
    screenResult.classList.remove('hidden');
    
    msValue.textContent = reactionTime;
    
    const rankInfo = getRankInfo(reactionTime);
    driverGrade.textContent = rankInfo.rank;
    driverGrade.style.background = rankInfo.color;

    updateStatsDOM();
    drawChart();
}

// Penalty jump start
function triggerPenalty() {
    currentState = STATES.PENALTY;
    updateStatusLabel('PENALTY INcurred', 'red');
    clearAllTimers();

    // Sudden engine stall
    if (settings.engineSound) {
        playStallSound();
    }

    // Haptic buzzer vibration
    if (settings.vibrate && navigator.vibrate) {
        navigator.vibrate([100, 50, 100]);
    }

    // Turn off gantry lights
    const pods = document.querySelectorAll('.light-pod');
    pods.forEach(pod => pod.classList.remove('on'));

    // Update UI
    clickZone.className = 'reaction-screen penalty';
    screenInstruction.classList.add('hidden');
    screenResult.classList.add('hidden');
    screenPenalty.classList.remove('hidden');
}

// Clear all active timers to prevent overlaying run events
function clearAllTimers() {
    sequenceTimers.forEach(timer => clearTimeout(timer));
    sequenceTimers = [];
    if (blackoutTimer) {
        clearTimeout(blackoutTimer);
        blackoutTimer = null;
    }
}

// Reset to initial screen loop
function resetToReady() {
    currentState = STATES.IDLE;
    updateStatusLabel('SYSTEM: READY', 'green');
    clearAllTimers();
    stopEngine();

    const pods = document.querySelectorAll('.light-pod');
    pods.forEach(pod => pod.classList.remove('on'));

    clickZone.className = 'reaction-screen';
    screenInstruction.classList.remove('hidden');
    screenResult.classList.add('hidden');
    screenPenalty.classList.add('hidden');
}

/* ==========================================================================
   4. METRICS & ANALYSIS FORMULAS
   ========================================================================== */

function getRankInfo(ms) {
    if (ms < 100) {
        return { rank: "BOT / SENSOR FAULT", color: "linear-gradient(90deg, #ff007f, #7f00ff)" };
    } else if (ms <= 150) {
        return { rank: "VERSTAPPEN LEVEL", color: "linear-gradient(90deg, #e10600, #ff5722)" };
    } else if (ms <= 190) {
        return { rank: "PODIUM RACER", color: "linear-gradient(90deg, #00e5ff, #00a0b0)" };
    } else if (ms <= 240) {
        return { rank: "MIDFIELD PACER", color: "linear-gradient(90deg, #00ff66, #009933)" };
    } else if (ms <= 300) {
        return { rank: "ROOKIE DRIVER", color: "linear-gradient(90deg, #ffc107, #ff9800)" };
    } else if (ms <= 400) {
        return { rank: "BACKMARKER", color: "linear-gradient(90deg, #757575, #424242)" };
    } else {
        return { rank: "SAFETY CAR SPEED", color: "linear-gradient(90deg, #880e4f, #311b92)" };
    }
}

function updateStatsDOM() {
    statAttempts.textContent = history.length;

    if (history.length === 0) {
        statLatest.textContent = "--";
        statBest.textContent = "--";
        statAvg.textContent = "--";
        return;
    }

    const latest = history[history.length - 1];
    statLatest.textContent = `${latest}ms`;

    const best = Math.min(...history);
    statBest.textContent = `${best}ms`;

    // Average of last 5 elements
    const last5 = history.slice(-5);
    const sum = last5.reduce((acc, val) => acc + val, 0);
    const avg = Math.round(sum / last5.length);
    statAvg.textContent = `${avg}ms`;
}

function updateStatusLabel(text, colorClass) {
    systemStatus.innerHTML = `<span class="status-dot ${colorClass}"></span> ${text}`;
}

/* ==========================================================================
   5. WEB AUDIO SYNTHESIZER
   ========================================================================== */

function initAudioContext() {
    if (audioCtx) return;
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
}

function playBeep(freq, duration, volume) {
    if (!audioCtx) return;
    
    const osc = audioCtx.createOscillator();
    const gainNode = audioCtx.createGain();
    
    osc.connect(gainNode);
    gainNode.connect(audioCtx.destination);
    
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, audioCtx.currentTime);
    gainNode.gain.setValueAtTime(volume, audioCtx.currentTime);
    
    // Fast fade-off to avoid audio clipping pop click
    gainNode.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + duration);
    
    osc.start();
    osc.stop(audioCtx.currentTime + duration);
}

function startEngine() {
    if (!audioCtx) return;
    if (engineOsc1) return; // already playing
    
    engineOsc1 = audioCtx.createOscillator();
    engineOsc2 = audioCtx.createOscillator();
    engineFilter = audioCtx.createBiquadFilter();
    engineGain = audioCtx.createGain();
    
    engineOsc1.type = 'sawtooth';
    engineOsc2.type = 'sawtooth';
    
    // Rich unison effect
    engineOsc1.detune.setValueAtTime(-10, audioCtx.currentTime);
    engineOsc2.detune.setValueAtTime(10, audioCtx.currentTime);
    
    // Narrow exhaust resonant filter
    engineFilter.type = 'bandpass';
    engineFilter.Q.setValueAtTime(3.5, audioCtx.currentTime);
    
    engineGain.gain.setValueAtTime(0.0, audioCtx.currentTime); // start silent
    
    // Connection tree
    engineOsc1.connect(engineFilter);
    engineOsc2.connect(engineFilter);
    engineFilter.connect(engineGain);
    engineGain.connect(audioCtx.destination);
    
    engineOsc1.start();
    engineOsc2.start();
}

function updateEnginePitch(freq, duration = 0.1) {
    if (!engineOsc1 || !audioCtx) return;
    const now = audioCtx.currentTime;
    
    engineOsc1.frequency.exponentialRampToValueAtTime(freq, now + duration);
    engineOsc2.frequency.exponentialRampToValueAtTime(freq * 1.015, now + duration);
    engineFilter.frequency.exponentialRampToValueAtTime(freq * 2.2, now + duration);
}

function updateEngineVolume(vol, duration = 0.1) {
    if (!engineGain || !audioCtx) return;
    const now = audioCtx.currentTime;
    engineGain.gain.linearRampToValueAtTime(vol, now + duration);
}

function stopEngine() {
    if (engineOsc1) {
        try {
            engineOsc1.stop();
            engineOsc2.stop();
        } catch (e) {}
        engineOsc1 = null;
        engineOsc2 = null;
        engineFilter = null;
        engineGain = null;
    }
}

function playAccelerationSound() {
    if (!audioCtx || !engineOsc1) return;
    
    // 1st Gear launch sweep
    updateEngineVolume(0.18, 0.02);
    updateEnginePitch(520, 0.35);
    
    // Clutch shift 1 -> 2
    setTimeout(() => {
        if (currentState !== STATES.RESULT) return;
        const now = audioCtx.currentTime;
        
        engineGain.gain.setValueAtTime(0.03, now); // brief dip
        engineOsc1.frequency.setValueAtTime(330, now);
        engineOsc2.frequency.setValueAtTime(335, now);
        
        // 2nd Gear acceleration sweep
        updateEngineVolume(0.20, 0.03);
        updateEnginePitch(780, 0.5);
        
        // Clutch shift 2 -> 3
        setTimeout(() => {
            if (currentState !== STATES.RESULT) return;
            const now2 = audioCtx.currentTime;
            
            engineGain.gain.setValueAtTime(0.03, now2);
            engineOsc1.frequency.setValueAtTime(510, now2);
            
            // 3rd Gear acceleration sweep
            updateEngineVolume(0.16, 0.03);
            updateEnginePitch(950, 0.75);
            
            // Gradual deceleration fade-out
            setTimeout(() => {
                if (currentState !== STATES.RESULT) return;
                updateEngineVolume(0.0, 0.6);
                setTimeout(() => {
                    if (currentState === STATES.RESULT) stopEngine();
                }, 600);
            }, 750);
        }, 500);
    }, 350);
}

function playStallSound() {
    if (!audioCtx || !engineOsc1) return;
    const now = audioCtx.currentTime;
    
    // Sputtering engine die-out pitch sweep
    engineOsc1.frequency.exponentialRampToValueAtTime(35, now + 0.3);
    engineOsc2.frequency.exponentialRampToValueAtTime(36, now + 0.3);
    engineFilter.frequency.exponentialRampToValueAtTime(80, now + 0.3);
    
    // Rapid rhythmic sputtering volumes
    engineGain.gain.setValueAtTime(0.15, now);
    engineGain.gain.linearRampToValueAtTime(0.01, now + 0.08);
    engineGain.gain.linearRampToValueAtTime(0.12, now + 0.15);
    engineGain.gain.linearRampToValueAtTime(0.00, now + 0.3);
    
    setTimeout(() => {
        stopEngine();
    }, 320);
}

/* ==========================================================================
   6. HIGH-DPI CANVAS TELEMETRY CHART
   ========================================================================== */

function initChartResize() {
    // Redraw chart when dashboard is resized
    window.addEventListener('resize', () => {
        drawChart();
    });
    // Initial draw
    setTimeout(drawChart, 200);
}

function drawChart() {
    if (!canvas || !ctx) return;

    // Reset Canvas dimension context for Retina devices
    const dpr = window.devicePixelRatio || 1;
    const width = canvas.parentElement.clientWidth;
    const height = canvas.parentElement.clientHeight;
    
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, width, height);

    // Padding parameters
    const padTop = 15;
    const padBottom = 25;
    const padLeft = 40;
    const padRight = 15;
    
    const chartW = width - padLeft - padRight;
    const chartH = height - padTop - padBottom;

    // Draw Grid Lines (y-axis limits)
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.04)';
    ctx.lineWidth = 1;
    
    const gridLines = 4;
    for (let i = 0; i <= gridLines; i++) {
        const y = padTop + (chartH / gridLines) * i;
        ctx.beginPath();
        ctx.moveTo(padLeft, y);
        ctx.lineTo(width - padRight, y);
        ctx.stroke();
    }

    if (history.length === 0) {
        // Draw Empty message
        ctx.fillStyle = '#888890';
        ctx.font = "bold 13px 'Outfit'";
        ctx.textAlign = 'center';
        ctx.fillText("NO TELEMETRY DATA AVAILABLE", width / 2, height / 2);
        return;
    }

    // Limit history visualization to last 8 attempts for cleanliness
    const displayHistory = history.slice(-8);
    const n = displayHistory.length;

    // Min & Max calculations for automatic Y range scaling
    let minVal = Math.min(...displayHistory);
    let maxVal = Math.max(...displayHistory);
    
    // Padding ranges so chart line doesn't stick to the absolute top/bottom limits
    if (minVal === maxVal) {
        minVal = Math.max(0, minVal - 50);
        maxVal = maxVal + 50;
    } else {
        const range = maxVal - minVal;
        minVal = Math.max(0, minVal - range * 0.25);
        maxVal = maxVal + range * 0.25;
    }

    // Map function points to X, Y canvas space
    const getCoords = (index, val) => {
        const x = padLeft + (n > 1 ? (chartW / (n - 1)) * index : chartW / 2);
        // Invert Y axis
        const y = padTop + chartH - ((val - minVal) / (maxVal - minVal)) * chartH;
        return { x, y };
    };

    const points = displayHistory.map((val, idx) => getCoords(idx, val));

    // 1. Draw line area gradient (Fill)
    if (n > 1) {
        ctx.beginPath();
        ctx.moveTo(points[0].x, padTop + chartH); // bottom-left corner
        points.forEach(pt => ctx.lineTo(pt.x, pt.y));
        ctx.lineTo(points[points.length - 1].x, padTop + chartH); // bottom-right corner
        ctx.closePath();
        
        const areaGrad = ctx.createLinearGradient(0, padTop, 0, padTop + chartH);
        areaGrad.addColorStop(0, 'rgba(0, 229, 255, 0.2)');
        areaGrad.addColorStop(1, 'rgba(0, 229, 255, 0.0)');
        ctx.fillStyle = areaGrad;
        ctx.fill();
    }

    // 2. Draw line path
    ctx.beginPath();
    points.forEach((pt, idx) => {
        if (idx === 0) ctx.moveTo(pt.x, pt.y);
        else ctx.lineTo(pt.x, pt.y);
    });
    ctx.strokeStyle = '#00e5ff';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.stroke();

    // 3. Draw dots and labels on node points
    points.forEach((pt, idx) => {
        const val = displayHistory[idx];

        // Glow ring
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 6, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(0, 229, 255, 0.2)';
        ctx.fill();

        // Core dot
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 3, 0, Math.PI * 2);
        ctx.fillStyle = '#ffffff';
        ctx.strokeStyle = '#00e5ff';
        ctx.lineWidth = 2;
        ctx.fill();
        ctx.stroke();

        // Value text (ms) above points
        ctx.fillStyle = '#ffffff';
        ctx.font = "bold 9px 'JetBrains Mono'";
        ctx.textAlign = 'center';
        ctx.fillText(`${val}`, pt.x, pt.y - 10);

        // Attempt index label on x-axis
        ctx.fillStyle = '#888890';
        ctx.font = "bold 9px 'Outfit'";
        const attemptIndex = history.length - n + idx + 1;
        ctx.fillText(`#${attemptIndex}`, pt.x, padTop + chartH + 16);
    });

    // 4. Draw y-axis markings (Min & Max bounds)
    ctx.fillStyle = '#888890';
    ctx.font = "bold 9px 'JetBrains Mono'";
    ctx.textAlign = 'right';
    
    ctx.fillText(`${Math.round(maxVal)}ms`, padLeft - 8, padTop + 4);
    ctx.fillText(`${Math.round(minVal)}ms`, padLeft - 8, padTop + chartH);
}

/* ==========================================================================
   7. LAUNCH SYSTEM
   ========================================================================== */

// Initialize program on DOM Ready
document.addEventListener('DOMContentLoaded', init);
