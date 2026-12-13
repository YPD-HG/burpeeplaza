
// Default workout configuration
let workoutDuration = 20 * 60;
let burpeeInterval = 10;

// HTML elements
const mainTimer = document.getElementById("main-timer");
const intervalTimer = document.getElementById("interval-timer");
const pauseBtn = document.getElementById("pause-btn");
const endBtn = document.getElementById("end-btn");

const progressFill = document.querySelector(".progress-fill");
const timerCircle = document.querySelector(".timer-circle");

const mainLabel = document.querySelector(".workout-timer .label");
const intervalLabel = document.querySelector(".interval-timer .label");

// Workout state
let elapsed = 0;
let startedAt = 0;
let timer = null;
let lastBeep = 0;
let state = "idle";
let audioContext;
let wakeLock = null;
let wakeLockPending = false;

// Directly edit the timer numbers

[mainTimer, intervalTimer].forEach(input => {

    input.addEventListener("click", () => {
        if (!input.readOnly) {
            input.select();
        }
    });

    input.addEventListener("input", () => {
        mainTimer.setCustomValidity("");
        intervalTimer.setCustomValidity("");
    });

});


// Read workout settings from the timer inputs

function readSettings() {

    const duration = mainTimer.value.trim();
    const interval = intervalTimer.value.trim();

    // Accept formats such as 20 or 20:00

    if (!/^\d{1,2}(:[0-5]\d)?$/.test(duration)) {
        mainTimer.setCustomValidity(
            "Enter a valid duration, for example 20:00"
        );
        mainTimer.reportValidity();
        return false;
    }

    const parts = duration.split(":");

    const minutes = Number(parts[0]);
    const seconds = Number(parts[1] || 0);

    const totalSeconds = minutes * 60 + seconds;
    const intervalSeconds = Number(interval);

    if (totalSeconds <= 0) {
        mainTimer.setCustomValidity(
            "Workout duration must be greater than zero."
        );
        mainTimer.reportValidity();
        return false;
    }

    if (
        !/^\d{1,2}$/.test(interval) ||
        intervalSeconds < 1 ||
        intervalSeconds > totalSeconds
    ) {
        intervalTimer.setCustomValidity(
            "Enter an interval of 1–99 seconds within the workout duration."
        );
        intervalTimer.reportValidity();
        return false;
    }

    mainTimer.setCustomValidity("");
    intervalTimer.setCustomValidity("");

    workoutDuration = totalSeconds;
    burpeeInterval = intervalSeconds;

    return true;
}


// Lock timers during a workout

function lockTimers(locked) {

    mainTimer.readOnly = locked;
    intervalTimer.readOnly = locked;

    mainTimer.tabIndex = locked ? -1 : 0;
    intervalTimer.tabIndex = locked ? -1 : 0;

    mainLabel.textContent = locked
        ? "TIME REMAINING"
        : "WORKOUT DURATION";

    intervalLabel.textContent = locked
        ? "NEXT BURPEE"
        : "BURPEE INTERVAL";

    if (locked) {
        mainTimer.blur();
        intervalTimer.blur();
    }
}


// Beep sound

function beep() {

    if (!audioContext || audioContext.state !== "running") {
        return;
    }

    const oscillator = audioContext.createOscillator();
    const gain = audioContext.createGain();

    oscillator.connect(gain);
    gain.connect(audioContext.destination);

    oscillator.frequency.value = 880;
    oscillator.type = "sine";

    gain.gain.value = 0.3;

    oscillator.start();
    oscillator.stop(audioContext.currentTime + 0.2);
}


// Convert seconds into MM:SS

function formatTime(seconds) {

    const minutes = Math.floor(seconds / 60);
    const remaining = seconds % 60;

    return String(minutes).padStart(2, "0") + ":" +
        String(remaining).padStart(2, "0");
}


// Update both timers

function updateDisplay(seconds) {

    const remaining = Math.max(
        0,
        workoutDuration - seconds
    );

    const nextBurpee = remaining === 0
        ? 0
        : burpeeInterval - (seconds % burpeeInterval);

    // Input fields use .value, not .textContent

    mainTimer.value = formatTime(Math.ceil(remaining));
    intervalTimer.value = Math.ceil(nextBurpee);

    // Main progress bar

    const workoutProgress =
        (remaining / workoutDuration) * 100;

    progressFill.style.width = `${workoutProgress}%`;

    // Circular progress bar

    const intervalProgress =
        (nextBurpee / burpeeInterval) * 100;

    timerCircle.style.background = `
        conic-gradient(
            var(--accent) 0% ${intervalProgress}%,
            var(--surface) ${intervalProgress}% 100%
        )
    `;
}


// Timer engine

function tick(now = performance.now()) {

    const currentElapsed = Math.min(
        workoutDuration,
        elapsed + (now - startedAt) / 1000
    );

    const completedIntervals = Math.floor(
        currentElapsed / burpeeInterval
    );

    if (completedIntervals > lastBeep) {
        beep();
        lastBeep = completedIntervals;
    }

    updateDisplay(currentElapsed);

    if (currentElapsed >= workoutDuration) {
        endWorkout();
        pauseBtn.textContent = "START AGAIN";
    }
}

// Keep the screen awake during a workout

async function requestWakeLock() {

    if (
        !("wakeLock" in navigator) ||
        state !== "running" ||
        document.visibilityState !== "visible" ||
        wakeLockPending ||
        (wakeLock && !wakeLock.released)
    ) {
        return;
    }

    wakeLockPending = true;

    try {

        const lock = await navigator.wakeLock.request("screen");

        if (
            state !== "running" ||
            document.visibilityState !== "visible"
        ) {
            await lock.release();
            return;
        }

        wakeLock = lock;

        lock.addEventListener("release", () => {
            if (wakeLock === lock) {
                wakeLock = null;
            }
        });

    } catch (error) {
        console.warn("Screen wake lock unavailable", error);
    } finally {
        wakeLockPending = false;
    }
}


// Restore normal screen behaviour

async function releaseWakeLock() {

    if (!wakeLock) return;

    const lock = wakeLock;
    wakeLock = null;

    try {
        await lock.release();
    } catch (error) {
        console.warn("Wake lock release failed", error);
    }
}

// Start or resume workout

function startWorkout() {

    if (state === "idle") {

        if (!readSettings()) return;

        elapsed = 0;
        lastBeep = 0;
    }

    try {
        const Audio = window.AudioContext ||
            window.webkitAudioContext;

        audioContext ??= new Audio();
        audioContext.resume().catch(console.warn);

    } catch (error) {
        console.warn("Audio unavailable", error);
    }

    startedAt = performance.now();
    state = "running";

    startedAt = performance.now();
    state = "running";

    requestWakeLock();

    lockTimers(true);

    pauseBtn.textContent = "PAUSE";

    timer = setInterval(tick, 50);

    tick();
}


// Pause workout

function pauseWorkout() {

    const now = performance.now();

    tick(now);

    if (state !== "running") return;

    elapsed += (now - startedAt) / 1000;

    clearInterval(timer);
    timer = null;

    state = "paused";

    releaseWakeLock();

    pauseBtn.textContent = "RESUME";
}


// End and reset workout

function endWorkout() {

    clearInterval(timer);
    timer = null;

    elapsed = 0;
    lastBeep = 0;
    state = "idle";

    releaseWakeLock();

    pauseBtn.textContent = "START WORKOUT";

    mainTimer.setCustomValidity("");
    intervalTimer.setCustomValidity("");

    updateDisplay(0);

    lockTimers(false);
}


// Button functionality

pauseBtn.addEventListener("click", () => {

    if (state === "running") {
        pauseWorkout();
    } else {
        startWorkout();
    }

});

endBtn.addEventListener("click", endWorkout);

// Restore wake lock when returning to the timer

document.addEventListener("visibilitychange", () => {

    if (
        document.visibilityState === "visible" &&
        state === "running"
    ) {
        requestWakeLock();
    }

});

// Initial display

endWorkout();
